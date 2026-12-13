const PDFDocument = require('pdfkit');
const ExcelJS = require('exceljs');

/**
 * Generates a PDF statement for a Group's Monthly or Annual Ledger.
 */
const generateGroupLedgerPdf = ({
  group,
  transactions = [],
  memberSummaries = [],
  periodLabel = 'All Time',
}) => {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 40 });
      const chunks = [];

      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      // Header
      doc
        .fillColor('#0F766E')
        .fontSize(18)
        .font('Helvetica-Bold')
        .text(`${group.groupName} - Ledger Statement`);

      doc
        .fillColor('#4B5563')
        .fontSize(10)
        .font('Helvetica')
        .text(`Period: ${periodLabel}  |  Invite Code: ${group.inviteCode}  |  Generated: ${new Date().toLocaleDateString('en-GB')}`);

      doc.moveDown(1);

      // Wallet Breakdown Summary
      const wb = group.walletBalances || {};
      const totalFund = (wb.cash || 0) + (wb.bkash || 0) + (wb.nagad || 0) + (wb.bank || 0);
      doc
        .roundedRect(40, doc.y, doc.page.width - 80, 48, 5)
        .fillAndStroke('#F3F4F6', '#D1D5DB');

      const summaryY = doc.y + 10;
      doc
        .fillColor('#111827')
        .fontSize(10)
        .font('Helvetica-Bold')
        .text(`Total Group Fund: BDT ${totalFund.toLocaleString('en-US')}`, 54, summaryY);

      doc
        .fillColor('#374151')
        .fontSize(9)
        .font('Helvetica')
        .text(
          `Cash: BDT ${wb.cash || 0}   |   bKash: BDT ${wb.bkash || 0}   |   Nagad: BDT ${wb.nagad || 0}   |   Bank: BDT ${wb.bank || 0}`,
          54,
          summaryY + 18
        );

      doc.moveDown(2.5);

      // Member Contribution Table
      doc
        .fillColor('#0F766E')
        .fontSize(12)
        .font('Helvetica-Bold')
        .text('Member Contribution Summary');
      doc.moveDown(0.5);

      memberSummaries.forEach((ms) => {
        if (doc.y > 730) doc.addPage();
        doc
          .fillColor('#111827')
          .fontSize(9.5)
          .font('Helvetica')
          .text(
            `${ms.name} (${ms.role}) — Contributed: BDT ${ms.totalContributed} | Profit Share: BDT ${ms.totalProfitShare} | Due Months: ${ms.dueMonthsCount} | Advance: BDT ${ms.advanceBalance}`
          );
        doc.moveDown(0.3);
      });

      doc.moveDown(1);

      // Transaction Ledger
      doc
        .fillColor('#0F766E')
        .fontSize(12)
        .font('Helvetica-Bold')
        .text(`Transactions (${transactions.length})`);
      doc.moveDown(0.5);

      transactions.forEach((trx, index) => {
        if (doc.y > 740) doc.addPage();
        const payDate = trx.paymentDate ? new Date(trx.paymentDate).toLocaleDateString('en-GB') : '-';
        const appDate = trx.approvedAt ? new Date(trx.approvedAt).toLocaleDateString('en-GB') : 'Pending';
        const memberName = trx.userId?.name || 'Member';
        doc
          .fillColor('#111827')
          .fontSize(9)
          .font('Helvetica-Bold')
          .text(
            `${index + 1}. ${trx.trxId} | ${memberName} | BDT ${trx.amount} (${trx.paymentMethod.toUpperCase()}) [${trx.status.toUpperCase()}]`
          );
        doc
          .fillColor('#4B5563')
          .fontSize(8.5)
          .font('Helvetica')
          .text(
            `    Months: ${(trx.forMonths || []).join(', ') || 'Advance'} | Paid: ${payDate} | Approved: ${appDate}`
          );
        doc.moveDown(0.4);
      });

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
};

/**
 * Generates an Excel (.xlsx) or UTF-8 CSV buffer for Group Ledger (supports Bengali + English headers).
 */
const generateGroupLedgerExcel = async ({
  group,
  transactions = [],
  format = 'xlsx',
}) => {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Group Saver';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Group Ledger');

  sheet.columns = [
    { header: 'Trx ID / রসিদ নং', key: 'trxId', width: 20 },
    { header: 'Member Name / সদস্যের নাম', key: 'memberName', width: 22 },
    { header: 'Type / ধরন', key: 'type', width: 15 },
    { header: 'Amount (BDT) / পরিমাণ', key: 'amount', width: 18 },
    { header: 'Method / মাধ্যম', key: 'method', width: 14 },
    { header: 'Cleared Months / মাস', key: 'forMonths', width: 22 },
    { header: 'Late Fine / জরিমানা', key: 'lateFine', width: 16 },
    { header: 'Status / অবস্থা', key: 'status', width: 14 },
    { header: 'Payment Date (জমার তারিখ)', key: 'paymentDate', width: 22 },
    { header: 'Approved At (অ্যাপ্রুভাল সময়)', key: 'approvedAt', width: 22 },
  ];

  sheet.getRow(1).font = { bold: true };

  transactions.forEach((trx) => {
    sheet.addRow({
      trxId: trx.receiptNumber || trx.trxId,
      memberName: trx.userId?.name || 'Unknown',
      type: trx.type,
      amount: trx.amount,
      method: trx.paymentMethod,
      forMonths: Array.isArray(trx.forMonths) ? trx.forMonths.join(', ') : '',
      lateFine: trx.lateFineApplied || 0,
      status: trx.status,
      paymentDate: trx.paymentDate ? new Date(trx.paymentDate).toISOString() : '',
      approvedAt: trx.approvedAt ? new Date(trx.approvedAt).toISOString() : '',
    });
  });

  if (format === 'csv') {
    const csvBuffer = await workbook.csv.writeBuffer();
    // Prepend UTF-8 BOM so Microsoft Excel renders Bengali characters cleanly
    return Buffer.concat([Buffer.from('\uFEFF', 'utf8'), Buffer.from(csvBuffer)]);
  }

  const xlsxBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(xlsxBuffer);
};

/**
 * Generates a PDF statement for a User's Private Personal Finance.
 */
const generatePersonalReportPdf = ({ user, transactions = [], periodLabel = 'All Time' }) => {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 40 });
      const chunks = [];

      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc
        .fillColor('#1D4ED8')
        .fontSize(18)
        .font('Helvetica-Bold')
        .text(`${user.name} - Personal Finance Statement`);

      doc
        .fillColor('#4B5563')
        .fontSize(10)
        .font('Helvetica')
        .text(`Period: ${periodLabel}  |  Generated: ${new Date().toLocaleDateString('en-GB')}`);

      doc.moveDown(1);

      let totalIncome = 0;
      let totalExpense = 0;
      transactions.forEach((t) => {
        if (t.type === 'income') totalIncome += Number(t.amount || 0);
        if (t.type === 'expense') totalExpense += Number(t.amount || 0);
      });

      doc
        .fillColor('#111827')
        .fontSize(11)
        .font('Helvetica-Bold')
        .text(
          `Total Income: BDT ${totalIncome.toLocaleString('en-US')}   |   Total Expense: BDT ${totalExpense.toLocaleString('en-US')}   |   Net Savings: BDT ${(totalIncome - totalExpense).toLocaleString('en-US')}`
        );

      doc.moveDown(1);

      transactions.forEach((t, idx) => {
        if (doc.y > 740) doc.addPage();
        const dateStr = t.date ? new Date(t.date).toLocaleDateString('en-GB') : '-';
        const syncTag = t.isAutoSyncedFromGroup ? ' [Auto-Synced Group Savings]' : '';
        doc
          .fillColor('#111827')
          .fontSize(9.5)
          .font('Helvetica')
          .text(
            `${idx + 1}. [${dateStr}] ${t.type.toUpperCase()} | ${t.category} | BDT ${t.amount} (${t.wallet})${syncTag}${t.note ? ` - ${t.note}` : ''}`
          );
        doc.moveDown(0.3);
      });

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
};

/**
 * Generates a UTF-8 CSV or Excel buffer for Personal Finance transactions.
 */
const generatePersonalReportExcel = async ({ transactions = [], format = 'csv' }) => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Personal Finance');

  sheet.columns = [
    { header: 'Date / তারিখ', key: 'date', width: 22 },
    { header: 'Type / ধরন', key: 'type', width: 12 },
    { header: 'Category / ক্যাটাগরি', key: 'category', width: 20 },
    { header: 'Wallet / ওয়ালেট', key: 'wallet', width: 14 },
    { header: 'Amount (BDT) / পরিমাণ', key: 'amount', width: 18 },
    { header: 'Group Auto-Sync', key: 'autoSync', width: 16 },
    { header: 'Note / নোট', key: 'note', width: 30 },
  ];

  sheet.getRow(1).font = { bold: true };

  transactions.forEach((t) => {
    sheet.addRow({
      date: t.date ? new Date(t.date).toISOString() : '',
      type: t.type,
      category: t.category,
      wallet: t.wallet,
      amount: t.amount,
      autoSync: t.isAutoSyncedFromGroup ? 'Yes' : 'No',
      note: t.note || '',
    });
  });

  if (format === 'csv') {
    const csvBuffer = await workbook.csv.writeBuffer();
    return Buffer.concat([Buffer.from('\uFEFF', 'utf8'), Buffer.from(csvBuffer)]);
  }

  const xlsxBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(xlsxBuffer);
};

module.exports = {
  generateGroupLedgerPdf,
  generateGroupLedgerExcel,
  generatePersonalReportPdf,
  generatePersonalReportExcel,
};
