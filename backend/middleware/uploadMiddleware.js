const multer = require('multer');
const path = require('path');
const fs = require('fs');
const cloudinary = require('cloudinary').v2;

// Ensure local uploads directories exist
const uploadDir = path.join(__dirname, '..', 'uploads');
const qrDir = path.join(uploadDir, 'qr');
const screenshotDir = path.join(uploadDir, 'screenshots');

[uploadDir, qrDir, screenshotDir].forEach((dir) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

// Multer disk storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, `${file.fieldname}-${uniqueSuffix}${ext}`);
  }
});

// File filter for images
const fileFilter = (req, file, cb) => {
  const allowed = /jpeg|jpg|png|webp|gif/;
  const ext = allowed.test(path.extname(file.originalname).toLowerCase());
  const mime = allowed.test((file.mimetype || '').toLowerCase());

  if (ext && mime) {
    cb(null, true);
  } else {
    const err = new Error('Only image files (jpeg, jpg, png, webp, gif) are permitted.');
    err.status = 400;
    cb(err);
  }
};

function createImageUpload({ subDir = '', prefix = '', maxSizeMb = 5 } = {}) {
  const targetDir = subDir ? path.join(uploadDir, subDir) : uploadDir;
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  const diskStorage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, targetDir),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const safeExt = /\.(jpeg|jpg|png|webp|gif)$/.test(ext) ? ext : '.png';
      const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
      const namePrefix = prefix || file.fieldname || 'img';
      cb(null, `${namePrefix}_${uniqueSuffix}${safeExt}`);
    }
  });

  return multer({
    storage: diskStorage,
    limits: { fileSize: maxSizeMb * 1024 * 1024 },
    fileFilter
  });
}

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB limit
  fileFilter
});

const CLOUDINARY_PLACEHOLDERS = new Set([
  'your_cloud_name',
  'your_cloudinary_cloud_name',
  'your_api_key',
  'your_cloudinary_api_key',
  'your_api_secret',
  'your_cloudinary_api_secret',
  'REPLACE_ME'
]);

function isCloudinaryConfigured() {
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();

  if (!cloudName || !apiKey || !apiSecret) return false;
  return !(
    CLOUDINARY_PLACEHOLDERS.has(cloudName) ||
    CLOUDINARY_PLACEHOLDERS.has(apiKey) ||
    CLOUDINARY_PLACEHOLDERS.has(apiSecret)
  );
}

// Configure Cloudinary if real environment variables are provided
if (isCloudinaryConfigured()) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME.trim(),
    api_key: process.env.CLOUDINARY_API_KEY.trim(),
    api_secret: process.env.CLOUDINARY_API_SECRET.trim()
  });
}

/**
 * Upload helper that handles both Cloudinary and static /uploads fallback without hardcoded localhost
 */
async function uploadImage(file, folder = 'snakky_food', localSubDir = '') {
  if (!file) return null;

  // If Cloudinary credentials are set, upload to Cloudinary
  if (isCloudinaryConfigured()) {
    try {
      const result = await cloudinary.uploader.upload(file.path, {
        folder,
        resource_type: 'image'
      });
      // Remove temporary local file after upload to Cloudinary
      fs.unlink(file.path, () => {});
      return {
        url: result.secure_url,
        publicId: result.public_id
      };
    } catch (err) {
      console.error('Cloudinary upload error, using local fallback:', err.message);
    }
  }

  const subPath = localSubDir ? `${localSubDir.replace(/^\/+|\/+$/g, '')}/` : '';
  const relativePath = `/uploads/${subPath}${file.filename}`;
  const backendUrl = (process.env.BACKEND_URL || '').trim().replace(/\/+$/, '');
  const hasRealBackendUrl = backendUrl && !backendUrl.includes('your-');

  return {
    url: hasRealBackendUrl && !localSubDir ? `${backendUrl}${relativePath}` : relativePath,
    publicId: null
  };
}

module.exports = {
  upload,
  uploadImage,
  createImageUpload,
  isCloudinaryConfigured
};
