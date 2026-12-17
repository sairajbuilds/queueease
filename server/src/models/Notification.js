const { Schema, model } = require('mongoose');

// The outbox: every SMS/email is saved here first, then delivered by a background worker.
// Nothing is lost if a provider is down: failed sends are retried, and permanent failures stay visible to admins.
const notificationSchema = new Schema(
  {
    office: { type: Schema.Types.ObjectId, ref: 'Office', required: true },
    token: { type: Schema.Types.ObjectId, ref: 'Token', required: true },
    type: { type: String, required: true }, // booked, approaching, called, delay, cancelled, rescheduled, skipped
    channel: { type: String, enum: ['sms', 'email'], required: true },
    to: { type: String, required: true },
    subject: String,
    body: { type: String, required: true },
    provider: { type: String, required: true },

    status: { type: String, enum: ['pending', 'sent', 'failed'], default: 'pending' },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: Date.now },
    sentAt: Date,
    lastError: String,

    // Prevents sending the same message twice (e.g. "turn is near" once per token)
    dedupeKey: { type: String, required: true, unique: true },
  },
  { timestamps: true }
);

notificationSchema.index({ status: 1, nextAttemptAt: 1 });
notificationSchema.index({ office: 1, status: 1, createdAt: -1 });

module.exports = model('Notification', notificationSchema);
