const express = require('express');
const authMiddleware = require('../middlewares/authMiddleware');
const { requireGroupRole } = require('../middlewares/rbacMiddleware');
const groupController = require('../controllers/groupController');

const router = express.Router();

router.use(authMiddleware);

router.post('/', groupController.createGroup);
router.post('/join', groupController.joinGroup);
router.get('/my-groups', groupController.getMyGroups);

router.get(
  '/:groupId/dashboard',
  requireGroupRole('ADMIN', 'CO_ADMIN', 'MEMBER'),
  groupController.getGroupDashboard
);

router.patch(
  '/:groupId/rules',
  requireGroupRole('ADMIN'),
  groupController.updateGroupRules
);

router.patch(
  '/:groupId/wallets',
  requireGroupRole('ADMIN', 'CO_ADMIN'),
  groupController.updateWalletLocation
);

router.patch(
  '/:groupId/members/:userId/role',
  requireGroupRole('ADMIN'),
  groupController.updateMemberRole
);

router.post(
  '/:groupId/transfer-admin',
  requireGroupRole('ADMIN'),
  groupController.transferAdminRole
);

router.get(
  '/:groupId/exit-settlement/preview',
  requireGroupRole('ADMIN', 'CO_ADMIN', 'MEMBER'),
  groupController.previewExitSettlement
);

router.get(
  '/:groupId/exit-settlement/:userId/preview',
  requireGroupRole('ADMIN', 'CO_ADMIN', 'MEMBER'),
  groupController.previewExitSettlement
);

router.post(
  '/:groupId/members/:userId/exit',
  requireGroupRole('ADMIN'),
  groupController.executeMemberExit
);

router.get(
  '/:groupId/audit-logs',
  requireGroupRole('ADMIN', 'CO_ADMIN', 'MEMBER'),
  groupController.getAuditLogs
);

module.exports = router;
