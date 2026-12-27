# AI Tool Usage

I used an AI coding assistant (**Antigravity**) to help design, build, upgrade, document, and publish this frontend project because I am new to coding and Git.

## Where and How AI Was Used
1. **Understanding the starter repository:** Reviewed the API endpoints in `server/index.js` and the task requirements in `README.md` (without modifying anything inside `server/`).
2. **Core frontend implementation (`client/`):** Created `client/index.html`, `client/styles.css`, and `client/app.js` with 2-second polling of `/api/city`, incremental `/api/events?since=` updates, level colors (`0–39` green, `40–69` yellow, `70–100` red), dark `powerOn: false` cards, action requests (`add_bus`, `plant_trees`, `toggle_power`) with disabled states and toast feedback, active event timers, and connection-lost recovery.
3. **Interactive & visual upgrades (`client/`):**
   - Animated illustrated SVG city map with custom buildings/trees, moving vehicles reacting to traffic, lit/dark windows, rising industrial smoke puffs, and flashing event beacons
   - Multi-series SVG trend chart (`Happiness`, `Pollution`, `Traffic`, `Power`, `Compare`) with interactive hover tooltips and `20 / 50 / 100` history window selector
   - Semantic `↑ / ↓` trend arrows, highlighted `Fix` action buttons during active incidents, Event Log filter chips, Light/Dark mode toggle, optional Web Audio alert chime, and a Reset City confirmation modal (`POST /api/reset`)
4. **Documentation & GitHub setup:** Drafted `README.md`, this `AI_USE.md`, and step-by-step beginner instructions, and pushed the code to a public GitHub repository.
