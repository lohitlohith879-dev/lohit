import { io } from 'socket.io-client';
import { BACKEND_URL } from './config';

// VITE_SOCKET_URL should point to the backend root URL without /api (e.g. https://your-backend.up.railway.app)
const SOCKET_URL = (import.meta.env.VITE_SOCKET_URL || BACKEND_URL || 'http://localhost:5000').replace(/\/+$/, '');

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
