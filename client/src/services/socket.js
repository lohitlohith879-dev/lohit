import { io } from 'socket.io-client';

<<<<<<< HEAD
// VITE_SOCKET_URL should point to the backend without /api (e.g. https://snakky-backend.onrender.com)
// Falls back to stripping /api from VITE_API_URL, or localhost for development.
const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL ||
  (import.meta.env.VITE_API_URL
    ? import.meta.env.VITE_API_URL.replace('/api', '')
    : 'http://localhost:5000');
=======
const SOCKET_URL = 'http://localhost:5000';
>>>>>>> 1d1d60a1cf7a134fda7e699e97349a93772c6e5c

export const socket = io(SOCKET_URL, {
  autoConnect: true,
  reconnection: true,
  reconnectionAttempts: 10,
<<<<<<< HEAD
  reconnectionDelay: 1000,
  transports: ['websocket', 'polling']
=======
  reconnectionDelay: 1000
>>>>>>> 1d1d60a1cf7a134fda7e699e97349a93772c6e5c
});

socket.on('connect', () => {
  console.log('Connected to SNAKKY real-time socket:', socket.id);
});

socket.on('disconnect', () => {
  console.log('Disconnected from SNAKKY socket');
});
<<<<<<< HEAD

socket.on('connect_error', (err) => {
  console.warn('Socket connection error:', err.message);
});
=======
>>>>>>> 1d1d60a1cf7a134fda7e699e97349a93772c6e5c
