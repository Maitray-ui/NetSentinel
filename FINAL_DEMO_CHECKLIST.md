# NetSentinel Final Demo Checklist (April 15, 2026)

## 1) Pre-Demo Setup (10 minutes before)

1. Open terminal:
   - `cd /Users/maitrayrangari/Desktop/NetSentinel/backend`
2. (Optional but recommended) run sanity check from project root:
   - `cd /Users/maitrayrangari/Desktop/NetSentinel`
   - `npm run final:check`
3. Start backend:
   - `node server.js`
4. Confirm logs show:
   - `Backend running on http://localhost:8000`
   - `MongoDB connected`
5. Open browser:
   - `http://localhost:8000/login`
6. Login with test account.

## 2) Live Demo Flow (5-7 minutes)

1. `Dashboard`:
   - Click `Start Live Capture`
   - Show packet count increasing
   - Show live prediction feed updating
2. `Threats`:
   - Show High vs Medium/Low live threat split
   - Show persisted attack history
3. `Settings`:
   - Change thresholds and save
   - Go back to Threats and show effect
4. `Analytics`:
   - Show real metrics + protocol breakdown
5. `Report`:
   - Click `Refresh Snapshot`
   - Click `Generate Draft`
   - Download: markdown/json/csv evidence

## 3) Backup Plan (if live capture fails)

1. Try restart capture from dashboard.
2. Try fallback interface:
   - POST `/capture/start` with `{"interface":"en0"}`
3. Continue demo with:
   - Auth flow
   - `/predict` inference
   - Threat persistence
   - Report generation/export

## 4) Submission Pack

1. Runnable GitHub repository
2. Project report (with architecture + screenshots)
3. Evidence exports from report page (`.md`, `.json`, `.csv`)
4. Paper draft text generated from `/report/paper`
