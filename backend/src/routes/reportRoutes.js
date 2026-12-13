const express = require('express');
const authMiddleware = require('../middlewares/authMiddleware');
const { requireGroupRole } = require('../middlewares/rbacMiddleware');
const reportController = require('../controllers/reportController');

const router = express.Router();

router.use(authMiddleware);

router.get(
  '/groups/:groupId/analytics',
  requireGroupRole('ADMIN', 'CO_ADMIN', 'MEMBER'),
  reportController.getGroupAnalytics
);

router.get(
  '/groups/:groupId/export',
  requireGroupRole('ADMIN', 'CO_ADMIN', 'MEMBER'),
  reportController.exportGroupReport
);

router.get('/personal/analytics', reportController.getPersonalAnalytics);
router.get('/personal/export', reportController.exportPersonalReport);

module.exports = router;
