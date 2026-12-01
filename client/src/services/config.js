export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/+$/, '');

export const BACKEND_URL = (
  import.meta.env.VITE_BACKEND_URL || API_URL.replace(/\/api\/?$/, '')
).replace(/\/+$/, '');

export function resolveAssetUrl(assetPath) {
  if (!assetPath) return '';
  if (/^(https?:|data:|blob:)/i.test(assetPath)) {
    return assetPath;
  }
  const normalizedPath = assetPath.startsWith('/') ? assetPath : `/${assetPath}`;
  return `${BACKEND_URL}${normalizedPath}`;
}
