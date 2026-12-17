const express = require('express');
const { Office } = require('../../models');
const asyncHandler = require('../../utils/asyncHandler');
const httpError = require('../../utils/httpError');

const router = express.Router();

const view = (o) => ({ id: o._id, name: o.name, timezone: o.timezone, baselineWaitMin: o.baselineWaitMin === undefined ? null : o.baselineWaitMin });

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const office = await Office.findById(req.user.office);
    if (!office) throw httpError(404, 'Office not found');
    res.json({ office: view(office) });
  })
);

// baselineWaitMin: average wait under the old manual system, or null to clear it
router.patch(
  '/',
  asyncHandler(async (req, res) => {
    const { baselineWaitMin } = req.body || {};
    if (baselineWaitMin !== null && (typeof baselineWaitMin !== 'number' || !Number.isFinite(baselineWaitMin) || baselineWaitMin <= 0 || baselineWaitMin > 1440)) {
      throw httpError(400, 'baselineWaitMin must be a number of minutes above 0 (or null to clear it)');
    }
    const office = await Office.findByIdAndUpdate(req.user.office, { $set: { baselineWaitMin } }, { new: true });
    if (!office) throw httpError(404, 'Office not found');
    res.json({ office: view(office) });
  })
);

module.exports = router;
