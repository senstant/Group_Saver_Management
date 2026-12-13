const PDFDocument = require('pdfkit');

/**
 * Generates an official Digital Money Receipt PDF buffer with Dual Timestamps and Receipt ID.
 */
const generateDigitalReceiptPdf = ({ transaction, group, memberUser, approverUser }) => {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A5', margin: 36 });
      const chunks = [];

      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      // Header Banner
      doc
        .rect(0, 0, doc.page.width, 82)
        .fill('#0F766E');

      doc
        .fillColor('#FFFFFF')
        .fontSize(18)
        .font('Helvetica-Bold')
        .text('GROUP SAVER', 36, 22);

      doc
        .fontSize(10)
        .font('Helvetica')
        .text('Official Digital Money Receipt', 36, 46);

      doc
        .fontSize(10)
        .font('Helvetica-Bold')
        .text(`Receipt #: ${transaction.receiptNumber || transaction.trxId}`, 36, 26, {
          align: 'right',
        });

      doc.moveDown(3);
      doc.fillColor('#111827');

      // Amount Highlight Box
      doc
        .roundedRect(36, 100, doc.page.width - 72, 58, 6)
        .fillAndStroke('#F0FDFA', '#99F6E4');

      doc
        .fillColor('#0F766E')
        .fontSize(10)
        .font('Helvetica-Bold')
        .text('APPROVED DEPOSIT AMOUNT', 50, 112);

      doc
        .fillColor('#111827')
        .fontSize(20)
        .font('Helvetica-Bold')
        .text(`BDT ${Number(transaction.amount).toLocaleString('en-US')}`, 50, 128);

      doc
        .fillColor('#065F46')
        .fontSize(10)
        .font('Helvetica-Bold')
        .text(`STATUS: ${String(transaction.status).toUpperCase()}`, 50, 122, {
          align: 'right',
          width: doc.page.width - 100,
        });

      let y = 178;
      const drawRow = (label, value) => {
        doc
          .fillColor('#6B7280')
          .fontSize(9)
          .font('Helvetica')
          .text(label, 36, y, { width: 130 });

        doc
          .fillColor('#111827')
          .fontSize(9.5)
          .font('Helvetica-Bold')
          .text(String(value || '-'), 170, y, { width: doc.page.width - 206 });

        y += 20;
      };

      drawRow('Group Name', group?.groupName);
      drawRow('Member Name', memberUser?.name);
      drawRow('Member Phone', memberUser?.phone);
      drawRow('System Trx ID', transaction.trxId);
      drawRow('Payment Method', String(transaction.paymentMethod).toUpperCase());
      if (transaction.externalTrxId) {
        drawRow('Sender TrxID', transaction.externalTrxId);
      }
      drawRow(
        'Cleared Month(s)',
        Array.isArray(transaction.forMonths) && transaction.forMonths.length > 0
          ? transaction.forMonths.join(', ')
          : 'Advance / Adjustment'
      );
      drawRow('Base Deposit', `BDT ${transaction.baseDepositAmount || 0}`);
      drawRow('Late Fine', `BDT ${transaction.lateFineApplied || 0}`);
      drawRow('Advance Added', `BDT ${transaction.advanceAdded || 0}`);
      drawRow(
        'Payment Date (Sent)',
        transaction.paymentDate ? new Date(transaction.paymentDate).toLocaleString('en-GB') : '-'
      );
      drawRow(
        'Approved At (Verified)',
        transaction.approvedAt ? new Date(transaction.approvedAt).toLocaleString('en-GB') : '-'
      );
      drawRow('Approved By', approverUser?.name || 'Group Admin');

      doc
        .moveTo(36, y + 10)
        .lineTo(doc.page.width - 36, y + 10)
        .strokeColor('#E5E7EB')
        .stroke();

      doc
        .fillColor('#6B7280')
        .fontSize(8)
        .font('Helvetica')
        .text(
          'This receipt is digitally verified and logged in the immutable Group Audit Ledger.',
          36,
          y + 20,
          { align: 'center', width: doc.page.width - 72 }
        );

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
};

module.exports = {
  generateDigitalReceiptPdf,
};
