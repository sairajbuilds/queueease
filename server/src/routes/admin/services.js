const express = require('express');
const { Department, Service, Token } = require('../../models');
const asyncHandler = require('../../utils/asyncHandler');
const httpError = require('../../utils/httpError');
const {
  validateIdParam,
  isObjectId,
  assertObjectId,
  assertName,
  assertPositiveInt,
  assertBoolean,
  assertTime,
} = require('../../utils/validate');

const router = express.Router();
router.param('id', validateIdParam);

// Validates the request body and returns a clean object containing only allowed fields.
function cleanServiceInput(body, { creating }) {
  const out = {};

  if (creating || body.name !== undefined) out.name = assertName(body.name);

  if (creating) {
    if (typeof body.prefix !== 'string' || !/^[A-Za-z]{1,3}$/.test(body.prefix)) {
      throw httpError(400, 'prefix must be 1 to 3 letters');
    }
    out.prefix = body.prefix.toUpperCase();
  } else if (body.prefix !== undefined) {
    throw httpError(400, 'prefix cannot be changed after the service is created');
  }

  if (creating || body.department !== undefined) {
    out.department = assertObjectId(body.department, 'department');
  }
  if (body.avgDurationMin !== undefined) {
    out.avgDurationMin = assertPositiveInt(body.avgDurationMin, 'avgDurationMin', 480);
  }
  if (body.dailyTokenLimit !== undefined) {
    out.dailyTokenLimit = assertPositiveInt(body.dailyTokenLimit, 'dailyTokenLimit', 10000);
  }
  if (body.startTime !== undefined) out.startTime = assertTime(body.startTime, 'startTime');
  if (body.endTime !== undefined) out.endTime = assertTime(body.endTime, 'endTime');
  if (body.allowReschedule !== undefined) {
    out.allowReschedule = assertBoolean(body.allowReschedule, 'allowReschedule');
  }
  if (!creating && body.isActive !== undefined) {
    out.isActive = assertBoolean(body.isActive, 'isActive');
  }
  return out;
}

async function assertDepartmentInOffice(departmentId, officeId) {
  const ok = await Department.exists({ _id: departmentId, office: officeId, isActive: true });
  if (!ok) throw httpError(400, 'department not found in your office, or it is inactive');
}

function assertTimeOrder(service) {
  // "HH:mm" strings compare correctly as text because they are zero-padded
  if (service.startTime >= service.endTime) {
    throw httpError(400, 'startTime must be earlier than endTime');
  }
}

// List services (optional ?department=<id>)
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = { office: req.user.office };
    if (req.query.department !== undefined) {
      if (!isObjectId(req.query.department)) throw httpError(400, 'Invalid department filter');
      filter.department = req.query.department;
    }
    const services = await Service.find(filter).populate('department', 'name').sort('name');
    res.json({ services });
  })
);

// Create
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = cleanServiceInput(req.body || {}, { creating: true });
    await assertDepartmentInOffice(data.department, req.user.office);

    const service = new Service({ ...data, office: req.user.office });
    assertTimeOrder(service);
    await service.save();
    res.status(201).json({ service });
  })
);

// Update limits, timings, duration, department, etc.
router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const service = await Service.findOne({ _id: req.params.id, office: req.user.office });
    if (!service) throw httpError(404, 'Service not found');

    const data = cleanServiceInput(req.body || {}, { creating: false });
    if (data.department) await assertDepartmentInOffice(data.department, req.user.office);

    service.set(data);
    assertTimeOrder(service);
    await service.save();
    res.json({ service });
  })
);

// "Delete" = deactivate, refused while people are still waiting
router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const service = await Service.findOne({ _id: req.params.id, office: req.user.office });
    if (!service) throw httpError(404, 'Service not found');

    const pending = await Token.exists({
      service: service._id,
      status: { $in: ['Waiting', 'In Progress'] },
    });
    if (pending) throw httpError(409, 'This service still has waiting or in-progress tokens');

    service.isActive = false;
    await service.save();
    res.json({ service });
  })
);

module.exports = router;