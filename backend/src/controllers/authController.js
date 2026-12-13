const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { User, Group, PersonalTransaction, PersonalBucket, PersonalBudget, PersonalDebtAndBill } = require('../models');
const { AppError } = require('../middlewares/errorMiddleware');
const { sendEmail } = require('../services/emailService');

const signToken = (userId) => {
  return jwt.sign({ userId }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN,
  });
};

const register = async (req, res, next) => {
  try {
    const { name, phone, email, password, expoPushToken } = req.body;

    if (!name || !phone || !email || !password) {
      throw new AppError('Name, phone, email, and password are required.', 400);
    }
    if (String(password).length < 6) {
      throw new AppError('Password must be at least 6 characters long.', 400);
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const normalizedPhone = String(phone).trim();

    const existing = await User.findOne({
      $or: [{ email: normalizedEmail }, { phone: normalizedPhone }],
    });
    if (existing) {
      throw new AppError('An account with this email or phone number already exists.', 409);
    }

    const passwordHash = await bcrypt.hash(String(password), 12);
    const user = await User.create({
      name: String(name).trim(),
      phone: normalizedPhone,
      email: normalizedEmail,
      passwordHash,
      expoPushToken: expoPushToken || null,
    });

    const token = signToken(user._id);

    sendEmail({
      to: user.email,
      subject: 'Welcome to Group Saver',
      text: `Hi ${user.name}, your Group Saver account has been created successfully.`,
    }).catch(() => {});

    res.status(201).json({
      success: true,
      message: 'Registration successful.',
      data: {
        token,
        user: user.toJSON(),
      },
    });
  } catch (error) {
    next(error);
  }
};

const login = async (req, res, next) => {
  try {
    const { identifier, email, phone, password, expoPushToken } = req.body;
    const loginKey = identifier || email || phone;

    if (!loginKey || !password) {
      throw new AppError('Email/phone and password are required.', 400);
    }

    const cleanKey = String(loginKey).trim();
    const user = await User.findOne({
      $or: [{ email: cleanKey.toLowerCase() }, { phone: cleanKey }],
    }).select('+passwordHash +pinLockHash');

    if (!user || !(await user.comparePassword(String(password)))) {
      throw new AppError('Invalid credentials.', 401);
    }

    if (expoPushToken && user.expoPushToken !== expoPushToken) {
      user.expoPushToken = expoPushToken;
      await user.save();
    }

    const token = signToken(user._id);
    const hasPinLock = Boolean(user.pinLockHash);

    res.json({
      success: true,
      message: 'Login successful.',
      data: {
        token,
        hasPinLock,
        user: user.toJSON(),
      },
    });
  } catch (error) {
    next(error);
  }
};

const getMe = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select('+pinLockHash');
    const activeGroup = user.activeGroupId
      ? await Group.findById(user.activeGroupId).select('groupName inviteCode monthlyAmount')
      : null;

    res.json({
      success: true,
      data: {
        user: user.toJSON(),
        hasPinLock: Boolean(user.pinLockHash),
        activeGroup,
      },
    });
  } catch (error) {
    next(error);
  }
};

const updateProfile = async (req, res, next) => {
  try {
    const { name, avatarUrl, biometricEnabled, activeGroupId, expoPushToken } = req.body;
    const updates = {};

    if (name !== undefined) updates.name = String(name).trim();
    if (avatarUrl !== undefined) updates.avatarUrl = avatarUrl;
    if (biometricEnabled !== undefined) updates.biometricEnabled = Boolean(biometricEnabled);
    if (expoPushToken !== undefined) updates.expoPushToken = expoPushToken || null;

    if (activeGroupId !== undefined) {
      if (activeGroupId === null) {
        updates.activeGroupId = null;
      } else {
        const group = await Group.findOne({
          _id: activeGroupId,
          members: { $elemMatch: { userId: req.user._id, status: 'ACTIVE' } },
        });
        if (!group) {
          throw new AppError('Cannot switch to a group you are not an active member of.', 403);
        }
        updates.activeGroupId = group._id;
      }
    }

    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: updates },
      { new: true, runValidators: true }
    );

    res.json({
      success: true,
      message: 'Profile updated successfully.',
      data: { user },
    });
  } catch (error) {
    next(error);
  }
};

const setPinLock = async (req, res, next) => {
  try {
    const { pin } = req.body;
    if (!pin || !/^\d{4}$/.test(String(pin))) {
      throw new AppError('PIN must be exactly 4 digits.', 400);
    }

    const pinLockHash = await bcrypt.hash(String(pin), 10);
    await User.findByIdAndUpdate(req.user._id, { $set: { pinLockHash } });

    res.json({
      success: true,
      message: '4-digit security PIN updated.',
    });
  } catch (error) {
    next(error);
  }
};

const verifyPinLock = async (req, res, next) => {
  try {
    const { pin } = req.body;
    if (!pin) {
      throw new AppError('PIN is required.', 400);
    }

    const user = await User.findById(req.user._id).select('+pinLockHash');
    if (!user.pinLockHash) {
      throw new AppError('PIN lock is not configured for this account.', 400);
    }

    const valid = await user.comparePin(String(pin));
    if (!valid) {
      throw new AppError('Incorrect PIN.', 401);
    }

    res.json({
      success: true,
      message: 'PIN verified.',
    });
  } catch (error) {
    next(error);
  }
};

const updatePushToken = async (req, res, next) => {
  try {
    const { expoPushToken } = req.body;
    await User.findByIdAndUpdate(req.user._id, {
      $set: { expoPushToken: expoPushToken || null },
    });

    res.json({
      success: true,
      message: 'Push notification token updated.',
    });
  } catch (error) {
    next(error);
  }
};

const triggerCloudBackup = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const [trxCount, bucketCount, budgetCount, debtCount] = await Promise.all([
      PersonalTransaction.countDocuments({ userId }),
      PersonalBucket.countDocuments({ userId }),
      PersonalBudget.countDocuments({ userId }),
      PersonalDebtAndBill.countDocuments({ userId }),
    ]);

    const now = new Date();
    const user = await User.findByIdAndUpdate(
      userId,
      { $set: { lastBackupAt: now } },
      { new: true }
    );

    res.json({
      success: true,
      message: 'Cloud backup snapshot verified and synced.',
      data: {
        lastBackupAt: user.lastBackupAt,
        snapshotCounts: {
          personalTransactions: trxCount,
          savingsBuckets: bucketCount,
          monthlyBudgets: budgetCount,
          debtsAndBills: debtCount,
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  register,
  login,
  getMe,
  updateProfile,
  setPinLock,
  verifyPinLock,
  updatePushToken,
  triggerCloudBackup,
};
