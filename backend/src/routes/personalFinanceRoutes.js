const express = require('express');
const authMiddleware = require('../middlewares/authMiddleware');
const personalFinanceController = require('../controllers/personalFinanceController');

const router = express.Router();

router.use(authMiddleware);

router.get('/dashboard', personalFinanceController.getPersonalDashboard);

router.post('/transactions', personalFinanceController.addPersonalTransaction);
router.post('/transactions/sync', personalFinanceController.syncOfflineTransactions);
router.get('/transactions', personalFinanceController.getPersonalTransactions);
router.delete('/transactions/:txId', personalFinanceController.deletePersonalTransaction);

router.post('/buckets', personalFinanceController.createBucket);
router.get('/buckets', personalFinanceController.getBuckets);
router.post('/buckets/:bucketId/contribute', personalFinanceController.contributeToBucket);

router.put('/budgets', personalFinanceController.upsertBudget);
router.get('/budgets', personalFinanceController.getBudgets);

router.post('/debts-bills', personalFinanceController.createDebtOrBill);
router.get('/debts-bills', personalFinanceController.getDebtsAndBills);
router.post('/debts-bills/:recordId/settle', personalFinanceController.settleDebtOrBill);

module.exports = router;
