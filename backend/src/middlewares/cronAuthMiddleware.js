const crypto = require('crypto');
const env = require('../config/env');

const cronAuthMiddleware = (req, res, next) => {
  const providedSecret =
    req.headers['x-cron-secret'] ||
    (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')
      ? req.headers.authorization.split(' ')[1]
      : '');

  if (!env.CRON_SECRET) {
    return res.status(503).json({
      success: false,
      message: 'CRON_SECRET is not configured on the server.',
    });
  }

  if (!providedSecret) {
    return res.status(401).json({
      success: false,
      message: 'Missing cron authorization secret.',
    });
  }

  const expectedBuf = Buffer.from(env.CRON_SECRET, 'utf8');
  const providedBuf = Buffer.from(String(providedSecret), 'utf8');

  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    return res.status(403).json({
      success: false,
      message: 'Invalid cron authorization secret.',
    });
  }

  next();
};

module.exports = cronAuthMiddleware;
