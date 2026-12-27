# The Living City — Frontend Dashboard

A responsive web dashboard to monitor and manage a live simulated city. Built with plain HTML, CSS, and JavaScript inside the `client/` folder so it requires no build step and runs easily alongside the provided Node.js API server.

## Features

### Core Requirements
- **Live City View:** Polls `/api/city` every 2 seconds and displays all 4 districts (`Residential`, `Commercial`, `Industrial`, `Green Zone`) with traffic, power, and pollution meters.
- **Level Colors:** Color-coded indicators and badges across the whole app — `0–39` Low (green), `40–69` Medium (yellow), `70–100` High (red).
- **Power Off State:** Districts with `powerOn: false` switch to a dark, disabled-looking card and map node.
- **City Summary:** Displays City Happiness plus average Traffic, Power, and Pollution at a glance.
- **District Actions:** Buttons for **Add Bus** (`add_bus`), **Plant Trees** (`plant_trees`), and **Power On/Off** (`toggle_power`). After a successful action, the district card briefly flashes green to confirm the update.
- **Event Alerts:** Active `TRAFFIC_JAM` and `POWER_OUTAGE` events appear both in a top alert strip (with a quick-fix button) and directly on the affected district card, complete with a live-ticking timer based on `startedAt`.
- **Event Log:** Shows newest entries first with local timestamps and distinct color styling for `ACTION`, `EVENT`, and `RESOLVED` entries. Uses `/api/events?since=<timestamp>` to fetch only new events.
- **Request Handling:** Displays a loading state on first load, disables a district's buttons while a request is in progress, and shows the server's exact success or error messages via toast notifications.
- **Connection Handling:** Displays a **Connection lost** banner if the server becomes unreachable, keeps the last known data on screen, retries automatically every 2 seconds, and clears the banner once the server returns.

### Bonus Features
- **Live Trend Chart:** Inline SVG line chart pulling from `/api/city/history?limit=30`, with tabs to switch between **Happiness**, **Pollution**, and **Traffic**.
- **Filter & Sort:** Filter districts (`All`, `Active Events`, `Power Off`) and sort by Traffic, Pollution, Power, or Name.
- **District Detail Panel:** Click any district card or map node to open a slide-over panel with its description, active incident status, live metrics, and controls.
- **Illustrated City Map:** Toggle between the **Cards** grid and an animated schematic SVG **Map** connecting all 4 districts.
- **Responsive Layout:** Adapts cleanly across desktop, tablet, and mobile screens.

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
Open `client/index.html` directly in your browser, **or** serve the `client/` folder with any simple static server:

```bash
cd client
python3 -m http.server 8080
```

Then visit `http://localhost:8080`.

## Project Structure

```text
living-city-starter/
├── client/
│   ├── index.html      # Dashboard markup & layout
│   ├── styles.css      # Responsive Civic Daylight design system
│   └── app.js          # Polling, actions, SVG map, chart & event log
├── server/             # Unmodified mock API server
├── README.md           # Project documentation
└── AI_USE.md           # Disclosure of AI tool usage
```

## Screenshots

*(Add your screenshots here before submitting! Run the app locally, take screenshots of the Cards view, Map view, and a dark Power Off / Alert state, save them inside a `screenshots/` folder, and link them below.)*

- `screenshots/dashboard-cards.png` — Main dashboard view
- `screenshots/dashboard-map.png` — Interactive city map view
- `screenshots/dashboard-alert.png` — Power off & active event alert state
