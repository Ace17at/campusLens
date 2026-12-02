process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-key-at-least-32-chars';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-key-at-least-32-chars';

const request = require('supertest');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const { createApp } = require('../src/app');
const { connectDb, disconnectDb } = require('../src/config/db');
const User = require('../src/models/User');
const Item = require('../src/models/Item');
const Notification = require('../src/models/Notification');

const TEST_DB_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/campuslens_test_admin';

describe('Notifications & Admin APIs (Phase 6)', () => {
  let app;
  let studentToken;
  let adminToken;
  let studentId;

  beforeAll(async () => {
    await connectDb(TEST_DB_URI);
    await mongoose.connection.db.dropDatabase();
    app = createApp();
  });

  afterAll(async () => {
    await mongoose.connection.db.dropDatabase();
    await disconnectDb();
  });

  beforeEach(async () => {
    jest.restoreAllMocks();
    await Notification.deleteMany({});
    await Item.deleteMany({});
    await User.deleteMany({});

    const sRes = await request(app).post('/api/v1/auth/register').send({
      name: 'Normal Student',
      email: 'student@campus.edu',
      password: 'Password123!',
    });
    studentToken = sRes.body.accessToken;
    studentId = sRes.body.user.id;

    // Seed an admin account directly in DB
    const passwordHash = await bcrypt.hash('AdminPass123!', 10);
    await User.create({
      name: 'Campus Admin',
      email: 'admin@campus.edu',
      passwordHash,
      role: 'admin',
    });

    const aRes = await request(app).post('/api/v1/auth/login').send({
      email: 'admin@campus.edu',
      password: 'AdminPass123!',
    });
    adminToken = aRes.body.accessToken;
  });

  test('enforces admin role guard on all /admin routes', async () => {
    const statsDenied = await request(app)
      .get('/api/v1/admin/stats')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(statsDenied.status).toBe(403);

    const queueDenied = await request(app)
      .get('/api/v1/admin/queue')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(queueDenied.status).toBe(403);

    const modDenied = await request(app)
      .patch(`/api/v1/admin/items/${new mongoose.Types.ObjectId()}`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ moderationStatus: 'flagged' });
    expect(modDenied.status).toBe(403);
  });

  test('admin stats, moderation queue, and notification creation work end to end', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ embedding: new Array(384).fill(0.02), dim: 384 }),
    });

    const itemRes = await request(app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        type: 'lost',
        title: 'Blue campus hoodie',
        description: 'Left in auditorium row C',
        category: 'clothing',
        colors: ['blue'],
        zone: 'Main Auditorium',
      });
    expect(itemRes.status).toBe(201);
    const itemId = itemRes.body.item._id;

    // Admin flags item -> creates notification for student
    const modRes = await request(app)
      .patch(`/api/v1/admin/items/${itemId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ moderationStatus: 'flagged', moderationNote: 'Needs clearer description' });

    expect(modRes.status).toBe(200);
    expect(modRes.body.item.moderationStatus).toBe('flagged');

    // Admin stats & queue
    const statsRes = await request(app)
      .get('/api/v1/admin/stats')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.summary.totalItems).toBe(1);
    expect(statsRes.body.byCategory[0]).toEqual({ category: 'clothing', count: 1 });

    const queueRes = await request(app)
      .get('/api/v1/admin/queue')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(queueRes.status).toBe(200);
    expect(queueRes.body.items).toHaveLength(1);

    // Student sees notification and marks it read
    const notifRes = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.unreadCount).toBe(1);
    expect(notifRes.body.notifications[0].user).toBe(studentId);
    expect(notifRes.body.notifications[0].type).toBe('item_moderated');

    const notifId = notifRes.body.notifications[0]._id;
    const readRes = await request(app)
      .patch(`/api/v1/notifications/${notifId}/read`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(readRes.status).toBe(200);
    expect(readRes.body.notification.readAt).toBeTruthy();
  });
});
