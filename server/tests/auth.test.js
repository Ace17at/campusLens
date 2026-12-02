process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-key-at-least-32-chars';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-key-at-least-32-chars';

const request = require('supertest');
const mongoose = require('mongoose');
const { createApp } = require('../src/app');
const { connectDb, disconnectDb } = require('../src/config/db');
const { env } = require('../src/config/env');
const User = require('../src/models/User');

const TEST_DB_URI = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/campuslens_test_auth';

describe('Auth & Health API (Phase 2)', () => {
  let app;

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
    await User.deleteMany({});
    env.ALLOWED_EMAIL_DOMAIN = '';
  });

  test('GET /api/v1/health returns ok when DB is connected', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('connected');
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  test('Register, login, me, refresh, and logout flow', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      name: 'Alice Student',
      email: 'alice@campus.edu',
      password: 'Password123!',
    });

    expect(reg.status).toBe(201);
    expect(reg.body.user.email).toBe('alice@campus.edu');
    expect(reg.body.user.role).toBe('student');
    expect(reg.body.accessToken).toBeTruthy();
    expect(reg.headers['set-cookie']).toBeDefined();

    // Duplicate registration should fail with 409
    const dup = await request(app).post('/api/v1/auth/register').send({
      name: 'Alice Clone',
      email: 'alice@campus.edu',
      password: 'Password123!',
    });
    expect(dup.status).toBe(409);

    // /me with Bearer token
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${reg.body.accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('alice@campus.edu');

    // Login
    const agent = request.agent(app);
    const loginRes = await agent.post('/api/v1/auth/login').send({
      email: 'alice@campus.edu',
      password: 'Password123!',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.accessToken).toBeTruthy();

    // Refresh using httpOnly cookie
    const refreshRes = await agent.post('/api/v1/auth/refresh');
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.accessToken).toBeTruthy();

    // Logout revokes refresh session
    const logoutRes = await agent.post('/api/v1/auth/logout');
    expect(logoutRes.status).toBe(200);

    const afterLogout = await agent.post('/api/v1/auth/refresh');
    expect(afterLogout.status).toBe(401);
  });

  test('Enforces ALLOWED_EMAIL_DOMAIN when configured', async () => {
    env.ALLOWED_EMAIL_DOMAIN = 'campus.edu';

    const denied = await request(app).post('/api/v1/auth/register').send({
      name: 'Outsider',
      email: 'outsider@gmail.com',
      password: 'Password123!',
    });
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('EMAIL_DOMAIN_RESTRICTED');

    const allowed = await request(app).post('/api/v1/auth/register').send({
      name: 'Campus User',
      email: 'bob@campus.edu',
      password: 'Password123!',
    });
    expect(allowed.status).toBe(201);
  });
});
