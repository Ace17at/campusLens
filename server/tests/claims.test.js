process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-key-at-least-32-chars';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-key-at-least-32-chars';

const request = require('supertest');
const mongoose = require('mongoose');
const { createApp } = require('../src/app');
const { connectDb, disconnectDb } = require('../src/config/db');
const Item = require('../src/models/Item');
const Claim = require('../src/models/Claim');
const User = require('../src/models/User');
const { expireOldItems } = require('../src/jobs/scheduler');

const TEST_DB_URI = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/campuslens_test_claims';

describe('Claims, Ownership Verification, and Auto-Expiry (Phase 5)', () => {
  let app;
  let finderToken;
  let claimantToken;
  let itemId;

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
    await Claim.deleteMany({});
    await Item.deleteMany({});
    await User.deleteMany({});

    const finderRes = await request(app).post('/api/v1/auth/register').send({
      name: 'Finder One',
      email: 'finder1@campus.edu',
      password: 'Password123!',
    });
    finderToken = finderRes.body.accessToken;

    const claimantRes = await request(app).post('/api/v1/auth/register').send({
      name: 'Claimant One',
      email: 'claimant1@campus.edu',
      password: 'Password123!',
    });
    claimantToken = claimantRes.body.accessToken;

    jest.spyOn(global, 'fetch').mockImplementation(async (url, opts) => {
      const target = String(url);
      if (target.endsWith('/embed/text')) {
        return {
          ok: true,
          json: async () => ({ embedding: new Array(384).fill(0.01), dim: 384 }),
        };
      }
      if (target.endsWith('/similarity/text')) {
        const { text_b: ans } = JSON.parse(opts.body);
        const isMatch = ans.toLowerCase().includes('beach');
        return {
          ok: true,
          json: async () => ({ similarity: isMatch ? 0.84 : 0.19 }),
        };
      }
      return { ok: true, json: async () => ({}) };
    });

    const itemRes = await request(app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${finderToken}`)
      .send({
        type: 'found',
        title: 'Silver smartphone with cracked corner',
        description: 'Found on third floor desk in library',
        category: 'electronics',
        colors: ['silver'],
        zone: 'Main Library',
        hiddenDetail: 'Lock screen wallpaper is a photo of a beach',
      });

    expect(itemRes.status).toBe(201);
    itemId = itemRes.body.item._id;
    expect(itemRes.body.item.hiddenDetail).toBeUndefined();
    expect(itemRes.body.item.hiddenDetailEmbedding).toBeUndefined();
  });

  test('never exposes hiddenDetail in item GET or list endpoints', async () => {
    const getOne = await request(app).get(`/api/v1/items/${itemId}`);
    expect(getOne.status).toBe(200);
    expect(getOne.body.item.hiddenDetail).toBeUndefined();
    expect(getOne.body.item.hiddenDetailEmbedding).toBeUndefined();
    expect(getOne.body.item.hasHiddenDetail).toBe(true);

    const listRes = await request(app).get('/api/v1/items');
    expect(listRes.status).toBe(200);
    expect(JSON.stringify(listRes.body)).not.toContain('beach');
  });

  test('marks wrong answer as needs_review, enforces 3-attempt limit, and marks right answer likely_valid', async () => {
    // Attempt 1: wrong answer
    const wrong1 = await request(app)
      .post(`/api/v1/items/${itemId}/claims`)
      .set('Authorization', `Bearer ${claimantToken}`)
      .send({ answer: 'It has a picture of my cat' });

    expect(wrong1.status).toBe(201);
    expect(wrong1.body.claim.status).toBe('needs_review');
    expect(wrong1.body.attemptsRemaining).toBe(2);
    expect(JSON.stringify(wrong1.body)).not.toContain('wallpaper is a photo of a beach');

    // Attempt 2: right answer
    const right = await request(app)
      .post(`/api/v1/items/${itemId}/claims`)
      .set('Authorization', `Bearer ${claimantToken}`)
      .send({ answer: 'The lock screen shows a sunny beach' });

    expect(right.status).toBe(200);
    expect(right.body.claim.status).toBe('likely_valid');
    expect(right.body.claim.attempts).toBe(2);
    expect(right.body.attemptsRemaining).toBe(1);

    // Attempt 3: succeeds
    const third = await request(app)
      .post(`/api/v1/items/${itemId}/claims`)
      .set('Authorization', `Bearer ${claimantToken}`)
      .send({ answer: 'Beach sunset photo on lock screen' });
    expect(third.status).toBe(200);
    expect(third.body.attemptsRemaining).toBe(0);

    // Attempt 4: blocked by 3-attempt limit
    const fourth = await request(app)
      .post(`/api/v1/items/${itemId}/claims`)
      .set('Authorization', `Bearer ${claimantToken}`)
      .send({ answer: 'Beach again' });
    expect(fourth.status).toBe(429);
    expect(fourth.body.error.code).toBe('MAX_CLAIM_ATTEMPTS');

    // Finder approves claim -> item moves to claimed/returned
    const approve = await request(app)
      .patch(`/api/v1/claims/${third.body.claim._id}`)
      .set('Authorization', `Bearer ${finderToken}`)
      .send({ status: 'approved', markReturned: true, reviewNote: 'Handed over at security desk' });

    expect(approve.status).toBe(200);
    expect(approve.body.claim.status).toBe('approved');
    expect(approve.body.claim.item.status).toBe('returned');
  });

  test('auto-expiry cron marks past-due open items as expired', async () => {
    await Item.updateOne({ _id: itemId }, { $set: { expiresAt: new Date(Date.now() - 60000) } });
    const count = await expireOldItems();
    expect(count).toBe(1);
    const updated = await Item.findById(itemId);
    expect(updated.status).toBe('expired');
  });
});
