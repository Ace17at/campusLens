const zlib = require('zlib');
const bcrypt = require('bcrypt');
const { connectDb, disconnectDb } = require('../config/db');
const { env } = require('../config/env');
const User = require('../models/User');
const Item = require('../models/Item');
const Match = require('../models/Match');
const Claim = require('../models/Claim');
const Notification = require('../models/Notification');
const storage = require('../services/storage.service');
const mlClient = require('../services/mlClient.service');
const { findAndPersistMatchesForItem } = require('../services/matching.service');
const { logger } = require('../utils/logger');

// Minimal pure-Node PNG encoder so seed works in any container without native image libs
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function generateSyntheticPng(primaryRgb, accentRgb, shape = 'wallet', bgRgb = [236, 238, 242]) {
  const w = 256;
  const h = 256;
  const raw = Buffer.alloc((w * 3 + 1) * h);

  for (let y = 0; y < h; y += 1) {
    const rowStart = y * (w * 3 + 1);
    raw[rowStart] = 0; // filter type 0
    for (let x = 0; x < w; x += 1) {
      const idx = rowStart + 1 + x * 3;
      let [r, g, b] = bgRgb;

      if (shape === 'bottle') {
        const inCap = x >= 110 && x <= 146 && y >= 32 && y <= 54;
        const inBody = x >= 92 && x <= 164 && y >= 54 && y <= 218;
        const inBand = inBody && y >= 118 && y <= 148;
        const outline =
          (inBody && (x <= 95 || x >= 161 || y >= 215)) ||
          (inCap && (x <= 113 || x >= 143 || y <= 35));
        if (outline) [r, g, b] = [20, 20, 24];
        else if (inCap || inBand) [r, g, b] = accentRgb;
        else if (inBody) [r, g, b] = primaryRgb;
      } else if (shape === 'book') {
        const inBook = x >= 62 && x <= 194 && y >= 34 && y <= 222;
        const inSpine = inBook && x <= 84;
        const inTitleBox = x >= 100 && x <= 178 && y >= 68 && y <= 112;
        const inStripe = inBook && y >= 175 && y <= 190;
        const outline = inBook && (x <= 65 || x >= 191 || y <= 37 || y >= 219);
        if (outline) [r, g, b] = [20, 20, 24];
        else if (inSpine) [r, g, b] = [Math.max(0, primaryRgb[0] - 40), Math.max(0, primaryRgb[1] - 20), Math.max(0, primaryRgb[2] - 20)];
        else if (inTitleBox || inStripe) [r, g, b] = accentRgb;
        else if (inBook) [r, g, b] = primaryRgb;
      } else if (shape === 'circle') {
        const dist2 = (x - 128) ** 2 + (y - 128) ** 2;
        const inCase = dist2 <= 68 ** 2;
        const outline = inCase && dist2 >= 63 ** 2;
        const inSeam = inCase && Math.abs(y - 115) <= 2;
        const inLed = (x - 128) ** 2 + (y - 142) ** 2 <= 9 ** 2;
        if (outline || inSeam) [r, g, b] = [28, 28, 32];
        else if (inLed) [r, g, b] = accentRgb;
        else if (inCase) [r, g, b] = primaryRgb;
      } else {
        // wallet
        const inWallet = x >= 44 && x <= 212 && y >= 82 && y <= 178;
        const inFold = inWallet && Math.abs(x - 128) <= 2;
        const inClasp = x >= 156 && x <= 202 && y >= 116 && y <= 142;
        const inStitch = inWallet && (y === 90 || y === 170);
        const outline = inWallet && (x <= 47 || x >= 209 || y <= 85 || y >= 175);
        if (outline || inFold) [r, g, b] = [12, 12, 14];
        else if (inClasp) [r, g, b] = accentRgb;
        else if (inStitch) [r, g, b] = [210, 210, 210];
        else if (inWallet) [r, g, b] = primaryRgb;
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

async function seed(force = process.argv.includes('--force')) {
  await connectDb(env.MONGODB_URI);

  const existingUsers = await User.countDocuments();
  if (existingUsers > 0 && !force) {
    logger.info('Database already seeded; skipping (pass --force to re-seed)');
    await disconnectDb();
    return;
  }

  if (force) {
    await Promise.all([
      Notification.deleteMany({}),
      Claim.deleteMany({}),
      Match.deleteMany({}),
      Item.deleteMany({}),
      User.deleteMany({}),
    ]);
  }

  const [adminHash, studentHash] = await Promise.all([
    bcrypt.hash('AdminPass123!', 10),
    bcrypt.hash('StudentPass123!', 10),
  ]);

  const [admin, alice, bob] = await User.create([
    {
      name: 'Campus Admin',
      email: 'admin@campuslens.edu',
      passwordHash: adminHash,
      role: 'admin',
    },
    {
      name: 'Alice Rivera',
      email: 'alice@campuslens.edu',
      passwordHash: studentHash,
      role: 'student',
    },
    {
      name: 'Bob Chen',
      email: 'bob@campuslens.edu',
      passwordHash: studentHash,
      role: 'student',
    },
  ]);

  const demoSpecs = [
    // Matching Pair 1: Black wallet near Main Library
    {
      reporter: alice._id,
      type: 'lost',
      title: 'Black leather bifold wallet',
      description: 'Lost my black leather wallet with a gold clasp near the Main Library quiet zone.',
      category: 'wallet',
      colors: ['black', 'gold'],
      zone: 'Main Library',
      rgb: [24, 24, 28],
      accent: [212, 175, 55],
      shape: 'wallet',
      bg: [224, 214, 198],
    },
    {
      reporter: bob._id,
      type: 'found',
      title: 'Black wallet with gold clasp',
      description: 'Found a black leather wallet left on a Main Library study table.',
      category: 'wallet',
      colors: ['black', 'gold'],
      zone: 'Main Library',
      hiddenDetail: 'Contains a blue metro transit card and a yellow guitar pick',
      rgb: [28, 28, 32],
      accent: [205, 168, 52],
      shape: 'wallet',
      bg: [218, 210, 195],
    },
    // Matching Pair 2: Blue insulated water bottle
    {
      reporter: alice._id,
      type: 'lost',
      title: 'Blue insulated steel water bottle',
      description: 'Cobalt blue flask with a silver middle band forgotten at Engineering Block.',
      category: 'bottle',
      colors: ['blue', 'silver'],
      zone: 'Engineering Block',
      rgb: [36, 98, 202],
      accent: [200, 206, 214],
      shape: 'bottle',
      bg: [232, 240, 248],
    },
    {
      reporter: bob._id,
      type: 'found',
      title: 'Blue metal thermos flask',
      description: 'Found a blue stainless water bottle outside Engineering Block room 204.',
      category: 'bottle',
      colors: ['blue', 'silver'],
      zone: 'Engineering Block',
      hiddenDetail: 'Has a green space rocket sticker on the bottom cap',
      rgb: [40, 102, 208],
      accent: [195, 200, 210],
      shape: 'bottle',
      bg: [226, 236, 244],
    },
    // Additional catalog items
    {
      reporter: bob._id,
      type: 'found',
      title: 'Wireless earbuds charging case',
      description: 'Compact white earbuds case with green LED indicator near Student Canteen.',
      category: 'electronics',
      colors: ['white', 'green'],
      zone: 'Student Canteen',
      hiddenDetail: 'Initials M.K. scratched lightly inside the lid',
      rgb: [245, 245, 245],
      accent: [52, 195, 92],
      shape: 'circle',
      bg: [210, 224, 214],
    },
    {
      reporter: alice._id,
      type: 'lost',
      title: 'Red hardcover linear algebra textbook',
      description: 'Left a red hardcover textbook on a bench in Science Hall.',
      category: 'book',
      colors: ['red', 'white'],
      zone: 'Science Hall',
      rgb: [192, 42, 42],
      accent: [240, 240, 240],
      shape: 'book',
      bg: [242, 232, 226],
    },
  ];

  const createdItems = [];
  for (const spec of demoSpecs) {
    const pngBuf = generateSyntheticPng(spec.rgb, spec.accent, spec.shape, spec.bg);
    const uploaded = await storage.uploadBuffer(pngBuf, 'image/png');

    let imageEmbedding = [];
    let textEmbedding = [];
    let hiddenDetailEmbedding = [];
    let embeddingStatus = 'ready';

    try {
      const [imgEmb, txtRes] = await Promise.all([
        mlClient.embedImage(pngBuf, 'seed.png', 'image/png'),
        mlClient.embedText(`${spec.title}. ${spec.description}`, 'text'),
      ]);
      imageEmbedding = imgEmb;
      textEmbedding = txtRes.embedding;
      if (spec.hiddenDetail) {
        const hdRes = await mlClient.embedText(spec.hiddenDetail, 'text');
        hiddenDetailEmbedding = hdRes.embedding;
      }
    } catch {
      embeddingStatus = 'failed';
    }

    const item = await Item.create({
      type: spec.type,
      title: spec.title,
      description: spec.description,
      category: spec.category,
      colors: spec.colors,
      zone: spec.zone,
      eventDate: new Date(),
      images: [uploaded],
      imageEmbedding,
      textEmbedding,
      embeddingStatus,
      hiddenDetail: spec.hiddenDetail || null,
      hiddenDetailEmbedding,
      hasHiddenDetail: Boolean(spec.hiddenDetail),
      reporter: spec.reporter,
      expiresAt: new Date(Date.now() + env.ITEM_EXPIRY_DAYS * 86400_000),
    });
    createdItems.push(item);
  }

  for (const item of createdItems) {
    await findAndPersistMatchesForItem(item).catch(() => {});
  }

  logger.info(
    {
      users: 3,
      items: createdItems.length,
      adminEmail: admin.email,
    },
    'CampusLens database seeded successfully',
  );
  await disconnectDb();
}

seed().catch((err) => {
  logger.error({ err }, 'Seed failed');
  process.exit(1);
});
