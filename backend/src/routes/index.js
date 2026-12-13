const express = require('express');
const authRoutes = require('./authRoutes');
const groupRoutes = require('./groupRoutes');
const transactionRoutes = require('./transactionRoutes');
const proposalRoutes = require('./proposalRoutes');
const loanRoutes = require('./loanRoutes');
const personalFinanceRoutes = require('./personalFinanceRoutes');
const reportRoutes = require('./reportRoutes');
const notificationRoutes = require('./notificationRoutes');

const router = express.Router();

router.use('/auth', authRoutes);
router.use('/groups', groupRoutes);
router.use('/groups', transactionRoutes);
router.use('/groups', proposalRoutes);
router.use('/groups', loanRoutes);
router.use('/personal', personalFinanceRoutes);
router.use('/reports', reportRoutes);
router.use('/notifications', notificationRoutes);

module.exports = router;
