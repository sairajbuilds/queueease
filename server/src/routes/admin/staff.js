const express = require('express');
const bcrypt = require('bcryptjs');
const { User, Counter } = require('../../models');
const asyncHandler = require('../../utils/asyncHandler');
const httpError = require('../../utils/httpError');
const {
  validateIdParam,
  assertName,
  assertEmail,
  assertBoolean,
  isObjectId,
} = require('../../utils/validate');

const router = express.Router();
router.param('id', validateIdParam);

async function validateCounter(counterId, officeId, excludeUserId = null) {
  if (!counterId) return null;

  if (!isObjectId(counterId)) {
    throw httpError(400, 'Invalid counter id');
  }

  const counter = await Counter.findOne({
    _id: counterId,
    office: officeId,
  });

  if (!counter) {
    throw httpError(400, 'Counter not found in your office');
  }

  const filter = {
    assignedCounter: counter._id,
    isActive: true,
    role: 'staff',
  };

  if (excludeUserId) filter._id = { $ne: excludeUserId };

  if (await User.exists(filter)) {
    throw httpError(409, 'This counter already has an active staff member');
  }

  return counter._id;
}

// List staff members in the admin's office.
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const staff = await User.find({
      office: req.user.office,
      role: 'staff',
    })
      .select('name email isActive assignedCounter')
      .populate('assignedCounter', 'number')
      .sort('name');

    res.json({
      staff: staff.map((user) => ({
        id: user._id,
        name: user.name,
        email: user.email,
        isActive: user.isActive,
        assignedCounter: user.assignedCounter
          ? {
              id: user.assignedCounter._id,
              number: user.assignedCounter.number,
            }
          : null,
      })),
    });
  })
);

// Create a staff account.
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const name = assertName(body.name);
    const email = assertEmail(body.email);

    if (typeof body.password !== 'string' || body.password.length < 8) {
      throw httpError(400, 'Password must contain at least 8 characters');
    }

    if (await User.exists({ email })) {
      throw httpError(409, 'An account with this email already exists');
    }

    const assignedCounter = await validateCounter(
      body.assignedCounter,
      req.user.office
    );

    const passwordHash = await bcrypt.hash(body.password, 10);

    try {
      const user = await User.create({
        name,
        email,
        passwordHash,
        role: 'staff',
        office: req.user.office,
        assignedCounter,
      });

      res.status(201).json({
        staff: {
          id: user._id,
          name: user.name,
          email: user.email,
          isActive: user.isActive,
          assignedCounter,
        },
      });
    } catch (error) {
      if (error.code === 11000) {
        throw httpError(409, 'An account with this email already exists');
      }
      throw error;
    }
  })
);

// Update counter assignment, password or account status.
router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const body = req.body || {};

    const user = await User.findOne({
      _id: req.params.id,
      office: req.user.office,
      role: 'staff',
    });

    if (!user) throw httpError(404, 'Staff member not found');

    if (body.assignedCounter !== undefined) {
      user.assignedCounter = await validateCounter(
        body.assignedCounter,
        req.user.office,
        user._id
      );
    }

    if (body.password !== undefined) {
      if (typeof body.password !== 'string' || body.password.length < 8) {
        throw httpError(400, 'Password must contain at least 8 characters');
      }
      user.passwordHash = await bcrypt.hash(body.password, 10);
    }

    if (body.isActive !== undefined) {
      user.isActive = assertBoolean(body.isActive, 'isActive');
    }

    await user.save();

    res.json({
      staff: {
        id: user._id,
        name: user.name,
        email: user.email,
        isActive: user.isActive,
        assignedCounter: user.assignedCounter,
      },
    });
  })
);

module.exports = router;
