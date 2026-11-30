# Smart Patient Monitoring System (BT209)

IoT-based patient monitoring dashboard for a CSE course project (Project No. 407), mentored by Ms. Aina Mehta.
The project has two parts: the React dashboard (this folder) and a Node.js backend in `backend/`
(Express, MQTT, MongoDB, Socket.IO). Vitals are simulated, so no hardware is needed.

## Features
- Doctor sign in (Dr. Ayush Sahu)
- Live ward overview: heart rate, SpO₂, temperature, blood pressure, respiratory rate, updated every 2 seconds
- Automatic warning and critical alerts with acknowledge
- Admit patient form with validation, emergency contact, allergies, bed choice and first medication
- Patient page: live chart, medication checklist, clinical notes, profile, discharge
- Bed map across General Ward, Cardiac Care and ICU
- Data saved in the browser (localStorage); "Reset demo" restores the sample patients

## Demo login
- Username: `ayush.sahu`
- Password: `doctor123`

## Run with the backend (live mode)
```bash
npm run setup        # installs frontend + backend dependencies (once)
npm run backend      # terminal 1: API + MQTT broker + WebSocket on :5000
npm run simulate     # terminal 2: simulated bedside sensors publish vitals over MQTT
npm run dev          # terminal 3: dashboard on http://localhost:5173
```
Data flow: simulator -> MQTT `patients/<id>/vitals` -> backend (stores in MongoDB, raises alerts)
-> Socket.IO (`vitals`, `alert`, `patient:update`) -> dashboard.
Live mode is on when `VITE_API_URL` is set in `.env` (already set to `http://localhost:5000`).
Delete `.env` to run the self-contained browser simulation instead (this is what GitHub Pages uses).

MongoDB is optional while developing: if it is not running, the backend uses in-memory storage
(data resets on restart). For persistence install MongoDB or set `MONGO_URI` in `backend/.env` (Atlas works).

Measure performance for the research paper: with the backend running, `npm --prefix backend run bench -- 500`
prints end-to-end latency (MQTT -> server -> WebSocket), and `GET http://localhost:5000/api/metrics` shows
throughput and ingest latency.

Backend REST API: `POST /api/auth/login`, `GET/POST /api/patients`, `POST /api/patients/:id/discharge|notes|medications`,
`PATCH|DELETE /api/patients/:id/medications/:medId`, `GET /api/patients/:id/vitals`, `GET /api/alerts`,
`POST /api/alerts/:id/ack`, `POST /api/alerts/ack-all`, `POST /api/reset`, `GET /api/metrics`, `GET /api/health`.

## Run locally (demo mode, no backend)
```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
```
Requires Node 18 or newer.

## Deploy on GitHub Pages
1. Create a new GitHub repository and push this folder to its `main` branch:
   ```bash
   git init
   git add .
   git commit -m "Smart Patient Monitoring System"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<repo-name>.git
   git push -u origin main
   ```
2. In the repository go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. The workflow in `.github/workflows/deploy.yml` builds and publishes on every push.
   Your site appears at `https://<your-username>.github.io/<repo-name>/`.

Routing uses `HashRouter` and Vite uses a relative base, so no repo-name configuration is needed.

## Stack
React 18, Vite, Tailwind CSS 3, React Router, Recharts, Axios, Socket.IO Client. Backend: Node.js, Express, MongoDB, MQTT, Socket.IO.

## Backend
Node.js/Express, MongoDB (Mongoose), MQTT (embedded Aedes broker) and Socket.IO live in `backend/`.
The frontend integration point is `src/services/api.js` and `src/context/AppContext.jsx`.

## Disclaimer
Academic project with simulated data. Not for clinical use.
