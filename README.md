
# Digital Queue Management System

A web-based queue management platform designed to digitise token generation, queue tracking, and counter operations in government offices.

The system allows citizens to book service tokens and monitor their queue status, while staff manage service counters and administrators oversee office operations and performance.

## Live Application

| Component | Deployment |
|---|---|
| Frontend | https://digital-queue-management-fawn.vercel.app/ |
| Backend API | https://digital-queue-api-qw5s.onrender.com |
| Liveness Check | https://digital-queue-api-qw5s.onrender.com/api/health |
| Readiness Check | https://digital-queue-api-qw5s.onrender.com/api/ready |
| Database | MongoDB Atlas |

## Features

### Citizen Portal
- Browse available government services.
- Generate digital queue tokens.
- View token number and estimated waiting time.
- Track queue position and counter status in real time.
- Reschedule or cancel eligible bookings.
- Receive booking and queue notifications through configured providers.

### Staff Dashboard
- Secure staff authentication.
- Access assigned service counters.
- Open, pause, resume, and close counters.
- Call the next waiting token.
- Mark tokens as completed or skipped.
- Monitor current queue activity.

### Admin Dashboard
- Manage government departments.
- Create and update services.
- Configure service counters.
- Manage staff accounts and counter assignments.
- View and manage queue tokens.
- Configure priority tokens.
- Monitor notification activity.
- View operational reports and performance metrics.
- Export report data as CSV.

### Reports and Analytics
- Average waiting time.
- Average service time.
- Queue completion rate.
- Average daily throughput.
- Citizen satisfaction ratings, where available.
- Wait-time reduction against a configurable baseline.
- Daily token completion trends.
- Hourly token activity.
- Counter-wise and service-wise performance.

### Real-Time Updates
Socket.IO provides live queue updates without requiring citizens or staff to refresh the page.

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React 18 |
| Build Tool | Vite |
| Routing | React Router |
| Backend | Node.js |
| API Framework | Express.js |
| Database | MongoDB |
| ODM | Mongoose |
| Authentication | JWT |
| Password Hashing | bcryptjs |
| Real-Time Communication | Socket.IO |
| Email Notifications | Nodemailer / SMTP |
| SMS Integration | Configurable provider |
| Frontend Hosting | Vercel |
| Backend Hosting | Render |
| Database Hosting | MongoDB Atlas |

The application is implemented primarily in JavaScript. The frontend is organised into reusable components and role-specific pages. The backend separates route handlers, data models, queue services, notification providers, real-time event handling, middleware, and shared utilities.

## Architecture

```text
                    CITIZENS / STAFF / ADMIN
                              |
                              v
                     React Web Application
                              |
                     REST API + Socket.IO
                              |
                              v
                    Node.js + Express Server
                       /            \
                      /              \
                     v                v
              MongoDB Atlas       Notification
                  |                Providers
                  |                /       \
                  v               v         v
             Application        Email       SMS
                 Data           SMTP      Provider
```

The frontend communicates with the backend through REST endpoints for application operations and Socket.IO for real-time updates.

The backend handles authentication, role-based access, queue operations, reporting, database access, and notification dispatch.

## Project Structure

```text
DigitalQueueManagement/
│
├── client/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   │   ├── admin/
│   │   │   └── staff/
│   │   ├── api.js
│   │   ├── auth.jsx
│   │   ├── socket.js
│   │   ├── dates.js
│   │   └── App.jsx
│   ├── tests/
│   ├── package.json
│   └── vite.config.js
│
├── server/
│   ├── src/
│   │   ├── config/
│   │   ├── middleware/
│   │   ├── models/
│   │   ├── notifications/
│   │   ├── realtime/
│   │   ├── routes/
│   │   │   └── admin/
│   │   ├── seed/
│   │   ├── utils/
│   │   ├── app.js
│   │   └── server.js
│   ├── tests/
│   ├── package.json
│   └── .env.example
│
└── README.md
```

## Getting Started

### Prerequisites

Install the following:

- Node.js and npm
- MongoDB local installation or MongoDB Atlas account
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/sairajbuilds/digital-queue-management.git

cd digital-queue-management
```

### 2. Configure the Backend

```bash
cd server
npm install
```

Create a local environment file:

```bash
cp .env.example .env
```

Update the environment variables in `server/.env`.

Example:

```env
PORT=5001
NODE_ENV=development

MONGO_URI=mongodb://127.0.0.1:27017/queue_system

CLIENT_ORIGIN=http://localhost:5173

JWT_SECRET=replace-with-a-secure-random-secret
JWT_EXPIRES_IN=8h

NOTIFY_EMAIL_PROVIDER=console
NOTIFY_SMS_PROVIDER=console

PUBLIC_APP_URL=http://localhost:5173
DEFAULT_COUNTRY_CODE=+91

MAIL_FROM=
SMTP_HOST=
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=
SMTP_PASS=

TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_FROM=
```

Use the actual variable names supported by your environment configuration. Never commit real credentials or secrets.

### 3. Seed Sample Data

```bash
npm run seed
```

The seed script creates sample office data, departments, services, counters, and demo accounts.

**Important:** The seed script clears and recreates seeded records. Only use it with a fresh development database. Never run it against a production database containing real data.

### 4. Start the Backend

```bash
npm run dev
```

The backend runs on the configured port, defaulting to port 5001 in the deployment configuration used for this project.

Liveness and readiness endpoints:

```text
http://localhost:5001/api/health
http://localhost:5001/api/ready
```

`/api/health` reports process and dependency status. `/api/ready` returns HTTP 200 only when MongoDB is connected, otherwise HTTP 503.

### 5. Start the Frontend

Open another terminal:

```bash
cd client
npm install
npm run dev
```

The Vite development server runs at:

```text
http://localhost:5173
```

The development proxy forwards API and Socket.IO traffic to the backend.

## Demo Credentials

The seeded development accounts use the following credentials:

| Role | Email | Password |
|---|---|---|
| Administrator | admin@queue.local | Password@123 |
| Staff 1 | staff1@queue.local | Password@123 |
| Staff 2 | staff2@queue.local | Password@123 |
| Staff 3 | staff3@queue.local | Password@123 |

These are demonstration credentials, not production credentials.

For a real deployment, create individual accounts and replace all default credentials.

## API Overview

The backend exposes REST endpoints under `/api`.

| Endpoint Group | Base Path | Purpose |
|---|---|---|
| Health | `/api/health` | Server and database health |
| Authentication | `/api/auth` | Login and user authentication |
| Public | `/api/public` | Public office, service, booking and queue operations |
| Staff | `/api/staff` | Counter and token management |
| Admin | `/api/admin` | Office administration, services, staff, reports and notifications |

Authenticated requests use a Bearer JWT:

```http
Authorization: Bearer YOUR_JWT_TOKEN
```

The API returns JSON responses and uses HTTP status codes to communicate success and errors.

## Real-Time Queue Management

Socket.IO is used to broadcast queue-related events to connected clients.

This allows:
- Citizens to monitor queue position changes.
- Staff to see current queue activity.
- Public displays to show updated counter and token information.

The frontend uses the following environment variables for production API and socket configuration:

```env
VITE_API_URL=https://your-backend-domain/api
VITE_SOCKET_URL=https://your-backend-domain
```

## Notifications

The notification system supports configurable email and SMS providers.

### Email

Email notifications use SMTP through Nodemailer.

The production deployment is configured with Gmail SMTP.

### SMS

The application includes a configurable SMS provider integration.

The current demonstration deployment uses console mode for SMS. This means SMS messages are logged rather than delivered to citizens' mobile phones.

A production SMS provider and its required credentials must be configured before enabling real SMS delivery.

## Deployment

### Frontend - Vercel

1. Import the GitHub repository into Vercel.
2. Set the root directory to `client`.
3. Select Vite as the framework.
4. Set the build command to `npm run build`.
5. Set the output directory to `dist`.
6. Configure `VITE_API_URL` and `VITE_SOCKET_URL`.
7. Deploy the application.

### Backend - Render

1. Create a Web Service using the GitHub repository.
2. Set the root directory to `server`.
3. Set the build command to `npm install`.
4. Set the start command to `npm start`.
5. Configure the production environment variables.
6. Deploy the service.

### Database - MongoDB Atlas

The backend connects to MongoDB Atlas through the `MONGO_URI` environment variable.

Configure database access, network permissions, and credentials before deploying.

Never expose database credentials in frontend code or source control.

## Testing

Frontend production build:

```bash
cd client
npm run build
```

Frontend tests:

```bash
npm test
```

Backend tests are located in:

```text
server/tests/
```

The project includes tests for end-to-end workflows, notifications, real-time functionality, and reporting.

Production verification should include:

- Administrator authentication.
- Staff authentication.
- Citizen token booking.
- Queue position and ETA tracking.
- Counter operations.
- Real-time queue updates.
- Report generation.
- CSV export.
- Notification provider configuration.

## Current Implementation Notes and Limitations

- The current deployment uses a seeded demonstration office.
- The application has office-aware data structures, but multi-office operation has not been fully validated.
- Waiting-time estimates use available queue and service statistics rather than an AI prediction model.
- Email uses SMTP configuration. Successful delivery should be verified in the deployed environment.
- SMS is currently configured in console mode and does not deliver real SMS messages.
- Default demo credentials are intended only for evaluation.
- Render's free hosting tier may spin down after inactivity, causing a delay on the first request.

## Scope

The project focuses on digitising queue operations within government offices.

Included:
- Digital token generation.
- Real-time queue tracking.
- Estimated waiting times.
- Staff counter operations.
- Administrative management.
- Operational reporting.
- Configurable notifications.

Not included in the current implementation:
- Payment processing.
- Biometric identification.
- Legacy government database integrations.
- Native mobile applications.
- Cross-office queue synchronisation.

## Future Enhancements

- Dedicated Android and iOS applications.
- AI-assisted waiting-time prediction.
- Multilingual citizen interfaces.
- Integration with government e-governance portals.
- Additional SMS gateway integrations.
- Advanced analytics across multiple offices.

## License

This project is released under the MIT License.
