process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-key-at-least-32-chars';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-key-at-least-32-chars';

const request = require('supertest');
const mongoose = require('mongoose');
const { createApp } = require('../src/app');
const { connectDb, disconnectDb } = require('../src/config/db');
const Item = require('../src/models/Item');
const User = require('../src/models/User');
const { retryPendingEmbeddings } = require('../src/jobs/scheduler');

const TEST_DB_URI = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/campuslens_test_items';

// Minimal valid 1x1 PNG buffer
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

function makeVector(dim, val = 0.1) {
  return Array.from({ length: dim }, (_, i) => (i === 0 ? 1 : val));
}

describe('Items, Image Quality Gate, and ML Client (Phase 3)', () => {
  let app;
  let token;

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
    await Item.deleteMany({});
    await User.deleteMany({});

    const reg = await request(app).post('/api/v1/auth/register').send({
      name: 'Item Tester',
      email: 'tester@campus.edu',
      password: 'Password123!',
    });
    token = reg.body.accessToken;
  });

  test('analyze-image proxies ML service result when healthy', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        quality: { passed: true, blur_score: 120.5, blur_threshold: 45, width: 256, height: 256, reason: null },
        category: { label: 'wallet', confidence: 0.91, scores: { wallet: 0.91 } },
        colors: ['black', 'brown'],
        embedding: makeVector(512),
      }),
    });

    const res = await request(app)
      .post('/api/v1/items/analyze-image')
      .set('Authorization', `Bearer ${token}`)
      .attach('image', TINY_PNG, { filename: 'wallet.png', contentType: 'image/png' });

    expect(res.status).toBe(200);
    expect(res.body.category.label).toBe('wallet');
    expect(res.body.colors).toEqual(['black', 'brown']);
    expect(res.body.quality.passed).toBe(true);
  });

  test('rejects blurry image during item creation', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        quality: {
          passed: false,
          blur_score: 12.4,
          blur_threshold: 45,
          width: 256,
          height: 256,
          reason: 'Image is too blurry',
        },
        category: { label: 'other', confidence: 0.5, scores: {} },
        colors: ['gray'],
        embedding: makeVector(512),
      }),
    });

    const res = await request(app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${token}`)
      .field('type', 'found')
      .field('title', 'Blurry wallet photo')
      .field('description', 'Found near the main library entrance')
      .field('zone', 'Main Library')
      .attach('images', TINY_PNG, { filename: 'blur.png', contentType: 'image/png' });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('IMAGE_QUALITY_FAILED');
  });

  test('creates item with local image upload and auto-tags from mocked ML boundary', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async (url) => {
      if (String(url).endsWith('/analyze/image')) {
        return {
          ok: true,
          json: async () => ({
            quality: { passed: true, blur_score: 150, blur_threshold: 45, width: 300, height: 300, reason: null },
            category: { label: 'bottle', confidence: 0.89, scores: { bottle: 0.89 } },
            colors: ['blue', 'silver'],
            embedding: makeVector(512, 0.02),
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({ embedding: makeVector(384, 0.03), dim: 384 }),
      };
    });

    const res = await request(app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${token}`)
      .field('type', 'found')
      .field('title', 'Blue steel water bottle')
      .field('description', 'Insulated flask left on second floor table')
      .field('category', 'other')
      .field('zone', 'Main Library')
      .field('hiddenDetail', 'Has a small rocket sticker on the bottom')
      .attach('images', TINY_PNG, { filename: 'bottle.png', contentType: 'image/png' });

    expect(res.status).toBe(201);
    expect(res.body.item.category).toBe('bottle');
    expect(res.body.item.colors).toEqual(['blue', 'silver']);
    expect(res.body.item.images).toHaveLength(1);
    expect(res.body.item.hasHiddenDetail).toBe(true);
    expect(res.body.item.hiddenDetail).toBeUndefined();
    expect(fetchSpy).toHaveBeenCalled();

    // Clean up uploaded file via DELETE
    const delRes = await request(app)
      .delete(`/api/v1/items/${res.body.item._id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(delRes.status).toBe(200);
  });

  test('degrades gracefully when ML service is down and retry job populates embeddings later', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('ECONNREFUSED'));

    const res = await request(app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'lost',
        title: 'Black leather wallet',
        description: 'Lost near engineering building lobby',
        category: 'wallet',
        colors: ['black'],
        zone: 'Engineering Block',
      });

    expect(res.status).toBe(201);
    expect(res.body.item.embeddingStatus).toBe('failed');

    // Now ML recovers
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ embedding: makeVector(384, 0.05), dim: 384 }),
    });

    const updated = await retryPendingEmbeddings();
    expect(updated).toBe(1);

    const refreshed = await Item.findById(res.body.item._id);
    expect(refreshed.embeddingStatus).toBe('ready');
    expect(refreshed.textEmbedding).toHaveLength(384);
  });

  test('rejects spoofed image signatures and omits reporter email on public item routes', async () => {
    const fakePng = Buffer.from('<script>alert(1)</script>not-a-real-png');
    const badRes = await request(app)
      .post('/api/v1/items/analyze-image')
      .set('Authorization', `Bearer ${token}`)
      .attach('image', fakePng, { filename: 'xss.png', contentType: 'image/png' });
    expect(badRes.status).toBe(400);
    expect(badRes.body.error.code).toBe('INVALID_IMAGE_SIGNATURE');

    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ embedding: makeVector(384, 0.05), dim: 384 }),
    });
    const created = await request(app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'lost',
        title: 'Silver campus keys',
        description: 'Dropped near science hall stairs',
        category: 'keys',
        zone: 'Science Hall',
      });
    expect(created.status).toBe(201);

    const listRes = await request(app).get('/api/v1/items');
    expect(listRes.status).toBe(200);
    expect(listRes.body.items[0].reporter.name).toBe('Item Tester');
    expect(listRes.body.items[0].reporter.email).toBeUndefined();

    const detailRes = await request(app).get(`/api/v1/items/${created.body.item._id}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.item.reporter.email).toBeUndefined();
  });
});
