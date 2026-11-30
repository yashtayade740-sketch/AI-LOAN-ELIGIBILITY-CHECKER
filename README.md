# FinSight AI

A client-side personal finance web app for checking loan eligibility, estimating credit score bands, calculating EMIs, viewing saved history, and getting financial tips.

## Project Structure

- `index.html` — Page layout, navigation tabs, and interactive forms/calculators.
- `styles.css` — Dark glassmorphic styling, responsive layout, animations, and reduced-motion/focus rules.
- `app.js` — Financial calculation logic, form validation, `localStorage` history, and AI tips integration.

## Running Locally

Open `index.html` directly in a browser or serve the folder with any static HTTP server:

```bash
npx serve .
# or
python3 -m http.server 8080
```

## Optional Integrations

- **Google Sheets logging:** Set `SHEETS_URL` in `app.js` to a deployed Google Apps Script web app URL.
- **AI tips backend:** Wire up your preferred LLM/AI endpoint in `app.js` if deploying outside a host environment that provides `window.claude`.
