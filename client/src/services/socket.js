import { io } from 'socket.io-client';
import { BACKEND_URL } from './config';

// VITE_SOCKET_URL should point to the backend root URL without /api (e.g. https://snakky-backend1.onrender.com)
const PROD_FALLBACK_SOCKET_URL = 'https://snakky-backend1.onrender.com';

function normalizeSocketUrl(rawUrl) {
  let url = (rawUrl || '').trim();
  if (!url) {
    url = import.meta.env.DEV ? 'http://localhost:5000' : PROD_FALLBACK_SOCKET_URL;
  }
  return url
    .replace(/^wss:\/\//i, 'https://')
    .replace(/^ws:\/\//i, 'http://')
    .replace(/\/api\/?$/i, '')
    .replace(/\/+$/, '');
}

const SOCKET_URL = normalizeSocketUrl(import.meta.env.VITE_SOCKET_URL || BACKEND_URL);

export const socket = io(SOCKET_URL, {
  path: '/socket.io/',
  autoConnect: true,
  withCredentials: true,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  timeout: 20000,
  transports: ['polling', 'websocket'],
  upgrade: true
});

socket.on('connect', () => {
  const transport = socket.io?.engine?.transport?.name || 'unknown';
  console.log(`Connected to SNAKKY real-time socket: ${socket.id} [transport=${transport}]`);
});

socket.on('disconnect', (reason) => {
  console.log('Disconnected from SNAKKY socket:', reason);
});

socket.on('connect_error', (err) => {
  console.warn('Socket connection error:', {
    message: err.message,
    description: err.description,
    context: err.context,
    url: SOCKET_URL
  });
});
