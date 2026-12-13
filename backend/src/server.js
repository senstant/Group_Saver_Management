const mongoose = require('mongoose');
const app = require('./app');
const env = require('./config/env');
const connectDB = require('./config/db');
const { initCronJobs } = require('./jobs/cronJobs');

let server = null;

const startServer = async () => {
  try {
    await connectDB();
    if (!process.env.VERCEL) {
      initCronJobs();
    }

    server = app.listen(env.PORT, () => {
      console.log(`Group Saver API server running on port ${env.PORT} (${env.NODE_ENV})`);
    });
  } catch (error) {
    console.error('Failed to start server:', error.message);
    process.exit(1);
  }
};

const shutdown = async (signal) => {
  console.log(`${signal} received. Closing server gracefully...`);
  if (server) {
    server.close(async () => {
      await mongoose.connection.close();
      process.exit(0);
    });
  } else {
    process.exit(0);
  }
};

if (require.main === module) {
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  process.on('unhandledRejection', (err) => {
    console.error('Unhandled Promise Rejection:', err);
    shutdown('unhandledRejection');
  });

  startServer();
}

module.exports = app;
