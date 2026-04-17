# NetSentinel Submission Checklist

Use this as the final pre-submit checklist for project and viva.

## A) Code + Run Verification

- [ ] Pull latest code from `main`
- [ ] Run backend: `cd backend && node server.js`
- [ ] Confirm logs show:
  - `Backend running on http://localhost:8000`
  - `MongoDB connected`
- [ ] Login works (`/login`)
- [ ] Capture works (`Start Live Capture`)
- [ ] Threats page loads and updates
- [ ] Analytics page loads and updates
- [ ] Report page generates draft and exports

## B) Evidence Files

- [ ] Export JSON report from `/report/export.json`
- [ ] Export Markdown report from `/report/export.md`
- [ ] Export flow CSV from `/capture/export.csv?limit=200`
- [ ] Save all exported files in one folder named `submission/evidence/`

Suggested naming:

- `netsentinel-report-latest.json`
- `netsentinel-report-latest.md`
- `netsentinel-flows-latest.csv`

## C) Report/Black Book Attachments

- [ ] Problem statement
- [ ] Objective and scope
- [ ] Architecture diagram
- [ ] Module-wise explanation
- [ ] Algorithm/Model details
- [ ] Dataset details
- [ ] Results and screenshots
- [ ] Limitations and future scope
- [ ] Conclusion

## D) Final Demo Sequence (Live)

- [ ] Login -> Dashboard
- [ ] Start Capture
- [ ] Show live packets + prediction feed
- [ ] Open Threats (high/medium-low + persisted history)
- [ ] Open Settings (threshold edit + save)
- [ ] Return Threats (show threshold effect)
- [ ] Open Analytics (metrics + protocol breakdown)
- [ ] Open Report (generate draft + export files)

## E) Final Safety Checks

- [ ] No real passwords/tokens in Git
- [ ] `backend/.env` is local only (not committed)
- [ ] Internet not required for demo core flow (local works)
- [ ] One teammate keeps backup laptop/video backup
