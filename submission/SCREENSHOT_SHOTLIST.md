# NetSentinel Screenshot Shotlist

Take these screenshots for report/PPT so the full flow is clearly proven.

## 1) Authentication

1. Login page loaded
2. Register page loaded
3. Dashboard opened after successful login

## 2) Live Capture

1. Dashboard before capture (`Capture: idle`)
2. Dashboard after capture start (`Capture: running`)
3. Packet count increasing
4. Live prediction feed with rows visible

## 3) Threat Intelligence

1. Threats page with High Severity panel
2. Threats page with Medium/Low panel
3. Persisted Attack History panel populated
4. After `Clear History` (empty state screenshot)

## 4) Settings + Effect

1. Settings page thresholds form
2. Thresholds saved status
3. Threats page showing changed severity behavior (after thresholds changed)

## 5) Analytics

1. Analytics KPI cards
2. Traffic chart + attack ratio chart
3. Protocol breakdown feed

## 6) Report + Publication Evidence

1. Report page loaded
2. Executive summary visible
3. Paper Draft Builder with generated draft text
4. Downloads started for JSON, MD, CSV

## 7) Terminal Proof (optional but strong)

1. Terminal log showing backend + MongoDB connected
2. `npm run final:check` success output

## Naming Convention

Use simple names:

- `01-login.png`
- `02-dashboard-idle.png`
- `03-dashboard-running.png`
- ...
- `15-report-draft.png`
