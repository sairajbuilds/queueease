const express = require('express');
const { Counter, Service, Token, User } = require('../../models');
const asyncHandler = require('../../utils/asyncHandler');
const httpError = require('../../utils/httpError');
const {
  validateIdParam,
  isObjectId,
  assertName,
  assertPositiveInt,
} = require('../../utils/validate');

const router = express.Router();
router.param('id', validateIdParam);

// Checks that `services` is an array of unique ids that all belong to this office.
async function assertServicesInOffice(services, officeId) {
  if (!Array.isArray(services) || !services.every(isObjectId)) {
    throw httpError(400, 'services must be an array of service ids');
  }
  const unique = [...new Set(services)];
  const found = await Service.countDocuments({ _id: { $in: unique }, office: officeId });
  if (found !== unique.length) throw httpError(400, 'One or more services were not found in your office');
  return unique;
}

// List counters with the services each one handles
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const counters = await Counter.find({ office: req.user.office })
      .populate('services', 'name prefix')
      .sort('number');
    res.json({ counters });
  })
);

// Create
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const number = assertPositiveInt(body.number, 'number', 999);
    const label = body.label !== undefined ? assertName(body.label, 'label') : `Counter ${number}`;
    const services =
      body.services !== undefined ? await assertServicesInOffice(body.services, req.user.office) : [];

    const counter = await Counter.create({ office: req.user.office, number, label, services });
    res.status(201).json({ counter });
  })
);

// Update number, label, or which services it handles (status is controlled by staff in Step 5)
router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const counter = await Counter.findOne({ _id: req.params.id, office: req.user.office });
    if (!counter) throw httpError(404, 'Counter not found');

    if (body.number !== undefined) counter.number = assertPositiveInt(body.number, 'number', 999);
    if (body.label !== undefined) counter.label = assertName(body.label, 'label');
    if (body.services !== undefined) {
      counter.services = await assertServicesInOffice(body.services, req.user.office);
    }

    await counter.save();
    res.json({ counter });
  })
);

// Hard delete, only if nothing references the counter
router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const counter = await Counter.findOne({ _id: req.params.id, office: req.user.office });
    if (!counter) throw httpError(404, 'Counter not found');

    const inUse =
      (await Token.exists({ counter: counter._id })) ||
      (await User.exists({ assignedCounter: counter._id }));
    if (inUse) throw httpError(409, 'Counter has history or an assigned staff member and cannot be deleted');

    await counter.deleteOne();
    res.json({ message: 'Counter deleted' });
  })
);

module.exports = router;