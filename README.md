# Fieldwire — Tesla Coil Safety Monitoring

A responsive React + Vite monitoring dashboard and Express REST API for the **Human Safety-Aware Tesla Coil Wireless Power Transfer** research project. Demo data keeps the dashboard usable without connected sensors or a database; hardware status and relay confirmation are always shown separately.

## Requirements

- Node.js 18+
- npm
- MongoDB (optional for demo; required for persistent readings)

## Run locally

```bash
npm install
npm install --prefix frontend
npm install --prefix backend
npm run dev
```

Open the Vite URL printed in the terminal (normally `http://localhost:5173`). The Express API runs on `http://localhost:5000`; Vite proxies `/api` requests to it.

The backend runs in simulated demo mode by default and stores data in memory when `MONGODB_URI` is unset. For persistence, copy `backend/.env.example` to `backend/.env`, set `MONGODB_URI` to your MongoDB connection string, then restart the API. Set `DEMO_MODE=false` to stop generated readings. Start the production API with `npm start` and build the frontend with `npm run build`.

On Windows systems that block native Rollup binaries through Application Control, the frontend installer automatically applies its Rollup WASM fallback during `npm install --prefix frontend`. No separate configuration is required.

## Deploy API on Render and dashboard on Vercel

The root `render.yaml` deploys the REST API as the `fieldwire-tesla-api` Render web service. Connect this GitHub repository to Render as a Blueprint and apply the blueprint. After deployment, copy the API's `https://<service-name>.onrender.com` URL.

Create a Vercel project from the same GitHub repository and set its **Root Directory** to `frontend`. Vercel reads `frontend/vercel.json` to build the Vite app. In the Vercel project settings, add `VITE_API_URL` with the Render API URL (no trailing slash), then redeploy. The public website will be the Vercel project's `https://<project-name>.vercel.app` URL. Demo mode is enabled by default; add `MONGODB_URI` to the Render service environment to persist readings and alerts. Free Render services may sleep when idle and take a short time to wake.

## API

- `GET /api/sensors` — latest reading
- `POST /api/sensors` — ingest an ESP8266 reading
- `GET /api/alerts` — list alerts
- `POST /api/alerts` — create an alert
- `PATCH /api/alerts/:id` — acknowledge/resolve status (`Active` or `Resolved`)
- `GET /api/system` — data mode, hardware, and database connection status

Example sensor request:

```json
{
  "temperature": 35.5,
  "vibration": 0.18,
  "current": 1.5,
  "humanDetected": false,
  "distance": 100,
  "wirelessPower": true,
  "relayActivated": false,
  "relayConfirmed": false
}
```

Thresholds are initially 45 °C, 0.30 g, and 5 A (`SAFE_CURRENT_LIMIT` configures the backend current limit). The dashboard lets you customize its local threshold display/settings. Telemetry is polled every three seconds.

## Safety and integration notes

Demo sensor data is labeled **DEMO MODE** and never operates physical equipment. An alert or a relay-stop request is not proof that power was interrupted. Only a connected ESP8266 payload with `relayConfirmed: true` is displayed as a confirmed relay action; hardware integration, sensor validation, and independent safety testing are required before any operational use. Configure `HARDWARE_CONNECTED=true` only when the hardware connection is actually established.
