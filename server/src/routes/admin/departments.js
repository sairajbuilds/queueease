const express = require('express');
const { Department, Service } = require('../../models');
const asyncHandler = require('../../utils/asyncHandler');
const httpError = require('../../utils/httpError');
const { validateIdParam, assertName, assertBoolean } = require('../../utils/validate');

const router = express.Router();
router.param('id', validateIdParam);

async function ensureNoActiveServices(departmentId) {
  if (await Service.exists({ department: departmentId, isActive: true })) {
    throw httpError(409, 'Deactivate or move this department\'s active services first');
  }
}

// List all departments of the admin's office
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const departments = await Department.find({ office: req.user.office }).sort('name');
    res.json({ departments });
  })
);

// Create
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const name = assertName((req.body || {}).name);
    const department = await Department.create({ office: req.user.office, name });
    res.status(201).json({ department });
  })
);

// Rename or activate/deactivate
router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const department = await Department.findOne({ _id: req.params.id, office: req.user.office });
    if (!department) throw httpError(404, 'Department not found');

    if (body.name !== undefined) department.name = assertName(body.name);
    if (body.isActive !== undefined) {
      department.isActive = assertBoolean(body.isActive, 'isActive');
      if (!department.isActive) await ensureNoActiveServices(department._id);
    }

    await department.save();
    res.json({ department });
  })
);

// "Delete" = deactivate (soft delete), so historical data stays intact
router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const department = await Department.findOne({ _id: req.params.id, office: req.user.office });
    if (!department) throw httpError(404, 'Department not found');

    await ensureNoActiveServices(department._id);
    department.isActive = false;
    await department.save();
    res.json({ department });
  })
);

module.exports = router;