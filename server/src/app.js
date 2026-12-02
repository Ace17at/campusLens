const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('path');
const { env } = require('./config/env');
const { httpLogger } = require('./utils/logger');
const { applySecurityMiddleware, apiLimiter } = require('./middleware/security');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');
const authRoutes = require('./routes/auth.routes');
const itemsRoutes = require('./routes/items.routes');
const matchesRoutes = require('./routes/matches.routes');
const searchRoutes = require('./routes/search.routes');
const claimsRoutes = require('./routes/claims.routes');
const notificationsRoutes = require('./routes/notifications.routes');
const adminRoutes = require('./routes/admin.routes');
const healthRoutes = require('./routes/health.routes');

function createApp() {
  const app = express();

  if (env.TRUST_PROXY) {
    app.set('trust proxy', 1);
  }

  app.use(httpLogger);
  applySecurityMiddleware(app);
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));
  app.use(cookieParser());

  // Serve local fallback uploads when Cloudinary is not configured
  app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads')));

  // Health endpoints (root /health for Render and /api/v1/health per PRD)
  app.use('/health', healthRoutes);
  app.use('/api/v1/health', healthRoutes);

  // API v1 routes
  app.use('/api/v1', apiLimiter);
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/items', itemsRoutes);
  app.use('/api/v1/matches', matchesRoutes);
  app.use('/api/v1/search', searchRoutes);
  app.use('/api/v1/claims', claimsRoutes);
  app.use('/api/v1/notifications', notificationsRoutes);
  app.use('/api/v1/admin', adminRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
