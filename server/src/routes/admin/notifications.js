const express = require('express');
const { Notification } = require('../../models');
const asyncHandler = require('../../utils/asyncHandler');
const httpError = require('../../utils/httpError');
const { validateIdParam, assertOneOf } = require('../../utils/validate');
const { kick } = require('../../notifications/outbox');

const router = express.Router();
router.param('id', validateIdParam);

// Delivery overview for the office. Filter: ?status=failed|pending|sent
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = { office: req.user.office };
    if (req.query.status !== undefined) filter.status = assertOneOf(req.query.status, ['pending', 'sent', 'failed'], 'status');

    const [list, pending, sent, failed] = await Promise.all([
      Notification.find(filter).sort('-createdAt').limit(100).populate('token', 'tokenNumber'),
      Notification.countDocuments({ office: req.user.office, status: 'pending' }),
      Notification.countDocuments({ office: req.user.office, status: 'sent' }),
      Notification.countDocuments({ office: req.user.office, status: 'failed' }),
    ]);

    res.json({
      counts: { pending, sent, failed },
      notifications: list.map((n) => ({
        id: n._id,
        token: n.token ? n.token.tokenNumber : null,
        type: n.type,
        channel: n.channel,
        to: n.to,
        provider: n.provider,
        status: n.status,
        attempts: n.attempts,
        lastError: n.lastError || null,
        createdAt: n.createdAt,
        sentAt: n.sentAt || null,
      })),
    });
  })
);

// Re-queue a notification that permanently failed
router.post(
  '/:id/retry',
  asyncHandler(async (req, res) => {
    const n = await Notification.findOneAndUpdate(
      { _id: req.params.id, office: req.user.office, status: 'failed' },
      { $set: { status: 'pending', attempts: 0, nextAttemptAt: new Date(), lastError: null } },
      { new: true }
    );
    if (!n) throw httpError(404, 'No failed notification with that id');
    kick();
    res.json({ id: n._id, status: n.status });
  })
);

module.exports = router;
