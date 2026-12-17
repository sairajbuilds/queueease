const http = require('http');
const app = require('./app');
const connectDB = require('./config/db');
const { port } = require('./config/env');
const { initRealtime } = require('./realtime/socket');
const { startNotifications } = require('./notifications');

(async () => {
  try {
    await connectDB();
    const server = http.createServer(app);
    initRealtime(server);
    startNotifications();
    server.listen(port, () => console.log(`API + live updates running on http://localhost:${port}`));
  } catch (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
})();
