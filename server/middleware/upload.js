/**
 * upload.js — Multer + Cloudinary upload middleware for server/ (SQLite backend)
 * Falls back to memory/local storage when Cloudinary env vars are not set.
 */

const multer = require('multer');
const path = require('path');
const fs = require('fs');
const cloudinary = require('cloudinary').v2;

// Configure Cloudinary when credentials are provided
const cloudinaryConfigured =
  process.env.CLOUDINARY_CLOUD_NAME &&
  process.env.CLOUDINARY_API_KEY &&
  process.env.CLOUDINARY_API_SECRET &&
  !String(process.env.CLOUDINARY_CLOUD_NAME).includes('REPLACE');

if (cloudinaryConfigured) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
  });
  console.log('✅ Cloudinary configured');
} else {
  console.warn('⚠️  Cloudinary not configured — using local disk fallback');
}

// Local uploads dir for fallback
const uploadDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const qrDir = path.join(uploadDir, 'qr');
const screenshotDir = path.join(uploadDir, 'screenshots');
[qrDir, screenshotDir].forEach(d => { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); });

// Multer uses memory storage so we can stream to Cloudinary without leaving temp files
const memoryStorage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  const allowed = /jpeg|jpg|png|webp|gif/;
  if (allowed.test(path.extname(file.originalname).toLowerCase()) && allowed.test(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error('Only image files (jpeg, jpg, png, webp) are permitted.'));
  }
};

// Generic image upload middleware (5 MB)
const upload = multer({ storage: memoryStorage, limits: { fileSize: 5 * 1024 * 1024 }, fileFilter });

// Screenshot upload (10 MB)
const uploadScreenshot = multer({ storage: memoryStorage, limits: { fileSize: 10 * 1024 * 1024 }, fileFilter });

/**
 * Upload a file buffer to Cloudinary or fall back to local disk.
 * @param {Object} file - multer file object (buffer mode)
 * @param {string} folder - Cloudinary folder name
 * @returns {Promise<{url: string, publicId: string|null}>}
 */
async function uploadImage(file, folder = 'snakky') {
  if (!file) return null;

  if (cloudinaryConfigured) {
    try {
      const result = await new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          { folder, resource_type: 'image' },
          (err, res) => (err ? reject(err) : resolve(res))
        );
        stream.end(file.buffer);
      });
      return { url: result.secure_url, publicId: result.public_id };
    } catch (err) {
      console.error('Cloudinary upload failed, falling back to local:', err.message);
    }
  }

  // Local disk fallback
  const ext = path.extname(file.originalname) || '.jpg';
  const filename = `${file.fieldname || 'img'}-${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`;
  const dest = path.join(uploadDir, filename);
  fs.writeFileSync(dest, file.buffer);
  const baseUrl = process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 5000}`;
  return { url: `${baseUrl}/uploads/${filename}`, publicId: null };
}

module.exports = { upload, uploadScreenshot, uploadImage, cloudinaryConfigured };
