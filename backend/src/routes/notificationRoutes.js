const express = require('express');
const authMiddleware = require('../middlewares/authMiddleware');
const cronAuthMiddleware = require('../middlewares/cronAuthMiddleware');
const notificationController = require('../controllers/notificationController');

const router = express.Router();

router.get(
  '/cron/run-checks',
  cronAuthMiddleware,
  notificationController.triggerManualCronCheck
);

router.post(
  '/cron/run-checks',
  cronAuthMiddleware,
  notificationController.triggerManualCronCheck
);

router.use(authMiddleware);
router.get('/', notificationController.getMyNotifications);
router.patch('/:notificationId/read', notificationController.markAsRead);
router.patch('/read-all', notificationController.markAllAsRead);

module.exports = router;
