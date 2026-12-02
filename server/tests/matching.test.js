process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-key-at-least-32-chars';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-key-at-least-32-chars';

const request = require('supertest');
const mongoose = require('mongoose');
const { createApp } = require('../src/app');
const { connectDb, disconnectDb } = require('../src/config/db');
const Item = require('../src/models/Item');
const Match = require('../src/models/Match');
const User = require('../src/models/User');
const { computeHybridScore } = require('../src/services/matching.service');

const TEST_DB_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/campuslens_test_matching';

function unitVec(dim, activeIndex) {
  const vec = new Array(dim).fill(0);
  vec[activeIndex] = 1;
  return vec;
}

describe('Hybrid Matching & Natural-Language Search (Phase 4)', () => {
  let app;
  let tokenA;
  let tokenB;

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
    await Match.deleteMany({});
    await Item.deleteMany({});
    await User.deleteMany({});

    const resA = await request(app).post('/api/v1/auth/register').send({
      name: 'Loser User',
      email: 'loser@campus.edu',
      password: 'Password123!',
    });
    tokenA = resA.body.accessToken;

    const resB = await request(app).post('/api/v1/auth/register').send({
      name: 'Finder User',
      email: 'finder@campus.edu',
      password: 'Password123!',
    });
    tokenB = resB.body.accessToken;
  });

  test('reproduces the PRD Section 4.2 dry-run table within rounding', () => {
    const caseA = computeHybridScore({
      imageSim: 0.82,
      textSim: 0.74,
      categoryMatch: 1,
      zoneMatch: 1,
      hasBothImages: true,
    });
    expect(caseA.scores.total).toBeCloseTo(0.823, 2);
    expect(caseA.tier).toBe('strong');

    const caseB = computeHybridScore({
      imageSim: 0.41,
      textSim: 0.52,
      categoryMatch: 0,
      zoneMatch: 0,
      hasBothImages: true,
    });
    expect(caseB.scores.total).toBeCloseTo(0.3815, 2);
    expect(caseB.tier).toBeNull();

    const caseC = computeHybridScore({
      imageSim: 0.67,
      textSim: 0.61,
      categoryMatch: 0,
      zoneMatch: 0,
      hasBothImages: true,
    });
    expect(caseC.scores.total).toBeCloseTo(0.5515, 2);
    expect(caseC.tier).toBe('possible');
  });

  test('rescales remaining weights to sum to 1 when image is missing', () => {
    const res = computeHybridScore({
      imageSim: 0,
      textSim: 0.9,
      categoryMatch: 1,
      zoneMatch: 1,
      hasBothImages: false,
    });
    // 0.30/0.45 * 0.9 + 0.10/0.45 * 1 + 0.05/0.45 * 1 = 0.60 + 0.2222 + 0.1111 = 0.9333
    expect(res.scores.total).toBeCloseTo(0.9333, 3);
    expect(res.tier).toBe('strong');
  });

  test('persists matches, ranks candidates, dismisses match, and serves natural-language search', async () => {
    // Seed two found items via API (mocking ML embeddings cleanly)
    jest.spyOn(global, 'fetch').mockImplementation(async (url, opts) => {
      const target = String(url);
      if (target.endsWith('/embed/text')) {
        const body = JSON.parse(opts.body);
        if (body.mode === 'both') {
          return {
            ok: true,
            json: async () => ({
              text_embedding: unitVec(384, 0),
              clip_embedding: unitVec(512, 0),
            }),
          };
        }
        const idx = body.text.toLowerCase().includes('wallet') ? 0 : 5;
        return {
          ok: true,
          json: async () => ({ embedding: unitVec(384, idx), dim: 384 }),
        };
      }
      return { ok: true, json: async () => ({}) };
    });

    const foundWalletRes = await request(app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        type: 'found',
        title: 'Black leather wallet',
        description: 'Found near library reading room',
        category: 'wallet',
        colors: ['black'],
        zone: 'Main Library',
      });
    expect(foundWalletRes.status).toBe(201);

    await request(app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        type: 'found',
        title: 'Red metal thermos',
        description: 'Left on canteen bench',
        category: 'bottle',
        colors: ['red'],
        zone: 'Student Canteen',
      });

    // Report lost wallet -> should match foundWalletRes
    const lostRes = await request(app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        type: 'lost',
        title: 'Black wallet lost',
        description: 'Dropped black leather wallet in library',
        category: 'wallet',
        colors: ['black'],
        zone: 'Main Library',
      });
    expect(lostRes.status).toBe(201);
    expect(lostRes.body.matchCount).toBe(1);

    const matchesRes = await request(app).get(`/api/v1/items/${lostRes.body.item._id}/matches`);
    expect(matchesRes.status).toBe(200);
    expect(matchesRes.body.matches).toHaveLength(1);
    expect(matchesRes.body.matches[0].tier).toBe('strong');
    expect(matchesRes.body.matches[0].foundItem._id).toBe(foundWalletRes.body.item._id);

    // Search returns wallet ranked first
    const searchRes = await request(app).get('/api/v1/search?q=black+wallet+near+library');
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.mode).toBe('semantic_hybrid');
    expect(searchRes.body.items[0].item.title).toContain('wallet');

    // Dismiss match
    const matchId = matchesRes.body.matches[0]._id;
    const dismissRes = await request(app)
      .post(`/api/v1/matches/${matchId}/dismiss`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(dismissRes.status).toBe(200);

    const afterDismiss = await request(app).get(`/api/v1/items/${lostRes.body.item._id}/matches`);
    expect(afterDismiss.body.matches).toHaveLength(0);
  });

  test('falls back to lexical matching when ML service is offline and embeddings are empty', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('ML offline'));

    const foundRes = await request(app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        type: 'found',
        title: 'Black leather wallet with gold clasp',
        description: 'Found near main library quiet study desk',
        category: 'wallet',
        colors: ['black', 'gold'],
        zone: 'Main Library',
      });
    expect(foundRes.status).toBe(201);
    expect(foundRes.body.item.embeddingStatus).toBe('failed');

    const lostRes = await request(app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        type: 'lost',
        title: 'Black leather wallet with gold clasp',
        description: 'Lost near main library quiet study desk',
        category: 'wallet',
        colors: ['black', 'gold'],
        zone: 'Main Library',
      });
    expect(lostRes.status).toBe(201);

    const matchesRes = await request(app).get(`/api/v1/items/${lostRes.body.item._id}/matches`);
    expect(matchesRes.status).toBe(200);
    expect(matchesRes.body.matches).toHaveLength(1);
    expect(matchesRes.body.matches[0].tier).toBe('strong');
  });
});
