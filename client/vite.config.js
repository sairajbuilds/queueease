import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the browser talks to Vite (port 5173), which forwards API and live-update traffic to the server.
const target = process.env.VITE_PROXY_TARGET || 'http://localhost:5001';
const testApi = process.env.TEST_API_URL || 'http://127.0.0.1:5001';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': target, '/socket.io': { target, ws: true } },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './tests/setup.js',
    testTimeout: 30000,
    env: {
      VITE_API_URL: `${testApi}/api`,
      VITE_SOCKET_URL: testApi,
      VITE_SOCKET_TRANSPORTS: 'websocket',
    },
  },
});
