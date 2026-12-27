# AI Tool Usage

I used an AI coding assistant (**Antigravity**) to help design, build, and document this frontend project because I am new to coding and Git.

## Where and How AI Was Used
1. **Understanding the starter repository:** Reviewed the API endpoints in `server/index.js` and the task requirements in `README.md` (without modifying anything inside `server/`).
2. **Frontend implementation (`client/`):** Generated the HTML, CSS, and JavaScript files (`client/index.html`, `client/styles.css`, and `client/app.js`), including:
   - 2-second polling of `/api/city`, incremental `/api/events?since=` updates, and `/api/city/history` charting
   - District level colors (`0–39` green, `40–69` yellow, `70–100` red) and dark state when `powerOn: false`
   - Action requests (`add_bus`, `plant_trees`, `toggle_power`) with loading/disabled states, toast feedback, and highlight animation
   - Connection lost recovery banner
   - Bonus features: SVG trend chart, filter/sort controls, slide-over district detail drawer, illustrated SVG map toggle, and responsive layout
3. **Testing & verification:** Verified the dashboard live in a browser against the unmodified API server to confirm polling, actions, error toasts, and UI states worked as expected.
4. **Documentation & Git guidance:** Helped draft `README.md`, this `AI_USE.md`, and step-by-step instructions for creating and publishing a GitHub repository.
