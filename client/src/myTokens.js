// Citizens have no login, so tokens they book are remembered in this browser.
const KEY = 'queue_my_tokens';

export function getMyTokens() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; }
}

export function saveMyToken(token) {
  try {
    const rest = getMyTokens().filter((t) => t.accessCode !== token.accessCode);
    localStorage.setItem(KEY, JSON.stringify([token, ...rest].slice(0, 20)));
  } catch (e) { /* storage unavailable: tracking link still works */ }
}
