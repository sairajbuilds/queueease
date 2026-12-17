# Queue System - web app (React + Vite)

## Run in development
Start the API first (from `server/`: `npm run dev`), then:

```bash
cd client
npm install
npm run dev          # http://localhost:5173
```

Vite forwards `/api` and `/socket.io` to the API at `http://localhost:5000`.
If your API uses another port: `VITE_PROXY_TARGET=http://localhost:5055 npm run dev`.

Seeded logins (after `npm run seed` in `server/`): `admin@queue.local` and `staff1@queue.local`
(password `Password@123`).

## Pages
| Path | Who | What |
|---|---|---|
| `/` | everyone | Home, "your tokens on this device", enter a tracking code |
| `/book` | citizens | Choose date and service, get a token |
| `/track/:accessCode` | citizens | Live position and wait time, cancel, reschedule (SMS/email links point here) |
| `/board`, `/board/:officeId` | public screens | "Now serving" per counter |
| `/login` | staff, admin | Sign in |
| `/staff` | staff | Open/pause/close counter, call next, complete, skip |
| `/admin/*` | admin | Today's tokens and walk-ins, departments, services, counters, staff, notification delivery |

## Tests
They render the real app against a running API:

```bash
# in server/: npm run seed, then NODE_ENV=test npm start
cd client
TEST_API_URL=http://127.0.0.1:5000 npm test
```

## Build
`npm run build` writes static files to `dist/`.
Set `PUBLIC_APP_URL` in the server's `.env` to the address where this app is served
(`http://localhost:5173` in development) so SMS and email tracking links work.
