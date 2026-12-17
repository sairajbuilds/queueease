import { useCallback, useEffect, useRef, useState } from 'react';
import { api, getToken } from './api.js';
import { connectSocket } from './socket.js';

// Loads a GET endpoint and lets the page reload it.
export function useResource(path) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    try { setData(await api(path)); setError(''); } catch (e) { setError(e.message); }
  }, [path]);
  useEffect(() => { reload(); }, [reload]);
  return { data, error, reload };
}

// Runs a button action: shows the error if it fails, reloads data if it works.
export function useRunner(reload) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn) => {
    setError('');
    setBusy(true);
    try { await fn(); if (reload) await reload(); return true; }
    catch (e) { setError(e.message); return false; }
    finally { setBusy(false); }
  }, [reload]);
  return { run, error, busy, setError };
}

// Staff/admin live updates: calls onEvent whenever something changes in the office.
export function useQueueEvents(onEvent) {
  const handler = useRef(onEvent);
  handler.current = onEvent;
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const socket = connectSocket({ token: getToken() });
    let timer;
    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('queue:event', () => {
      clearTimeout(timer);
      timer = setTimeout(() => handler.current(), 300); // merge bursts into one refresh
    });
    return () => { clearTimeout(timer); socket.close(); };
  }, []);

  return connected;
}
