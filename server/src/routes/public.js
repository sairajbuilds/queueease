const express = require('express');
const rateLimit = require('express-rate-limit');
const { Office, Service, TokenSequence } = require('../models');
const { nodeEnv } = require('../config/env');
const asyncHandler = require('../utils/asyncHandler');
const httpError = require('../utils/httpError');
const { todayInTz } = require('../utils/date');
const {
  assertObjectId, assertName, assertMobile, assertEmail, assertDateString, validateIdParam,
} = require('../utils/validate');
const tokens = require('../services/tokenService');
const { Token } = require('../models');

const router = express.Router();

const bookingLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => nodeEnv === 'test',
  message: { error: 'Too many bookings from this network. Please try again later.' },
});

router.param('officeId', validateIdParam);
router.param('accessCode', (req, res, next, value) => {
  if (!/^[a-f0-9]{32}$/.test(value)) return next(httpError(404, 'Token not found'));
  next();
});

// Offices a citizen can choose from
router.get(
  '/offices',
  asyncHandler(async (req, res) => {
    const offices = await Office.find({ isActive: true }).select('name code city address').sort('name');
    res.json({ offices });
  })
);

// Services of one office, with how many tokens are still available on a date (default today)
router.get(
  '/offices/:officeId/services',
  asyncHandler(async (req, res) => {
    const office = await Office.findOne({ _id: req.params.officeId, isActive: true });
    if (!office) throw httpError(404, 'Office not found');

    const date = req.query.date !== undefined
      ? assertDateString(req.query.date)
      : todayInTz(office.timezone);

    const services = (await Service.find({ office: office._id, isActive: true })
      .populate('department', 'name isActive')
      .sort('name')).filter((s) => s.department && s.department.isActive);

    const sequences = await TokenSequence.find({ service: { $in: services.map((s) => s._id) }, date });
    const issued = new Map(sequences.map((q) => [String(q.service), q.seq]));

    res.json({
      date,
      services: services.map((s) => ({
        id: s._id,
        name: s.name,
        department: s.department.name,
        avgDurationMin: s.avgDurationMin,
        startTime: s.startTime,
        endTime: s.endTime,
        allowReschedule: s.allowReschedule,
        tokensRemaining: Math.max(0, s.dailyTokenLimit - (issued.get(String(s._id)) || 0)),
      })),
    });
  })
);

// Data for a "now serving" display screen
router.get(
  '/offices/:officeId/board',
  asyncHandler(async (req, res) => {
    if (!(await Office.exists({ _id: req.params.officeId, isActive: true }))) throw httpError(404, 'Office not found');
    res.json(await tokens.getBoard(req.params.officeId));
  })
);

// Book a token (no login needed)
router.post(
  '/tokens',
  bookingLimiter,
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const input = {
      serviceId: assertObjectId(body.serviceId, 'serviceId'),
      citizenName: assertName(body.citizenName, 'citizenName'),
      mobile: assertMobile(body.mobile),
    };
    if (body.email !== undefined && body.email !== '') input.email = assertEmail(body.email);
    if (body.date !== undefined) input.date = assertDateString(body.date);

    const token = await tokens.bookToken(input);
    res.status(201).json({ accessCode: token.accessCode, ...(await tokens.describeToken(token)) });
  })
);

// Live status of a token
router.get(
  '/tokens/:accessCode',
  asyncHandler(async (req, res) => {
    const token = await tokens.findByAccessCode(req.params.accessCode);
    res.json(await tokens.describeToken(token));
  })
);

router.post(
  '/tokens/:accessCode/cancel',
  asyncHandler(async (req, res) => {
    const token = await tokens.cancelWaiting({ accessCode: req.params.accessCode });
    res.json(await tokens.describeToken(token));
  })
);

// Rate the service after it is completed (once per token)
router.post(
  '/tokens/:accessCode/feedback',
  asyncHandler(async (req, res) => {
    const { rating, comment } = req.body || {};
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw httpError(400, 'rating must be a whole number from 1 to 5');
    if (comment !== undefined && (typeof comment !== 'string' || comment.length > 500)) {
      throw httpError(400, 'comment must be text of 500 characters or fewer');
    }

    const token = await Token.findOneAndUpdate(
      { accessCode: req.params.accessCode, status: 'Completed', rating: null },
      { $set: { rating, ratedAt: new Date(), ...(comment ? { feedbackComment: comment.trim() } : {}) } },
      { new: true }
    );
    if (!token) {
      const existing = await Token.findOne({ accessCode: req.params.accessCode }).select('status rating');
      if (!existing) throw httpError(404, 'Token not found');
      throw httpError(409, existing.status !== 'Completed' ? 'You can rate a token after your service is completed' : 'Thank you, you have already rated this token');
    }
    res.json(await tokens.describeToken(token));
  })
);

router.post(
  '/tokens/:accessCode/reschedule',
  asyncHandler(async (req, res) => {
    const date = assertDateString((req.body || {}).date);
    const token = await tokens.rescheduleToken(req.params.accessCode, date);
    res.json(await tokens.describeToken(token));
  })
);

module.exports = router;
