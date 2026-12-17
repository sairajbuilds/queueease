const express = require('express');
const { Token } = require('../../models');
const asyncHandler = require('../../utils/asyncHandler');
const httpError = require('../../utils/httpError');
const {
  validateIdParam, isObjectId, assertObjectId, assertName, assertMobile, assertEmail,
  assertDateString, assertOneOf, assertBoolean,
} = require('../../utils/validate');
const { emitQueueEvent } = require('../../utils/events');
const tokens = require('../../services/tokenService');

const router = express.Router();
router.param('id', validateIdParam);

function adminView(t) {
  return {
    id: t._id,
    tokenNumber: t.tokenNumber,
    date: t.date,
    status: t.status,
    priority: t.priority,
    service: t.service && t.service.name ? t.service.name : t.service,
    counter: t.counter && t.counter.number ? t.counter.number : null,
    citizenName: t.citizenName,
    mobile: t.mobile,
    bookedAt: t.bookedAt,
    calledAt: t.calledAt,
    completedAt: t.completedAt,
  };
}

// List tokens of one day (default today). Filters: ?date= ?status= ?service=
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const date = req.query.date !== undefined ? assertDateString(req.query.date) : await tokens.officeToday(req.user.office);
    const filter = { office: req.user.office, date };
    if (req.query.status !== undefined) filter.status = assertOneOf(req.query.status, Token.STATUSES, 'status');
    if (req.query.service !== undefined) {
      if (!isObjectId(req.query.service)) throw httpError(400, 'Invalid service filter');
      filter.service = req.query.service;
    }
    const list = await Token.find(filter).sort({ sequence: 1 }).limit(500)
      .populate('service', 'name').populate('counter', 'number');
    res.json({ date, count: list.length, tokens: list.map(adminView) });
  })
);

// Book on behalf of a citizen (walk-in, emergency). Can mark Priority and override limit/closing time.
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const input = {
      serviceId: assertObjectId(body.serviceId, 'serviceId'),
      officeId: req.user.office,
      citizenName: assertName(body.citizenName, 'citizenName'),
      mobile: assertMobile(body.mobile),
    };
    if (body.email !== undefined && body.email !== '') input.email = assertEmail(body.email);
    if (body.date !== undefined) input.date = assertDateString(body.date);
    if (body.priority !== undefined) input.priority = assertOneOf(body.priority, ['Normal', 'Priority'], 'priority');
    if (body.override !== undefined) input.override = assertBoolean(body.override, 'override');

    const token = await tokens.bookToken(input);
    res.status(201).json({ token: adminView(token) });
  })
);

// Promote to / demote from Priority while the token is still waiting
router.patch(
  '/:id/priority',
  asyncHandler(async (req, res) => {
    const priority = assertOneOf((req.body || {}).priority, ['Normal', 'Priority'], 'priority');
    const token = await Token.findOneAndUpdate(
      { _id: req.params.id, office: req.user.office, status: 'Waiting' },
      { $set: { priority } },
      { new: true }
    );
    if (!token) throw httpError(404, 'Waiting token not found');
    emitQueueEvent('token:priority', {
      officeId: String(token.office), serviceId: String(token.service), date: token.date, tokenId: String(token._id),
    });
    res.json({ token: adminView(token) });
  })
);

router.post(
  '/:id/cancel',
  asyncHandler(async (req, res) => {
    const token = await tokens.cancelWaiting({ _id: req.params.id, office: req.user.office });
    res.json({ token: adminView(token) });
  })
);

module.exports = router;
