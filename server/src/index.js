const http = require('http');
const { createApp } = require('./app');
const { connectDb, disconnectDb } = require('./config/db');
const { env } = require('./config/env');
const { logger } = require('./utils/logger');
const { startScheduler } = require('./jobs/scheduler');
const { initSocket } = require('./services/notifications.service');

async function start() {
  await connectDb();
  const app = createApp();
  const server = http.createServer(app);
  initSocket(server);
  const stopScheduler = startScheduler();

  server.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'CampusLens API server listening');
  });

  const shutdown = async (signal) => {
    logger.info({ signal }, 'Graceful shutdown initiated');
    stopScheduler();
    server.close(async () => {
      await disconnectDb();
      logger.info('Server and database closed cleanly');
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch((err) => {
  logger.error({ err }, 'Failed to start server');
  process.exit(1);
});
