const express = require('express');
const authMiddleware = require('../middlewares/authMiddleware');
const { requireGroupRole } = require('../middlewares/rbacMiddleware');
const { uploadProofImage } = require('../middlewares/uploadMiddleware');
const transactionController = require('../controllers/transactionController');

const router = express.Router({ mergeParams: true });

router.use(authMiddleware);

router.post(
  '/:groupId/transactions/request',
  requireGroupRole('ADMIN', 'CO_ADMIN', 'MEMBER'),
  uploadProofImage.single('proofImage'),
  transactionController.submitPaymentRequest
);

router.post(
  '/:groupId/transactions/direct-cash',
  requireGroupRole('ADMIN', 'CO_ADMIN'),
  transactionController.directCashEntry
);

router.get(
  '/:groupId/transactions',
  requireGroupRole('ADMIN', 'CO_ADMIN', 'MEMBER'),
  transactionController.getGroupTransactions
);

router.post(
  '/:groupId/transactions/:trxId/approve',
  requireGroupRole('ADMIN', 'CO_ADMIN'),
  transactionController.approvePaymentRequest
);

router.post(
  '/:groupId/transactions/:trxId/reject',
  requireGroupRole('ADMIN', 'CO_ADMIN'),
  transactionController.rejectPaymentRequest
);

router.patch(
  '/:groupId/transactions/:trxId',
  requireGroupRole('ADMIN', 'CO_ADMIN'),
  transactionController.editTransaction
);

router.delete(
  '/:groupId/transactions/:trxId',
  requireGroupRole('ADMIN', 'CO_ADMIN'),
  transactionController.deleteTransaction
);

router.get(
  '/:groupId/transactions/:trxId/receipt',
  requireGroupRole('ADMIN', 'CO_ADMIN', 'MEMBER'),
  transactionController.downloadReceiptPdf
);

module.exports = router;
