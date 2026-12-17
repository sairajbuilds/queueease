const express = require('express');
const mongoose = require('mongoose');
const { Counter, Token } = require('../models');
const { authenticate, authorize } = require('../middleware/auth');
const asyncHandler = require('../utils/asyncHandler');
const httpError = require('../utils/httpError');
const { validateIdParam } = require('../utils/validate');
const { emitQueueEvent } = require('../utils/events');
const { CALL_ORDER, officeToday } = require('../services/tokenService');

const router = express.Router();
router.use(authenticate, authorize('staff'));
router.param('id', validateIdParam);

async function myCounter(req) {
  if (!req.user.assignedCounter) throw httpError(400, 'No counter is assigned to you. Ask an admin.');
  const counter = await Counter.findOne({ _id: req.user.assignedCounter, office: req.user.office });
  if (!counter) throw httpError(404, 'Your assigned counter was not found');
  return counter;
}

function staffView(token) {
  return {
    id: token._id,
    tokenNumber: token.tokenNumber,
    service: token.service && token.service.name ? token.service.name : token.service,
    citizenName: token.citizenName,
    mobile: token.mobile,
    priority: token.priority,
    status: token.status,
    bookedAt: token.bookedAt,
    calledAt: token.calledAt,
  };
}

function announceCounter(counter, type) {
  emitQueueEvent(type, { officeId: String(counter.office), counterId: String(counter._id) });
}

// Dashboard: my counter, the token I'm serving, and how many are waiting per service
router.get(
  '/counter',
  asyncHandler(async (req, res) => {
    const counter = await myCounter(req);
    await counter.populate('services', 'name prefix');
    const today = await officeToday(req.user.office);

    let current = null;
    if (counter.currentToken) {
      const token = await Token.findOne({ _id: counter.currentToken, status: 'In Progress' }).populate('service', 'name');
      if (token) current = staffView(token);
      else await Counter.updateOne({ _id: counter._id }, { $set: { currentToken: null } }); // clear a stale pointer
    }

    const waiting = await Promise.all(
      counter.services.map(async (s) => ({
        serviceId: s._id,
        name: s.name,
        count: await Token.countDocuments({ office: req.user.office, service: s._id, date: today, status: 'Waiting' }),
      }))
    );

    res.json({
      date: today,
      counter: {
        id: counter._id,
        number: counter.number,
        label: counter.label,
        status: counter.status,
        services: counter.services.map((s) => ({ id: s._id, name: s.name, prefix: s.prefix })),
      },
      currentToken: current,
      waiting,
    });
  })
);

// Waiting tokens for my services, in the order they will be called
router.get(
  '/queue',
  asyncHandler(async (req, res) => {
    const counter = await myCounter(req);
    const today = await officeToday(req.user.office);
    const waiting = await Token.find({
      office: req.user.office, service: { $in: counter.services }, date: today, status: 'Waiting',
    }).sort(CALL_ORDER).limit(100).populate('service', 'name');
    res.json({ date: today, tokens: waiting.map(staffView) });
  })
);

// Counter status changes: open (log in to counter), pause, resume, close
function statusChange(action, from, to, { requireIdle = false } = {}) {
  return asyncHandler(async (req, res) => {
    const counter = await myCounter(req);
    const filter = { _id: counter._id, status: { $in: from } };
    if (requireIdle) filter.currentToken = null;

    const updated = await Counter.findOneAndUpdate(filter, { $set: { status: to } }, { new: true });
    if (!updated) {
      const fresh = await Counter.findById(counter._id);
      if (requireIdle && fresh.currentToken) throw httpError(409, 'Finish or skip your current token first');
      throw httpError(409, `Cannot ${action}: counter is ${fresh.status.toLowerCase()}`);
    }
    announceCounter(updated, 'counter:status');
    res.json({ counter: { id: updated._id, number: updated.number, status: updated.status } });
  });
}

router.post('/counter/open', statusChange('open', ['Closed'], 'Open'));
router.post('/counter/pause', statusChange('pause', ['Open'], 'Paused'));
router.post('/counter/resume', statusChange('resume', ['Paused'], 'Open'));
router.post('/counter/close', statusChange('close', ['Open', 'Paused'], 'Closed', { requireIdle: true }));

// Call the next token. Two safeguards make double-clicks harmless:
// 1) the counter is "locked" atomically, 2) the token is claimed atomically.
router.post(
  '/counter/call-next',
  asyncHandler(async (req, res) => {
    const counter = await myCounter(req);
    if (!counter.services.length) throw httpError(409, 'This counter has no services assigned');
    const today = await officeToday(req.user.office);

    const lockId = new mongoose.Types.ObjectId();
    const locked = await Counter.findOneAndUpdate(
      { _id: counter._id, status: 'Open', currentToken: null },
      { $set: { currentToken: lockId } },
      { new: true }
    );
    if (!locked) {
      const fresh = await Counter.findById(counter._id);
      if (fresh.status !== 'Open') throw httpError(409, `Counter is ${fresh.status.toLowerCase()}. Open or resume it first.`);
      throw httpError(409, 'Finish or skip the current token before calling the next one');
    }

    const release = () => Counter.updateOne({ _id: counter._id, currentToken: lockId }, { $set: { currentToken: null } });

    let token;
    try {
      token = await Token.findOneAndUpdate(
        { office: req.user.office, service: { $in: counter.services }, date: today, status: 'Waiting' },
        { $set: { status: 'In Progress', counter: counter._id, calledAt: new Date() } },
        { sort: CALL_ORDER, new: true }
      ).populate('service', 'name');
    } catch (err) {
      await release();
      throw err;
    }

    if (!token) {
      await release();
      return res.json({ token: null, message: 'No tokens are waiting' });
    }

    await Counter.updateOne({ _id: counter._id }, { $set: { currentToken: token._id } });
    emitQueueEvent('token:called', {
      officeId: String(token.office), serviceId: String(token.service._id), date: token.date,
      tokenId: String(token._id), counterId: String(counter._id),
    });
    res.json({ token: staffView(token) });
  })
);

// Finish the token being served: Completed or Skipped
function finishToken(newStatus, eventType) {
  return asyncHandler(async (req, res) => {
    const counter = await myCounter(req);
    const token = await Token.findOneAndUpdate(
      { _id: req.params.id, office: req.user.office, counter: counter._id, status: 'In Progress' },
      { $set: { status: newStatus, completedAt: new Date() } },
      { new: true }
    ).populate('service', 'name');
    if (!token) throw httpError(404, 'No in-progress token with that id at your counter');

    await Counter.updateOne({ _id: counter._id, currentToken: token._id }, { $set: { currentToken: null } });
    emitQueueEvent(eventType, {
      officeId: String(token.office), serviceId: String(token.service._id), date: token.date,
      tokenId: String(token._id), counterId: String(counter._id),
    });
    res.json({ token: staffView(token) });
  });
}

router.post('/tokens/:id/complete', finishToken('Completed', 'token:completed'));
router.post('/tokens/:id/skip', finishToken('Skipped', 'token:skipped'));

module.exports = router;
