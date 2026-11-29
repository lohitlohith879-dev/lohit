import { io } from 'socket.io-client';

// VITE_SOCKET_URL should point to the backend without /api (e.g. https://snakky-backend.onrender.com)
// Falls back to stripping /api from VITE_API_URL, or localhost for development.
const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL ||
  (import.meta.env.VITE_API_URL ? import.meta.env.VITE_API_URL.replace('/api', '') : '');
if (!SOCKET_URL) {
  throw new Error('VITE_SOCKET_URL or VITE_API_URL environment variable is required for Socket.IO connection');
}

export const socket = io(SOCKET_URL, {
  autoConnect: true,
  reconnection: true,
  reconnectionAttempts: 10,
  reconnectionDelay: 1000,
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
