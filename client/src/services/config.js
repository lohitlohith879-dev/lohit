const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5099/api';

export const BACKEND_URL = API_URL.replace(/\/api\/?$/, '');
