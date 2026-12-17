const { notifications } = require('../config/env');

// SMS providers need international format. Stored numbers are digits with an optional leading +.
function toE164(mobile) {
  if (mobile.startsWith('+')) return mobile;
  const cc = notifications.defaultCountryCode; // e.g. "+91"
  if (mobile.length === 10) return cc + mobile;
  return '+' + mobile; // already includes a country code, e.g. 919820012345
}

module.exports = { toE164 };
