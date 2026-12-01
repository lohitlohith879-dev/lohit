const rawApiUrl = (import.meta.env.VITE_API_URL || '').trim();

if (import.meta.env.PROD && !rawApiUrl) {
  console.error('VITE_API_URL is not set in production environment.');
}

export const API_URL = (rawApiUrl || (import.meta.env.DEV ? 'http://localhost:5000/api' : '')).replace(/\/+$/, '');

export const BACKEND_URL = (
  (import.meta.env.VITE_BACKEND_URL || '').trim() || API_URL.replace(/\/api\/?$/, '')
).replace(/\/+$/, '');

export function resolveAssetUrl(assetPath) {
  if (!assetPath) return '';
  if (/^(https?:|data:|blob:)/i.test(assetPath)) {
    return assetPath;
  }
  const normalizedPath = assetPath.startsWith('/') ? assetPath : `/${assetPath}`;
  return `${BACKEND_URL}${normalizedPath}`;
}
