const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const Notification = require('../models/Notification');
const User = require('../models/User');
const { env } = require('../config/env');
const { logger } = require('../utils/logger');

let ioInstance = null;
let mailTransporter = null;

function getTransporter() {
  if (!env.hasSmtp) return null;
  if (!mailTransporter) {
    mailTransporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
  }
  return mailTransporter;
}

function initSocket(httpServer) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: env.allowedOrigins,
      credentials: true,
    },
  });

  ioInstance.use((socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        (socket.handshake.headers?.authorization || '').replace(/^Bearer\s+/i, '');
      if (!token) {
        return next(new Error('Authentication required'));
      }
      const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
      socket.userId = decoded.sub;
      return next();
    } catch {
      return next(new Error('Invalid token'));
    }
  });

  ioInstance.on('connection', (socket) => {
    socket.join(`user:${socket.userId}`);
    logger.debug({ userId: socket.userId }, 'Socket client connected');
  });

  return ioInstance;
}

async function notifyUser({ userId, type, payload = {}, emailSubject, emailText }) {
  if (!userId) return null;

  const notification = await Notification.create({
    user: userId,
    type,
    payload,
  });

  if (ioInstance) {
    ioInstance.to(`user:${userId.toString()}`).emit('notification:new', {
      notification,
    });
  }

  const transporter = getTransporter();
  if (transporter && emailSubject && emailText) {
    try {
      const user = await User.findById(userId).select('email name');
      if (user?.email) {
        await transporter.sendMail({
          from: env.SMTP_FROM,
          to: user.email,
          subject: emailSubject,
          text: emailText,
        });
      }
    } catch (err) {
      logger.warn({ err: err.message, userId }, 'Optional email notification failed');
    }
  }

  return notification;
}

module.exports = {
  initSocket,
  notifyUser,
};
