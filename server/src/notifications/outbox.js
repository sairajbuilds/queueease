const { Notification } = require('../models');
const { notifications: cfg } = require('../config/env');
const providers = require('./providers');

const LEASE_MS = 60 * 1000; // while a send is in progress, no other worker will pick it up
const POLL_MS = 2000;
const MAX_ATTEMPTS = cfg.backoffMs.length + 1;

// Save a message to the outbox. Returns null if the same message was already queued.
async function enqueue({ office, token, type, channel, to, subject, body, dedupeKey }) {
  try {
    const n = await Notification.create({
      office, token, type, channel, to, subject, body, dedupeKey, provider: providers.nameFor(channel),
    });
    kick();
    return n;
  } catch (err) {
    if (err.code === 11000) return null; // duplicate: already queued or sent
    throw err;
  }
}

// Try to deliver one notification (claiming it first so two workers never send the same one).
async function attempt(id) {
  const now = new Date();
  const n = await Notification.findOneAndUpdate(
    { _id: id, status: 'pending', nextAttemptAt: { $lte: now } },
    { $set: { nextAttemptAt: new Date(now.getTime() + LEASE_MS) } },
    { new: true }
  );
  if (!n) return;

  try {
    await providers.send(n.channel, { to: n.to, subject: n.subject, body: n.body });
    await Notification.updateOne(
      { _id: id },
      { $set: { status: 'sent', sentAt: new Date(), lastError: null }, $inc: { attempts: 1 } }
    );
  } catch (err) {
    const attempts = n.attempts + 1;
    const giveUp = attempts >= MAX_ATTEMPTS;
    console.error(`notification ${n.channel} to ${n.to} failed (attempt ${attempts}/${MAX_ATTEMPTS}): ${err.message}`);
    await Notification.updateOne(
      { _id: id },
      {
        $set: {
          status: giveUp ? 'failed' : 'pending',
          lastError: String(err.message).slice(0, 300),
          nextAttemptAt: new Date(Date.now() + (cfg.backoffMs[attempts - 1] || 0)),
        },
        $inc: { attempts: 1 },
      }
    );
  }
}

let running = false;
let again = false;

async function processDue() {
  if (running) { again = true; return; }
  running = true;
  try {
    do {
      again = false;
      const due = await Notification.find({ status: 'pending', nextAttemptAt: { $lte: new Date() } })
        .sort('nextAttemptAt').limit(25).select('_id');
      for (const { _id } of due) await attempt(_id);
    } while (again);
  } catch (err) {
    console.error('notification worker error:', err.message);
  } finally {
    running = false;
  }
}

function kick() {
  setImmediate(processDue);
}

function startWorker() {
  setInterval(processDue, POLL_MS);
  kick();
}

module.exports = { enqueue, processDue, kick, startWorker, MAX_ATTEMPTS };
