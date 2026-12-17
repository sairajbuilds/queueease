import { io } from 'socket.io-client';

const URL = import.meta.env.VITE_SOCKET_URL || undefined; // undefined = same origin
const transports = (import.meta.env.VITE_SOCKET_TRANSPORTS || '').split(',').filter(Boolean);

// auth: { token } for staff/admin, nothing for citizens and display screens
export function connectSocket(auth) {
  return io(URL, { auth: auth || {}, ...(transports.length ? { transports } : {}) });
}
