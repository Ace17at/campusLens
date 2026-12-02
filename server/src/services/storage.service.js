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

function isValidImageBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return true;
  }
  // GIF: GIF87a or GIF89a
  const header6 = buffer.subarray(0, 6).toString('ascii');
  if (header6 === 'GIF87a' || header6 === 'GIF89a') return true;
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return true;
  }
  return false;
}

async function uploadBuffer(buffer, mimetype = 'image/png') {
  if (!isValidImageBuffer(buffer)) {
    throw new AppError(
      'File content does not match a valid image signature',
      400,
      'INVALID_IMAGE_SIGNATURE',
    );
  }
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
  isValidImageBuffer,
  uploadBuffer,
  deleteImage,
  readImageBytes,
  MAX_FILE_SIZE_BYTES,
};
