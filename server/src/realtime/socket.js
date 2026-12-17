const { Server } = require('socket.io');
const { clientOrigin } = require('../config/env');
const { User, Token, Office } = require('../models');
const { verifyToken } = require('../utils/jwt');
const { bus } = require('../utils/events');
const { describeToken, getBoard } = require('../services/tokenService');
const { isObjectId } = require('../utils/validate');

const DEBOUNCE_MS = 250;
const MAX_WATCHED_PER_SOCKET = 5;
const ACCESS_CODE_RE = /^[a-f0-9]{32}$/;

// Room names
const officeRoom = (officeId) => `office:${officeId}`; // logged-in staff/admin of one office
const boardRoom = (officeId) => `board:${officeId}`; // public "now serving" screens
const serviceRoom = (officeId, serviceId, date) => `svc:${officeId}:${serviceId}:${date}`; // citizens watching tokens
const tokenRoom = (t) => serviceRoom(t.office, t.service, t.date);

function initRealtime(httpServer) {
  const io = new Server(httpServer, { cors: { origin: clientOrigin } });

  // Staff/admin connect with { auth: { token: <JWT> } }. Citizens and display boards connect anonymously.
  io.use(async (socket, next) => {
    const jwt = socket.handshake.auth && socket.handshake.auth.token;
    if (!jwt) return next();
    try {
      const payload = verifyToken(jwt);
      const user = await User.findById(payload.sub);
      if (!user || !user.isActive) return next(new Error('unauthorized'));
      socket.data.user = { id: String(user._id), role: user.role, office: String(user.office) };
      next();
    } catch (err) {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    socket.data.watched = new Set(); // access codes this socket is watching
    if (socket.data.user) socket.join(officeRoom(socket.data.user.office));

    // Citizen: follow one token. The ack carries the first snapshot; updates arrive as 'token:update'.
    socket.on('watch:token', async (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        const code = payload && payload.accessCode;
        if (typeof code !== 'string' || !ACCESS_CODE_RE.test(code)) return reply({ error: 'Invalid token code' });
        if (!socket.data.watched.has(code) && socket.data.watched.size >= MAX_WATCHED_PER_SOCKET) {
          return reply({ error: 'Too many tokens watched on one connection' });
        }
        const token = await Token.findOne({ accessCode: code });
        if (!token) return reply({ error: 'Token not found' });

        socket.data.watched.add(code);
        socket.join(tokenRoom(token));
        reply({ ok: true, token: { accessCode: code, ...(await describeToken(token)) } });
      } catch (err) {
        console.error('watch:token failed:', err.message);
        reply({ error: 'Something went wrong' });
      }
    });

    socket.on('unwatch:token', (payload) => {
      if (payload && typeof payload.accessCode === 'string') socket.data.watched.delete(payload.accessCode);
    });

    // Public display screen: follow one office's counters. Updates arrive as 'board:update'.
    socket.on('watch:board', async (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        const officeId = payload && payload.officeId;
        if (!isObjectId(officeId)) return reply({ error: 'Invalid officeId' });
        if (!(await Office.exists({ _id: officeId, isActive: true }))) return reply({ error: 'Office not found' });
        socket.join(boardRoom(officeId));
        reply({ ok: true, board: await getBoard(officeId) });
      } catch (err) {
        console.error('watch:board failed:', err.message);
        reply({ error: 'Something went wrong' });
      }
    });
  });

  // ---- Turn queue events into pushes ----

  // Many events can arrive in a burst; refresh each room once per window.
  const scheduled = new Set();
  function debounce(key, fn) {
    if (scheduled.has(key)) return;
    scheduled.add(key);
    setTimeout(async () => {
      scheduled.delete(key);
      try {
        await fn();
      } catch (err) {
        console.error('realtime refresh failed:', err.message);
      }
    }, DEBOUNCE_MS);
  }

  const roomsWithPrefix = (prefix) => [...io.sockets.adapter.rooms.keys()].filter((r) => r.startsWith(prefix));

  // Recompute position / wait time for every token being watched in this room and push it.
  async function refreshRoom(room) {
    const sockets = await io.in(room).fetchSockets();
    for (const s of sockets) {
      for (const code of s.data.watched) {
        const token = await Token.findOne({ accessCode: code });
        if (!token) continue;
        const current = tokenRoom(token);
        if (current === room) {
          s.emit('token:update', { accessCode: code, ...(await describeToken(token)) });
        } else if (!s.rooms.has(current)) {
          // The token moved to another date (rescheduled): follow it
          s.join(current);
          s.emit('token:update', { accessCode: code, ...(await describeToken(token)) });
        }
      }
    }
  }

  async function refreshBoard(officeId) {
    const room = boardRoom(officeId);
    if (!io.sockets.adapter.rooms.has(room)) return;
    io.to(room).emit('board:update', await getBoard(officeId));
  }

  bus.on('queue', (evt) => {
    const { officeId, serviceId, date, oldDate } = evt;

    // Staff and admin dashboards: a light "something changed, refetch" signal
    io.to(officeRoom(officeId)).emit('queue:event', {
      type: evt.type, tokenId: evt.tokenId, serviceId, counterId: evt.counterId, date, at: evt.at,
    });

    if (serviceId && date) {
      const rooms = [serviceRoom(officeId, serviceId, date)];
      if (oldDate) rooms.push(serviceRoom(officeId, serviceId, oldDate));
      rooms.forEach((room) => debounce(room, () => refreshRoom(room)));
    } else {
      // e.g. a counter opened or paused: wait estimates change for the whole office
      roomsWithPrefix(`svc:${officeId}:`).forEach((room) => debounce(room, () => refreshRoom(room)));
    }
    debounce(boardRoom(officeId), () => refreshBoard(officeId));
  });

  return io;
}

module.exports = { initRealtime };
