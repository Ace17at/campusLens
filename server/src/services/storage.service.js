const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { v2: cloudinary } = require('cloudinary');
const { env } = require('../config/env');
const AppError = require('../utils/AppError');

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');

if (env.hasCloudinary) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
  });
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 4,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return cb(
        new AppError(
          `Unsupported image type: ${file.mimetype}. Allowed: JPEG, PNG, WebP, GIF.`,
          400,
          'INVALID_FILE_TYPE',
        ),
      );
    }
    return cb(null, true);
  },
});

const EXT_MAP = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

async function uploadBuffer(buffer, mimetype = 'image/png') {
  if (env.hasCloudinary) {
    return new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: 'campuslens/items',
          resource_type: 'image',
        },
        (error, result) => {
          if (error) return reject(error);
          return resolve({
            url: result.secure_url,
            publicId: result.public_id,
          });
        },
      );
      stream.end(buffer);
    });
  }

  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  const ext = EXT_MAP[mimetype] || 'png';
  const filename = `${crypto.randomUUID()}.${ext}`;
  const fullPath = path.join(UPLOAD_DIR, filename);
  await fs.writeFile(fullPath, buffer);
  return {
    url: `/uploads/${filename}`,
    publicId: `local:${filename}`,
  };
}

async function deleteImage(publicId) {
  if (!publicId) return;
  if (publicId.startsWith('local:')) {
    const filename = publicId.slice('local:'.length);
    const fullPath = path.join(UPLOAD_DIR, filename);
    await fs.unlink(fullPath).catch(() => {});
    return;
  }
  if (env.hasCloudinary) {
    await cloudinary.uploader.destroy(publicId).catch(() => {});
  }
}

async function readImageBytes(imageRecord) {
  if (!imageRecord || !imageRecord.url) return null;
  if (imageRecord.publicId && imageRecord.publicId.startsWith('local:')) {
    const filename = imageRecord.publicId.slice('local:'.length);
    const fullPath = path.join(UPLOAD_DIR, filename);
    return fs.readFile(fullPath).catch(() => null);
  }
  if (imageRecord.url.startsWith('http://') || imageRecord.url.startsWith('https://')) {
    const res = await fetch(imageRecord.url);
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  }
  return null;
}

module.exports = {
  uploadImagesMiddleware: upload.array('images', 4),
  uploadSingleMiddleware: upload.fields([
    { name: 'image', maxCount: 1 },
    { name: 'file', maxCount: 1 },
  ]),
  uploadBuffer,
  deleteImage,
  readImageBytes,
  MAX_FILE_SIZE_BYTES,
};
