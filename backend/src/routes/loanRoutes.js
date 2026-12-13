const express = require('express');
const authMiddleware = require('../middlewares/authMiddleware');
const { requireGroupRole } = require('../middlewares/rbacMiddleware');
const loanController = require('../controllers/loanController');

const router = express.Router({ mergeParams: true });

router.use(authMiddleware);

router.post(
  '/:groupId/loans/request',
  requireGroupRole('ADMIN', 'CO_ADMIN', 'MEMBER'),
  loanController.requestLoan
);

router.get(
  '/:groupId/loans',
  requireGroupRole('ADMIN', 'CO_ADMIN', 'MEMBER'),
  loanController.getGroupLoans
);

router.post(
  '/:groupId/loans/:loanId/decision',
  requireGroupRole('ADMIN'),
  loanController.approveOrRejectLoan
);

router.post(
  '/:groupId/loans/:loanId/repay',
  requireGroupRole('ADMIN', 'CO_ADMIN'),
  loanController.recordLoanRepayment
);

module.exports = router;
