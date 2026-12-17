const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const mongoose = require('mongoose');
const { clientOrigin, nodeEnv } = require('./config/env');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');
const staffRoutes = require('./routes/staff');
const publicRoutes = require('./routes/public');
const notificationProviders = require('./notifications/providers');

const app = express();

// Render and similar platforms terminate TLS at one trusted reverse proxy.
// Trust only that hop so rate limiting sees the real client IP without trusting
// arbitrary X-Forwarded-* values from the public internet.
if (nodeEnv === 'production') app.set('trust proxy', 1);

app.use(helmet());
app.use(cors({ origin: clientOrigin }));
app.use(express.json({ limit: '100kb' }));
if (nodeEnv !== 'test') app.use(morgan('dev'));

app.get('/api/health', (req, res) => {
  const dbStates = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  res.json({
    status: 'ok',
    uptime: process.uptime(),
    database: dbStates[mongoose.connection.readyState],
    notifications: notificationProviders.describe(),
    time: new Date().toISOString(),
  });
});

// Readiness is distinct from liveness: deployment platforms can use this
// endpoint to avoid routing traffic to an instance before MongoDB is ready.
app.get('/api/ready', (req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({
    status: ready ? 'ready' : 'not_ready',
    database: ready ? 'connected' : 'unavailable',
    time: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/public', publicRoutes);
app.use(notFound);
app.use(errorHandler);

module.exports = app;
