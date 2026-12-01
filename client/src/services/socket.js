import { io } from 'socket.io-client';
import { BACKEND_URL } from './config';

// VITE_SOCKET_URL should point to the backend root URL without /api (e.g. https://snakky-backend1.onrender.com)
const PROD_FALLBACK_SOCKET_URL = 'https://snakky-backend1.onrender.com';
const SOCKET_URL = (
  (import.meta.env.VITE_SOCKET_URL || BACKEND_URL || '').trim() ||
  (import.meta.env.DEV ? 'http://localhost:5000' : PROD_FALLBACK_SOCKET_URL)
).replace(/\/+$/, '');

export const socket = io(SOCKET_URL, {
  autoConnect: true,
  withCredentials: true,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  timeout: 20000,
  transports: ['websocket', 'polling']
});

socket.on('connect', () => {
  console.log('Connected to SNAKKY real-time socket:', socket.id);
});

socket.on('disconnect', () => {
  console.log('Disconnected from SNAKKY socket');
});

socket.on('connect_error', (err) => {
  console.warn('Socket connection error:', err.message);
});
