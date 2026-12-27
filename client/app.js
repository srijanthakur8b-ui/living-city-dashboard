// ============================================================================
// The Living City — Frontend Application
// Keep the API URL in one place as recommended by the starter README.
// ============================================================================
const API = "http://localhost:4000";
const POLL_INTERVAL_MS = 2000;

// Visual metadata for the 4 districts
const DISTRICT_META = {
  residential: {
    icon: "🏘️",
    tagline: "Housing & neighborhoods",
    description:
      "Home to the city's residents. Keeping traffic and pollution low here has a big impact on daily quality of life.",
    mapPos: { x: 60, y: 42 },
  },
  commercial: {
    icon: "🏢",
    tagline: "Shops & business hub",
    description:
      "The economic center of the city. High commuter volume makes it prone to traffic jams during peak hours.",
    mapPos: { x: 440, y: 42 },
  },
  industrial: {
    icon: "🏭",
    tagline: "Manufacturing & energy",
    description:
      "Heavy industry driving high power draw and air pollution. Planting trees helps offset emissions while power is on.",
    mapPos: { x: 60, y: 238 },
  },
  green: {
    icon: "🌳",
    tagline: "Parks & nature reserve",
    description:
      "Clean open space with minimal traffic and emissions. Acts as a buffer that helps keep city averages healthy.",
    mapPos: { x: 440, y: 238 },
  },
};

// Application state
const state = {
  city: null, // Last known /api/city payload
  history: [], // Last known /api/city/history array
  events: [], // Newest-first event log array
  lastEventTs: null, // Used for ?since=<timestamp> polling
  hasLoaded: false,
  connected: false,
  pendingActions: {}, // { [districtId]: true } while POST is in flight
  highlightedDistricts: new Set(), // Briefly flashed after success
  filter: "all", // "all" | "events" | "poweroff"
  sort: "default", // "default" | "traffic-desc" | "pollution-desc" | "power-desc" | "name-asc"
  view: "cards", // "cards" | "map"
  chartMetric: "happiness", // "happiness" | "pollution" | "traffic"
  selectedDistrictId: null, // Currently open drawer district id
  pollTimer: null,
  pollInFlight: false,
};

// DOM references
const el = {
  loadingScreen: document.getElementById("loading-screen"),
  dashboard: document.getElementById("dashboard"),
  connectionPill: document.getElementById("connection-pill"),
  connectionLabel: document.getElementById("connection-label"),
  lastUpdated: document.getElementById("last-updated"),
  connectionBanner: document.getElementById("connection-banner"),
  retryBtn: document.getElementById("retry-btn"),
  alertStrip: document.getElementById("alert-strip"),
  toastContainer: document.getElementById("toast-container"),

  // Summary
  sumHappiness: document.getElementById("summary-happiness"),
  sumHappinessBar: document.getElementById("summary-happiness-bar"),
  sumHappinessNote: document.getElementById("summary-happiness-note"),
  sumTraffic: document.getElementById("summary-traffic"),
  sumTrafficBadge: document.getElementById("summary-traffic-badge"),
  sumTrafficBar: document.getElementById("summary-traffic-bar"),
  sumPower: document.getElementById("summary-power"),
  sumPowerBadge: document.getElementById("summary-power-badge"),
  sumPowerBar: document.getElementById("summary-power-bar"),
  sumPowerNote: document.getElementById("summary-power-note"),
  sumPollution: document.getElementById("summary-pollution"),
  sumPollutionBadge: document.getElementById("summary-pollution-badge"),
  sumPollutionBar: document.getElementById("summary-pollution-bar"),

  // Districts & controls
  districtsGrid: document.getElementById("districts-grid"),
  cityMapPanel: document.getElementById("city-map-panel"),
  mapDistrictsLayer: document.getElementById("map-districts-layer"),
  sortSelect: document.getElementById("sort-select"),
  viewCardsBtn: document.getElementById("view-cards-btn"),
  viewMapBtn: document.getElementById("view-map-btn"),

  // Chart & Event Log
  trendChart: document.getElementById("trend-chart"),
  chartEmpty: document.getElementById("chart-empty"),
  eventLogList: document.getElementById("event-log-list"),
  logCount: document.getElementById("log-count"),

  // Drawer
  drawerBackdrop: document.getElementById("drawer-backdrop"),
  districtDrawer: document.getElementById("district-drawer"),
  drawerTitle: document.getElementById("drawer-title"),
  drawerSubtitle: document.getElementById("drawer-subtitle"),
  drawerBody: document.getElementById("drawer-body"),
  drawerCloseBtn: document.getElementById("drawer-close-btn"),
};

// ============================================================================
// Helpers
// ============================================================================

/** Map a 0–100 value to the required color level. */
function getLevel(value) {
  if (value >= 70) return { key: "high", label: "High", color: "#dc2626" };
  if (value >= 40) return { key: "medium", label: "Medium", color: "#eab308" };
  return { key: "low", label: "Low", color: "#16a34a" };
}

/** Escape HTML to safely render server strings. */
function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Format an elapsed duration from startedAt timestamp (e.g., "1m 08s"). */
function formatDuration(startedAt) {
  const seconds = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    return `${hrs}h ${mins % 60}m`;
  }
  if (mins > 0) return `${mins}m ${String(secs).padStart(2, "0")}s`;
  return `${secs}s`;
}

/** Format timestamp to readable local time (HH:MM:SS). */
function formatTime(ts) {
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

/** Friendly label for active event types. */
function formatEventType(type) {
  if (type === "TRAFFIC_JAM") return "Traffic Jam";
  if (type === "POWER_OUTAGE") return "Power Outage";
  return type;
}

/** Show a temporary toast message for server success or error responses. */
function showToast(message, type = "success") {
  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.setAttribute("role", type === "error" ? "alert" : "status");
  toast.innerHTML = `
    <span>${escapeHtml(message)}</span>
    <button class="toast-close" type="button" aria-label="Dismiss">&times;</button>
  `;
  toast.querySelector(".toast-close").addEventListener("click", () => toast.remove());
  el.toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 4200);
}

/** Update connection status pill and "Connection lost" banner. */
function setConnectionState(isOnline) {
  state.connected = isOnline;
  if (isOnline) {
    el.connectionPill.className = "status-pill status-online";
    el.connectionLabel.textContent = "Live";
    el.connectionBanner.classList.add("hidden");
  } else {
    el.connectionPill.className = "status-pill status-offline";
    el.connectionLabel.textContent = "Connection lost";
    el.connectionBanner.classList.remove("hidden");
  }
}

// ============================================================================
// API Calls
// ============================================================================

async function fetchJson(url) {
  const res = await fetch(url);
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data;
}

/** Poll /api/city (required), plus history and new events. */
async function pollServer() {
  if (state.pollInFlight) return;
  state.pollInFlight = true;

  try {
    // 1. Always fetch /api/city
    const cityData = await fetchJson(`${API}/api/city`);
    state.city = cityData;
    state.hasLoaded = true;
    setConnectionState(true);
    el.lastUpdated.textContent = `Last sync: ${formatTime(cityData.timestamp)}`;

    el.loadingScreen.classList.add("hidden");
    el.dashboard.classList.remove("hidden");

    // 2. Fetch history & events in parallel (non-fatal if chaos mode fails one)
    const eventsUrl =
      state.lastEventTs !== null
        ? `${API}/api/events?since=${encodeURIComponent(state.lastEventTs)}`
        : `${API}/api/events`;

    const [historyResult, eventsResult] = await Promise.allSettled([
      fetchJson(`${API}/api/city/history?limit=30`),
      fetchJson(eventsUrl),
    ]);

    if (historyResult.status === "fulfilled" && Array.isArray(historyResult.value)) {
      state.history = historyResult.value;
    }

    if (eventsResult.status === "fulfilled" && Array.isArray(eventsResult.value)) {
      const incoming = eventsResult.value;
      if (incoming.length > 0) {
        // Track highest timestamp so future polls only fetch new entries
        const maxTs = Math.max(...incoming.map((ev) => ev.timestamp));
        state.lastEventTs = state.lastEventTs === null ? maxTs : Math.max(state.lastEventTs, maxTs);

        // Deduplicate by id and keep newest first
        const existingIds = new Set(state.events.map((ev) => ev.id));
        const fresh = incoming.filter((ev) => !existingIds.has(ev.id));
        state.events = [...fresh.reverse(), ...state.events].slice(0, 80);
      } else if (state.lastEventTs === null) {
        state.lastEventTs = 0;
      }
    }

    renderAll();
  } catch (err) {
    // Keep last known data on screen, show Connection lost banner, retry automatically
    setConnectionState(false);
    if (!state.hasLoaded) {
      el.loadingScreen.querySelector(".loading-title").textContent =
        "Waiting for The Living City server…";
    }
  } finally {
    state.pollInFlight = false;
  }
}

/** Send a POST action to /api/districts/:id/action. */
async function performAction(districtId, action) {
  if (state.pendingActions[districtId]) return;

  state.pendingActions[districtId] = true;
  renderDistricts();
  renderDrawer();

  try {
    const res = await fetch(`${API}/api/districts/${encodeURIComponent(districtId)}/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      showToast(data.error || `Action failed (${res.status})`, "error");
      return;
    }

    showToast(data.message || "Action completed successfully", "success");

    // Briefly highlight the district card
    state.highlightedDistricts.add(districtId);
    setTimeout(() => {
      state.highlightedDistricts.delete(districtId);
      const card = document.querySelector(`[data-district-card="${districtId}"]`);
      if (card) card.classList.remove("flash-success");
    }, 950);

    // Refresh immediately so the UI feels instant
    await pollServer();
  } catch {
    setConnectionState(false);
    showToast("Could not reach the server. Please check that it is running.", "error");
  } finally {
    delete state.pendingActions[districtId];
    renderDistricts();
    renderDrawer();
  }
}

// ============================================================================
// Rendering
// ============================================================================

function renderAll() {
  if (!state.city) return;
  renderAlerts();
  renderSummary();
  renderDistricts();
  renderMap();
  renderChart();
  renderEventLog();
  renderDrawer();
}

/** Active event alert strip above summary. */
function renderAlerts() {
  const active = state.city.districts.filter((d) => d.activeEvent);
  if (active.length === 0) {
    el.alertStrip.classList.add("hidden");
    el.alertStrip.innerHTML = "";
    return;
  }

  el.alertStrip.classList.remove("hidden");
  el.alertStrip.innerHTML = active
    .map((d) => {
      const ev = d.activeEvent;
      const isOutage = ev.type === "POWER_OUTAGE";
      const fixLabel = isOutage ? "Restore power" : "Add bus route";
      const fixAction = isOutage ? "toggle_power" : "add_bus";
      return `
        <div class="alert-item ${isOutage ? "alert-outage" : ""}">
          <div class="alert-item-left">
            <span class="alert-pulse" aria-hidden="true"></span>
            <span>
              <strong>${escapeHtml(formatEventType(ev.type))}</strong> in <strong>${escapeHtml(d.name)}</strong>
            </span>
            <span class="alert-duration mono" data-started-at="${ev.startedAt}">
              Active ${formatDuration(ev.startedAt)}
            </span>
          </div>
          <button
            type="button"
            class="alert-action-link"
            data-quick-district="${escapeHtml(d.id)}"
            data-quick-action="${fixAction}"
            ${state.pendingActions[d.id] ? "disabled" : ""}
          >${fixLabel}</button>
        </div>
      `;
    })
    .join("");
}

/** City summary KPI cards. */
function renderSummary() {
  const { avgTraffic, avgPower, avgPollution, happiness } = state.city.summary;

  // Happiness (higher is better, so color scale is inverted for the bar)
  el.sumHappiness.textContent = happiness;
  el.sumHappinessBar.style.width = `${happiness}%`;
  if (happiness >= 70) {
    el.sumHappinessBar.style.backgroundColor = "#22c55e";
    el.sumHappinessNote.textContent = "Thriving — residents are happy";
  } else if (happiness >= 40) {
    el.sumHappinessBar.style.backgroundColor = "#eab308";
    el.sumHappinessNote.textContent = "Moderate — watch traffic & air quality";
  } else {
    el.sumHappinessBar.style.backgroundColor = "#ef4444";
    el.sumHappinessNote.textContent = "Critical — resolve active incidents";
  }

  // Average Traffic
  const trafficLvl = getLevel(avgTraffic);
  el.sumTraffic.textContent = avgTraffic;
  el.sumTrafficBadge.textContent = trafficLvl.label;
  el.sumTrafficBadge.className = `level-badge level-${trafficLvl.key}`;
  el.sumTrafficBar.style.width = `${avgTraffic}%`;
  el.sumTrafficBar.style.backgroundColor = trafficLvl.color;

  // Average Power
  const powerLvl = getLevel(avgPower);
  const powerOffCount = state.city.districts.filter((d) => !d.powerOn).length;
  el.sumPower.textContent = avgPower;
  el.sumPowerBadge.textContent = powerLvl.label;
  el.sumPowerBadge.className = `level-badge level-${powerLvl.key}`;
  el.sumPowerBar.style.width = `${avgPower}%`;
  el.sumPowerBar.style.backgroundColor = powerLvl.color;
  el.sumPowerNote.textContent =
    powerOffCount > 0
      ? `${powerOffCount} district${powerOffCount > 1 ? "s" : ""} currently powered off`
      : "All 4 districts powered on";

  // Average Pollution
  const pollLvl = getLevel(avgPollution);
  el.sumPollution.textContent = avgPollution;
  el.sumPollutionBadge.textContent = pollLvl.label;
  el.sumPollutionBadge.className = `level-badge level-${pollLvl.key}`;
  el.sumPollutionBar.style.width = `${avgPollution}%`;
  el.sumPollutionBar.style.backgroundColor = pollLvl.color;
}

/** Return districts filtered and sorted according to UI controls. */
function getVisibleDistricts() {
  let list = [...state.city.districts];

  if (state.filter === "events") {
    list = list.filter((d) => Boolean(d.activeEvent));
  } else if (state.filter === "poweroff") {
    list = list.filter((d) => !d.powerOn);
  }

  switch (state.sort) {
    case "traffic-desc":
      list.sort((a, b) => b.traffic - a.traffic);
      break;
    case "pollution-desc":
      list.sort((a, b) => b.pollution - a.pollution);
      break;
    case "power-desc":
      list.sort((a, b) => b.power - a.power);
      break;
    case "name-asc":
      list.sort((a, b) => a.name.localeCompare(b.name));
      break;
    default:
      break;
  }

  return list;
}

function renderMetricRow(label, value) {
  const lvl = getLevel(value);
  return `
    <div class="metric-row">
      <div class="metric-header">
        <span class="metric-name">${label}</span>
        <span class="metric-val-group">
          <span class="metric-val mono">${value}</span>
          <span class="level-badge level-${lvl.key}">${lvl.label}</span>
        </span>
      </div>
      <div class="metric-track">
        <div class="metric-fill" style="width:${value}%; background-color:${lvl.color};"></div>
      </div>
    </div>
  `;
}

/** Render the district cards grid. */
function renderDistricts() {
  if (!state.city) return;
  const visible = getVisibleDistricts();

  if (visible.length === 0) {
    el.districtsGrid.innerHTML = `
      <div class="empty-filter-state">
        No districts match this filter right now. Try switching back to <strong>All</strong>.
      </div>
    `;
    return;
  }

  el.districtsGrid.innerHTML = visible
    .map((d) => {
      const meta = DISTRICT_META[d.id] || { icon: "🏙️", tagline: "City district" };
      const busy = Boolean(state.pendingActions[d.id]);
      const flashed = state.highlightedDistricts.has(d.id);
      const isOutage = d.activeEvent?.type === "POWER_OUTAGE";
      const classes = [
        "district-card",
        !d.powerOn ? "is-power-off" : "",
        d.activeEvent ? (isOutage ? "has-outage" : "has-event") : "",
        flashed ? "flash-success" : "",
      ]
        .filter(Boolean)
        .join(" ");

      const eventBanner = d.activeEvent
        ? `
          <div class="district-event-badge ${isOutage ? "is-outage" : ""}">
            <span>${isOutage ? "⚡" : "🚦"} ${escapeHtml(formatEventType(d.activeEvent.type))}</span>
            <span class="mono" data-started-at="${d.activeEvent.startedAt}">${formatDuration(d.activeEvent.startedAt)}</span>
          </div>
        `
        : "";

      return `
        <article class="${classes}" data-district-card="${escapeHtml(d.id)}">
          <div class="card-header" data-open-drawer="${escapeHtml(d.id)}">
            <div class="card-title-group">
              <div class="district-icon-box" aria-hidden="true">${meta.icon}</div>
              <div>
                <h3 class="district-name">${escapeHtml(d.name)}</h3>
                <div class="district-meta">${escapeHtml(meta.tagline)}</div>
              </div>
            </div>
            <span class="power-pill ${d.powerOn ? "power-pill-on" : "power-pill-off"}">
              ${d.powerOn ? "Power On" : "Power Off"}
            </span>
          </div>

          ${eventBanner}

          <div class="metrics-list" data-open-drawer="${escapeHtml(d.id)}">
            ${renderMetricRow("Traffic", d.traffic)}
            ${renderMetricRow("Power", d.power)}
            ${renderMetricRow("Pollution", d.pollution)}
          </div>

          <div class="card-inspect-hint">
            <span>${d.powerOn ? "All systems online" : "Dark mode — grid offline"}</span>
            <button type="button" class="inspect-link" data-open-drawer="${escapeHtml(d.id)}">Details →</button>
          </div>

          <div class="card-actions">
            <button
              type="button"
              class="btn btn-action ${busy ? "is-busy" : ""}"
              data-district-id="${escapeHtml(d.id)}"
              data-action="add_bus"
              ${busy ? "disabled" : ""}
              title="Reduce traffic by 20 and clear traffic jams"
            >
              <span class="btn-emoji" aria-hidden="true">🚌</span>
              <span>${busy ? "Working…" : "Add Bus"}</span>
            </button>

            <button
              type="button"
              class="btn btn-action ${!d.powerOn ? "btn-hint-off" : ""} ${busy ? "is-busy" : ""}"
              data-district-id="${escapeHtml(d.id)}"
              data-action="plant_trees"
              ${busy ? "disabled" : ""}
              title="${d.powerOn ? "Reduce pollution by 15" : "Requires power (server returns error)"}"
            >
              <span class="btn-emoji" aria-hidden="true">🌱</span>
              <span>${busy ? "Working…" : "Plant Trees"}</span>
            </button>

            <button
              type="button"
              class="btn btn-action btn-power-toggle ${busy ? "is-busy" : ""}"
              data-district-id="${escapeHtml(d.id)}"
              data-action="toggle_power"
              ${busy ? "disabled" : ""}
              title="${d.powerOn ? "Turn district power off" : "Turn district power on"}"
            >
              <span class="btn-emoji" aria-hidden="true">${d.powerOn ? "🔌" : "⚡"}</span>
              <span>${busy ? "Working…" : d.powerOn ? "Power Off" : "Power On"}</span>
            </button>
          </div>
        </article>
      `;
    })
    .join("");
}

/** Render the interactive SVG city map. */
function renderMap() {
  if (!state.city) return;
  const layer = el.mapDistrictsLayer;
  layer.innerHTML = state.city.districts
    .map((d) => {
      const meta = DISTRICT_META[d.id] || { icon: "🏙️", mapPos: { x: 60, y: 42 } };
      const { x, y } = meta.mapPos;
      const w = 260;
      const h = 160;
      const isOff = !d.powerOn;
      const hasEv = Boolean(d.activeEvent);
      const stroke = hasEv ? (d.activeEvent.type === "POWER_OUTAGE" ? "#ef4444" : "#f59e0b") : isOff ? "#475569" : "#cbd5e1";
      const bg = isOff ? "#1e293b" : "#ffffff";
      const ink = isOff ? "#f8fafc" : "#0f172a";
      const sub = isOff ? "#94a3b8" : "#64748b";

      const tCol = getLevel(d.traffic).color;
      const pCol = getLevel(d.power).color;
      const aCol = getLevel(d.pollution).color;

      const eventTag = hasEv
        ? `<g transform="translate(${x + w - 102}, ${y + 12})">
             <rect width="90" height="20" rx="10" fill="${d.activeEvent.type === "POWER_OUTAGE" ? "#fee2e2" : "#fef3c7"}" />
             <text x="45" y="13.5" text-anchor="middle" font-size="9.5" font-weight="700" fill="${d.activeEvent.type === "POWER_OUTAGE" ? "#991b1b" : "#92400e"}">${d.activeEvent.type === "POWER_OUTAGE" ? "OUTAGE" : "TRAFFIC JAM"}</text>
           </g>`
        : `<text x="${x + w - 14}" y="${y + 26}" text-anchor="end" font-size="10" font-weight="700" fill="${isOff ? "#94a3b8" : "#16a34a"}">${isOff ? "OFFLINE" : "ONLINE"}</text>`;

      return `
        <g class="map-node" data-open-drawer="${escapeHtml(d.id)}" role="button" tabindex="0" aria-label="Open ${escapeHtml(d.name)} details">
          <rect class="map-node-card" x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${bg}" stroke="${stroke}" stroke-width="${hasEv ? 2.5 : 1.5}" />
          <text x="${x + 16}" y="${y + 30}" font-size="20">${meta.icon}</text>
          <text x="${x + 46}" y="${y + 27}" font-size="14" font-weight="700" fill="${ink}">${escapeHtml(d.name)}</text>
          <text x="${x + 46}" y="${y + 42}" font-size="10" fill="${sub}">${escapeHtml(meta.tagline)}</text>
          ${eventTag}

          <!-- Mini telemetry bars -->
          <text x="${x + 16}" y="${y + 72}" font-size="10.5" fill="${sub}">Traffic</text>
          <text x="${x + w - 16}" y="${y + 72}" text-anchor="end" font-size="11" font-weight="700" fill="${ink}" font-family="JetBrains Mono, monospace">${d.traffic}</text>
          <rect x="${x + 16}" y="${y + 78}" width="${w - 32}" height="7" rx="3.5" fill="${isOff ? "#334155" : "#e2e8f0"}" />
          <rect x="${x + 16}" y="${y + 78}" width="${Math.max(4, ((w - 32) * d.traffic) / 100)}" height="7" rx="3.5" fill="${tCol}" />

          <text x="${x + 16}" y="${y + 104}" font-size="10.5" fill="${sub}">Power</text>
          <text x="${x + w - 16}" y="${y + 104}" text-anchor="end" font-size="11" font-weight="700" fill="${ink}" font-family="JetBrains Mono, monospace">${d.power}</text>
          <rect x="${x + 16}" y="${y + 110}" width="${w - 32}" height="7" rx="3.5" fill="${isOff ? "#334155" : "#e2e8f0"}" />
          <rect x="${x + 16}" y="${y + 110}" width="${d.power > 0 ? Math.max(4, ((w - 32) * d.power) / 100) : 0}" height="7" rx="3.5" fill="${pCol}" />

          <text x="${x + 16}" y="${y + 136}" font-size="10.5" fill="${sub}">Pollution</text>
          <text x="${x + w - 16}" y="${y + 136}" text-anchor="end" font-size="11" font-weight="700" fill="${ink}" font-family="JetBrains Mono, monospace">${d.pollution}</text>
          <rect x="${x + 16}" y="${y + 142}" width="${w - 32}" height="7" rx="3.5" fill="${isOff ? "#334155" : "#e2e8f0"}" />
          <rect x="${x + 16}" y="${y + 142}" width="${Math.max(4, ((w - 32) * d.pollution) / 100)}" height="7" rx="3.5" fill="${aCol}" />
        </g>
      `;
    })
    .join("");
}

/** Render the SVG line chart from /api/city/history. */
function renderChart() {
  const data = state.history;
  if (!data || data.length < 2) {
    el.trendChart.classList.add("hidden");
    el.chartEmpty.classList.remove("hidden");
    return;
  }

  el.trendChart.classList.remove("hidden");
  el.chartEmpty.classList.add("hidden");

  const keyMap = {
    happiness: { field: "happiness", color: "#0284c7", fill: "rgba(2,132,199,0.12)", label: "Happiness" },
    pollution: { field: "avgPollution", color: "#dc2626", fill: "rgba(220,38,38,0.12)", label: "Avg Pollution" },
    traffic: { field: "avgTraffic", color: "#d97706", fill: "rgba(217,119,6,0.12)", label: "Avg Traffic" },
  };
  const cfg = keyMap[state.chartMetric];

  const W = 420;
  const H = 185;
  const pad = { top: 18, right: 16, bottom: 26, left: 32 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const points = data.map((entry, idx) => {
    const x = pad.left + (idx / (data.length - 1)) * plotW;
    const val = Math.max(0, Math.min(100, entry[cfg.field] ?? 0));
    const y = pad.top + plotH - (val / 100) * plotH;
    return { x, y, val, ts: entry.timestamp };
  });

  const linePath = points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`;

  const gridLines = [0, 25, 50, 75, 100]
    .map((tick) => {
      const y = pad.top + plotH - (tick / 100) * plotH;
      return `
        <line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="#e2e8f0" stroke-dasharray="${tick === 0 ? "" : "3 3"}" />
        <text x="${pad.left - 6}" y="${y + 3.5}" text-anchor="end" font-size="9.5" fill="#64748b" font-family="JetBrains Mono, monospace">${tick}</text>
      `;
    })
    .join("");

  const last = points[points.length - 1];
  const firstLabel = formatTime(points[0].ts);
  const lastLabel = formatTime(last.ts);

  el.trendChart.innerHTML = `
    ${gridLines}
    <path d="${areaPath}" fill="${cfg.fill}" />
    <path d="${linePath}" fill="none" stroke="${cfg.color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />
    <circle cx="${last.x}" cy="${last.y}" r="4.5" fill="${cfg.color}" stroke="#ffffff" stroke-width="2" />
    <text x="${pad.left}" y="${H - 7}" font-size="9.5" fill="#64748b" font-family="JetBrains Mono, monospace">${firstLabel}</text>
    <text x="${W - pad.right}" y="${H - 7}" text-anchor="end" font-size="9.5" fill="#64748b" font-family="JetBrains Mono, monospace">${lastLabel}</text>
    <text x="${W - pad.right}" y="12" text-anchor="end" font-size="10" font-weight="700" fill="${cfg.color}">${cfg.label}: ${last.val}</text>
  `;
}

/** Render the event log (newest first, styled by type). */
function renderEventLog() {
  el.logCount.textContent = state.events.length;

  if (state.events.length === 0) {
    el.eventLogList.innerHTML = `<li class="log-empty">No events recorded yet. Actions and city incidents will appear here.</li>`;
    return;
  }

  el.eventLogList.innerHTML = state.events
    .map(
      (ev) => `
      <li class="log-item log-item-${escapeHtml(ev.type)}">
        <div class="log-top">
          <span class="log-type">${escapeHtml(ev.type)}</span>
          <span class="log-time mono">${formatTime(ev.timestamp)}</span>
        </div>
        <div class="log-message">${escapeHtml(ev.message)}</div>
      </li>
    `
    )
    .join("");
}

/** Render the slide-over district detail drawer. */
function renderDrawer() {
  if (!state.selectedDistrictId || !state.city) {
    el.districtDrawer.classList.add("hidden");
    el.drawerBackdrop.classList.add("hidden");
    return;
  }

  const d = state.city.districts.find((item) => item.id === state.selectedDistrictId);
  if (!d) return;

  const meta = DISTRICT_META[d.id] || { icon: "🏙️", tagline: "", description: "" };
  const busy = Boolean(state.pendingActions[d.id]);

  el.districtDrawer.classList.remove("hidden");
  el.drawerBackdrop.classList.remove("hidden");
  el.drawerTitle.textContent = `${meta.icon} ${d.name}`;
  el.drawerSubtitle.textContent = d.powerOn ? "Online · Grid connected" : "Offline · Power disconnected";

  const eventBlock = d.activeEvent
    ? `
      <div class="district-event-badge ${d.activeEvent.type === "POWER_OUTAGE" ? "is-outage" : ""}">
        <span>${d.activeEvent.type === "POWER_OUTAGE" ? "⚡" : "🚦"} ${escapeHtml(formatEventType(d.activeEvent.type))}</span>
        <span class="mono" data-started-at="${d.activeEvent.startedAt}">Active ${formatDuration(d.activeEvent.startedAt)}</span>
      </div>
    `
    : `<p class="drawer-desc">No active incidents in this district.</p>`;

  el.drawerBody.innerHTML = `
    <p class="drawer-desc">${escapeHtml(meta.description)}</p>

    <div>
      <h3 class="drawer-section-title">Active Event Status</h3>
      ${eventBlock}
    </div>

    <div>
      <h3 class="drawer-section-title">Live Telemetry</h3>
      <div class="drawer-stat-box">
        ${renderMetricRow("Traffic", d.traffic)}
        ${renderMetricRow("Power", d.power)}
        ${renderMetricRow("Pollution", d.pollution)}
      </div>
    </div>

    <div>
      <h3 class="drawer-section-title">District Controls</h3>
      <div class="drawer-actions">
        <button type="button" class="btn" data-district-id="${escapeHtml(d.id)}" data-action="add_bus" ${busy ? "disabled" : ""}>
          <span>🚌 Add Bus Route</span>
          <span class="mono">Traffic −20</span>
        </button>
        <button type="button" class="btn" data-district-id="${escapeHtml(d.id)}" data-action="plant_trees" ${busy ? "disabled" : ""}>
          <span>🌱 Plant Trees</span>
          <span class="mono">${d.powerOn ? "Pollution −15" : "Needs power"}</span>
        </button>
        <button type="button" class="btn" data-district-id="${escapeHtml(d.id)}" data-action="toggle_power" ${busy ? "disabled" : ""}>
          <span>${d.powerOn ? "🔌 Turn Power Off" : "⚡ Turn Power On"}</span>
          <span class="mono">${d.powerOn ? "Shutdown" : "Restore"}</span>
        </button>
      </div>
    </div>
  `;
}

// Tick active event duration counters every second without waiting for a poll
function updateLiveTimers() {
  document.querySelectorAll("[data-started-at]").forEach((node) => {
    const startedAt = Number(node.getAttribute("data-started-at"));
    if (Number.isFinite(startedAt)) {
      const prefix = node.classList.contains("alert-duration") || node.closest(".drawer-body") ? "Active " : "";
      node.textContent = `${prefix}${formatDuration(startedAt)}`;
    }
  });
}

// ============================================================================
// Event Listeners
// ============================================================================

// Delegate clicks inside main dashboard & drawer
document.addEventListener("click", (e) => {
  // Action buttons on district cards or drawer
  const actionBtn = e.target.closest("[data-action][data-district-id]");
  if (actionBtn) {
    performAction(actionBtn.dataset.districtId, actionBtn.dataset.action);
    return;
  }

  // Quick fix button inside alert strip
  const quickBtn = e.target.closest("[data-quick-action][data-quick-district]");
  if (quickBtn) {
    performAction(quickBtn.dataset.quickDistrict, quickBtn.dataset.quickAction);
    return;
  }

  // Open district detail drawer
  const openTrigger = e.target.closest("[data-open-drawer]");
  if (openTrigger) {
    state.selectedDistrictId = openTrigger.dataset.openDrawer;
    renderDrawer();
    return;
  }

  // Filter chips
  const filterChip = e.target.closest("[data-filter]");
  if (filterChip) {
    state.filter = filterChip.dataset.filter;
    document.querySelectorAll("[data-filter]").forEach((c) => {
      c.classList.toggle("active", c.dataset.filter === state.filter);
    });
    renderDistricts();
    return;
  }

  // Chart metric tabs
  const chartTab = e.target.closest("[data-metric]");
  if (chartTab) {
    state.chartMetric = chartTab.dataset.metric;
    document.querySelectorAll("[data-metric]").forEach((t) => {
      t.classList.toggle("active", t.dataset.metric === state.chartMetric);
    });
    renderChart();
    return;
  }
});

// Sort select
el.sortSelect.addEventListener("change", (e) => {
  state.sort = e.target.value;
  renderDistricts();
});

// Cards vs Map toggle
el.viewCardsBtn.addEventListener("click", () => {
  state.view = "cards";
  el.viewCardsBtn.classList.add("active");
  el.viewMapBtn.classList.remove("active");
  el.districtsGrid.classList.remove("hidden");
  el.cityMapPanel.classList.add("hidden");
});

el.viewMapBtn.addEventListener("click", () => {
  state.view = "map";
  el.viewMapBtn.classList.add("active");
  el.viewCardsBtn.classList.remove("active");
  el.districtsGrid.classList.add("hidden");
  el.cityMapPanel.classList.remove("hidden");
  renderMap();
});

// Close drawer
function closeDrawer() {
  state.selectedDistrictId = null;
  renderDrawer();
}

el.drawerCloseBtn.addEventListener("click", closeDrawer);
el.drawerBackdrop.addEventListener("click", closeDrawer);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && state.selectedDistrictId) closeDrawer();
});

// Retry button on Connection Lost banner
el.retryBtn.addEventListener("click", () => {
  pollServer();
});

// ============================================================================
// Startup
// ============================================================================
pollServer();
state.pollTimer = setInterval(pollServer, POLL_INTERVAL_MS);
setInterval(updateLiveTimers, 1000);
