# NetSentinel

ML-based network anomaly detection project with a web dashboard.

## Architecture (Current)

1. Frontend (`EJS`): login/register/dashboard/threats/analytics/settings
2. Backend (`Node + Express`): auth, session, API routes, capture orchestration
3. Capture (`tshark`): live packet metadata from interface (`en0` by default)
4. Flow Aggregator: in-memory flow stats (`packetCount`, `bytes`, rates)
5. Feature Adapter: converts flow stats to deterministic 42-length vector
6. ML Service (`Python`): prediction endpoint (`Normal` / `Attack`)

## Quick Start (One Command)

From project root:

```bash
npm run demo:start
```

This runs:

```bash
bash scripts/run_demo.sh
```

The backend will start at `http://localhost:8000`.

## Environment Variables

Optional:

- `MONGO_URI` -> MongoDB connection string (Atlas or local)
- `CAPTURE_INTERFACE` -> capture interface (default `en0`)
- `PORT` -> backend port (default `8000`)
- `CAPTURE_BIN` -> custom path to `tshark` binary

Example:

```bash
export MONGO_URI='mongodb+srv://<user>:<password>@<cluster>/netsentinel-auth?retryWrites=true&w=majority'
export CAPTURE_INTERFACE='en0'
npm run demo:start
```

## Demo Runbook (Review Day)

1. Start backend:

```bash
npm run demo:start
```

2. Open app:

`http://localhost:8000/login`

3. Login with your existing account.

4. On dashboard:
- Click `Start Live Capture`
- Confirm:
  - `Capture: running`
  - `Total Packets` increasing
  - main flow feed updates with real captured flows
  - `Live Attack Flows` reflects model output

5. Open `Threats` page:
- Confirm high/medium/low split from live predictions
- Confirm thresholds shown near top

6. Open `Settings` page:
- Change severity thresholds
- Save
- Return to `Threats` and verify classification changes

## API Endpoints (Implemented)

- `POST /capture/start`
- `POST /capture/stop`
- `GET /capture/status`
- `GET /capture/packets?limit=...`
- `GET /capture/flows?limit=...`
- `GET /capture/features?limit=...`
- `GET /capture/predict?limit=...`
- `POST /predict`

## Fallback Plan If Live Capture Fails

Use this sequence on review machine:

1. Try alternate interface:

```bash
export CAPTURE_INTERFACE='en0'
npm run demo:start
```

2. If permission/device issue persists, start capture with synthetic interface:

In browser console (logged in):

```js
await fetch("/capture/start", {
  method: "POST",
  credentials: "include",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ interface: "randpkt" })
}).then(r => r.json())
```

3. If capture still cannot run, continue demo with:
- auth flow
- dashboard ML prediction button (`/predict`)
- threats/settings logic using existing backend responses

This keeps the project runnable even under strict system capture restrictions.

## Security Note

Do not commit real credentials. Use env vars for Mongo and secrets.
