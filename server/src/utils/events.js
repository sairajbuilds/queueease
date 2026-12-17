// A tiny in-process event bus. Routes announce what happened ("token:booked", "token:called"...);
// later steps subscribe: Step 6 pushes live updates, Step 8 sends SMS/email.
const { EventEmitter } = require('events');

const bus = new EventEmitter();

function emitQueueEvent(type, payload) {
  bus.emit('queue', { type, at: new Date(), ...payload });
}

module.exports = { bus, emitQueueEvent };
