const express = require('express');
const authMiddleware = require('../middlewares/authMiddleware');
const authController = require('../controllers/authController');

const router = express.Router();

router.post('/register', authController.register);
router.post('/login', authController.login);

router.use(authMiddleware);
router.get('/me', authController.getMe);
router.patch('/profile', authController.updateProfile);
router.post('/pin-lock', authController.setPinLock);
router.post('/pin-lock/verify', authController.verifyPinLock);
router.put('/push-token', authController.updatePushToken);
router.post('/cloud-backup', authController.triggerCloudBackup);

module.exports = router;
