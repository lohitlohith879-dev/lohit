const API_URL = import.meta.env.VITE_API_URL || '';
if (!API_URL) {
  throw new Error('VITE_API_URL environment variable is required in production');
}

// Backend base URL (used for image URLs, etc.)
const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || API_URL.replace('/api', '');
if (!BACKEND_URL) {
  throw new Error('Backend URL could not be determined. Set VITE_BACKEND_URL or VITE_API_URL.');
}

export { API_URL, BACKEND_URL };

export const BACKEND_URL = API_URL.replace(/\/api\/?$/, '');
