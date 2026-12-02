const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const mongoSanitize = require('express-mongo-sanitize');
const rateLimit = require('express-rate-limit');
const { env } = require('../config/env');
const AppError = require('../utils/AppError');

function isAllowedOrigin(origin) {
  if (!origin) return true;
  if (env.allowedOrigins.includes(origin)) return true;
  if (env.NODE_ENV !== 'production') {
    const normalized = origin.replace('://127.0.0.1', '://localhost');
    const alt = origin.replace('://localhost', '://127.0.0.1');
    if (env.allowedOrigins.includes(normalized) || env.allowedOrigins.includes(alt)) {
      return true;
    }
  }
  return false;
}

function buildCorsOptions() {
  return {
    origin(origin, callback) {
      if (isAllowedOrigin(origin)) return callback(null, true);
      return callback(new AppError(`Origin ${origin} not allowed by CORS`, 403, 'CORS_DENIED'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-request-id'],
  };
}

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'test' ? 2000 : 300,
  standardHeaders: true,
  legacyHeaders: false,
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'test' ? 500 : 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many authentication attempts. Please try again later.',
    },
  },
});

const claimLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'test' ? 500 : 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many claim requests. Please wait before trying again.',
    },
  },
});

function applySecurityMiddleware(app) {
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(cors(buildCorsOptions()));
  app.use(compression());
  app.use(mongoSanitize());
}

module.exports = {
  applySecurityMiddleware,
  apiLimiter,
  authLimiter,
  claimLimiter,
};
