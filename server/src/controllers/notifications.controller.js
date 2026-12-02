const Notification = require('../models/Notification');
const AppError = require('../utils/AppError');

async function listNotifications(req, res, next) {
  try {
    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(50),
      Notification.countDocuments({ user: req.user._id, readAt: null }),
    ]);

    res.status(200).json({ notifications, unreadCount });
  } catch (err) {
    next(err);
  }
}

async function markRead(req, res, next) {
  try {
    if (req.params.id === 'read-all') {
      await Notification.updateMany(
        { user: req.user._id, readAt: null },
        { $set: { readAt: new Date() } },
      );
      return res.status(200).json({ message: 'All notifications marked as read' });
    }

    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, user: req.user._id },
      { $set: { readAt: new Date() } },
      { new: true },
    );
    if (!notification) {
      throw new AppError('Notification not found', 404, 'NOTIFICATION_NOT_FOUND');
    }

    return res.status(200).json({ notification });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listNotifications,
  markRead,
};
