# The Living City — Frontend Dashboard

A responsive web dashboard to monitor and manage a live simulated city. Built with plain HTML, CSS, and JavaScript inside the `client/` folder so it requires no build step and runs directly alongside the unmodified Node.js API server.

## Features

### Core Requirements
- **Live City View:** Polls `/api/city` every 2 seconds and displays all 4 districts (`Residential`, `Commercial`, `Industrial`, `Green Zone`) with traffic, power, and pollution meters.
- **Level Colors:** Color-coded indicators and badges across the app — `0–39` Low (green), `40–69` Medium (yellow), `70–100` High (red).
- **Power Off State:** Districts with `powerOn: false` switch to a clearly dark, dashed, offline card and dimmed buildings on the map.
- **City Summary:** Displays City Happiness plus average Traffic, Power, and Pollution with live **↑ / ↓ trend arrows**.
- **District Actions:** Buttons for **Add Bus** (`add_bus`), **Plant Trees** (`plant_trees`), and **Power On/Off** (`toggle_power`). After a successful action, the district card briefly flashes green to confirm the update.
- **Event Alerts & Guided Fixes:** Active `TRAFFIC_JAM` and `POWER_OUTAGE` events appear in a top alert strip (with a quick-fix button), directly on the affected district card with a live-ticking timer from `startedAt`, **and highlight the matching fix button** with a pulsing **Fix** badge.
- **Event Log:** Shows newest entries first with local timestamps, distinct color styling for `ACTION`, `EVENT`, and `RESOLVED` entries, and **filter chips** (`All`, `Events`, `Actions`, `Resolved`). Uses `/api/events?since=<timestamp>` to fetch only new entries.
- **Request Handling:** Displays a loading state on first load, disables a district's buttons while a request is in progress, and shows the server's exact success or error messages via toast notifications.
- **Connection Handling:** Shows a **Connection lost** banner if the server becomes unreachable, keeps the last known data on screen, retries automatically every 2 seconds, and clears the banner once the server returns.

### Bonus & Upgrade Features
- **Animated Illustrated City Map:** Toggle between **Cards** and an illustrated SVG **Map** featuring drawn houses, commercial towers, factory smokestacks, park trees, a shimmering river, **moving cars & buses** whose speed and count respond to live traffic, **lit/dark building windows**, **rising smoke puffs** that scale with pollution, and flashing incident beacons.
- **Interactive Multi-Series Trend Chart:** SVG line chart powered by `/api/city/history` with:
  - Tabs for **Happiness**, **Pollution**, **Traffic**, **Power**, and **Compare** (all 4 lines together)
  - **Hover tooltip** with crosshair showing exact timestamp and values
  - History window selector (**Last 20 / 50 / 100** readings)
- **Light / Dark Operations Mode:** Toggle in the header (saved in `localStorage`) for both daylight clarity and a dark control-room aesthetic.
- **Optional Alert Sound:** Muted-by-default sound toggle using the Web Audio API to play a subtle chime when a new outage or traffic jam occurs.
- **Reset City Control:** Header button with an in-page confirmation modal calling the server's built-in `POST /api/reset` endpoint.
- **Filter, Sort & Detail Panel:** Filter districts (`All`, `Active Events`, `Power Off`), sort by Traffic/Pollution/Power/Name, and click any district card or map node to open the slide-over detail drawer.
- **Responsive & Accessible Layout:** Adapts cleanly across desktop, tablet, and mobile screens with keyboard support (`Enter`/`Space` on map nodes, `Escape` to close drawer/modal).

## Setup Instructions

> **Note:** Nothing inside the `server/` folder was modified.

### 1. Start the API Server
Make sure [Node.js](https://nodejs.org/) 18 or newer is installed.

```bash
cd server
npm install
npm start
```

The API runs at `http://localhost:4000`. Keep this terminal window open.

*(Optional)* To test error handling, run `npm run start:chaos` instead of `npm start`.

### 2. Open the Frontend
Open the `client/` folder in File Explorer / Finder and **double-click `index.html`**, **or** serve it with a static server:

```bash
cd client
python3 -m http.server 8080
```

Then visit `http://localhost:8080`.

## Project Structure

```text
living-city-dashboard/
├── client/
│   ├── index.html      # Dashboard markup, controls, map SVG & modal
│   ├── styles.css      # Light/Dark themes, responsive layout & animations
│   └── app.js          # Polling, actions, animated map, chart & Web Audio
├── server/             # Unmodified mock API server
├── README.md           # Project documentation
└── AI_USE.md           # Disclosure of AI tool usage
```

## Screenshots

*(Add your screenshots inside a `screenshots/` folder and upload them to GitHub to display them right here!)*

- `screenshots/dashboard-cards.png` — Main dashboard (Cards view)
- `screenshots/dashboard-map.png` — Animated illustrated city map
- `screenshots/dashboard-dark.png` — Dark Operations Mode & active event alert
