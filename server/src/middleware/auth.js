const jwt = require('jsonwebtoken');
const AppError = require('../utils/AppError');
const { env } = require('../config/env');
const User = require('../models/User');

async function extractUserFromHeader(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
  const user = await User.findById(decoded.sub).select('-passwordHash -refreshTokenHash');
  return user;
}

async function requireAuth(req, _res, next) {
  try {
    const user = await extractUserFromHeader(req);
    if (!user) {
      return next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
    }
    req.user = user;
    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError' || err.name === 'JsonWebTokenError') {
      return next(new AppError('Invalid or expired access token', 401, 'INVALID_TOKEN'));
    }
    return next(err);
  }
}

async function optionalAuth(req, _res, next) {
  try {
    req.user = await extractUserFromHeader(req);
    next();
  } catch {
    req.user = null;
    next();
  }
}

function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
    }
    if (!roles.includes(req.user.role)) {
      return next(new AppError('Insufficient permissions', 403, 'FORBIDDEN'));
    }
    return next();
  };
}

module.exports = { requireAuth, optionalAuth, requireRole };
