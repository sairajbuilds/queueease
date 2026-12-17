const express = require('express');
const { authenticate, authorize } = require('../../middleware/auth');

const router = express.Router();

// Everything under /api/admin requires a valid token AND the admin role.
router.use(authenticate, authorize('admin'));

router.use('/departments', require('./departments'));
router.use('/services', require('./services'));
router.use('/counters', require('./counters'));
router.use('/staff', require('./staff'));
router.use('/tokens', require('./tokens'));
router.use('/notifications', require('./notifications'));
router.use('/reports', require('./reports'));
router.use('/office', require('./office'));

module.exports = router;
