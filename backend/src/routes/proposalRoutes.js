const express = require('express');
const authMiddleware = require('../middlewares/authMiddleware');
const { requireGroupRole } = require('../middlewares/rbacMiddleware');
const proposalController = require('../controllers/proposalController');

const router = express.Router({ mergeParams: true });

router.use(authMiddleware);

router.post(
  '/:groupId/proposals',
  requireGroupRole('ADMIN', 'CO_ADMIN', 'MEMBER'),
  proposalController.createProposal
);

router.get(
  '/:groupId/proposals',
  requireGroupRole('ADMIN', 'CO_ADMIN', 'MEMBER'),
  proposalController.getGroupProposals
);

router.post(
  '/:groupId/proposals/:proposalId/vote',
  requireGroupRole('ADMIN', 'CO_ADMIN', 'MEMBER'),
  proposalController.castVote
);

router.post(
  '/:groupId/proposals/:proposalId/execute',
  requireGroupRole('ADMIN'),
  proposalController.executeProposal
);

module.exports = router;
