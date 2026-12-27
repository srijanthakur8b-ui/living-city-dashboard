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
    mapPos: { x: 46, y: 34 },
  },
  commercial: {
    icon: "🏢",
    tagline: "Shops & business hub",
    description:
      "The economic center of the city. High commuter volume makes it prone to traffic jams during peak hours.",
    mapPos: { x: 464, y: 34 },
  },
  industrial: {
    icon: "🏭",
    tagline: "Manufacturing & energy",
    description:
      "Heavy industry driving high power draw and air pollution. Planting trees helps offset emissions while power is on.",
    mapPos: { x: 46, y: 256 },
  },
  green: {
    icon: "🌳",
    tagline: "Parks & nature reserve",
    description:
      "Clean open space with minimal traffic and emissions. Acts as a buffer that helps keep city averages healthy.",
    mapPos: { x: 464, y: 256 },
  },
};

const CHART_SERIES = {
  happiness: { field: "happiness", color: "#0284c7", fill: "rgba(2,132,199,0.14)", label: "Happiness" },
  pollution: { field: "avgPollution", color: "#dc2626", fill: "rgba(220,38,38,0.14)", label: "Pollution" },
  traffic: { field: "avgTraffic", color: "#d97706", fill: "rgba(217,119,6,0.14)", label: "Traffic" },
  power: { field: "avgPower", color: "#16a34a", fill: "rgba(22,163,74,0.14)", label: "Power" },
};

// Application state
const state = {
  city: null, // Last known /api/city payload
  prevSummary: null, // Previous poll summary for ↑/↓ trend arrows
  prevDistricts: {}, // { [id]: { traffic, power, pollution } }
  history: [], // Last known /api/city/history array
  historyLimit: 50, // 20 | 50 | 100
  events: [], // Newest-first event log array
  logFilter: "ALL", // "ALL" | "EVENT" | "ACTION" | "RESOLVED"
  lastEventTs: null, // Used for ?since=<timestamp> polling
  knownActiveEventIds: new Set(), // Tracks already-seen events for sound alerts
  hasLoaded: false,
  connected: false,
  pendingActions: {}, // { [districtId]: true } while POST is in flight
  highlightedDistricts: new Set(), // Briefly flashed after success
  filter: "all", // "all" | "events" | "poweroff"
  sort: "default", // "default" | "traffic-desc" | "pollution-desc" | "power-desc" | "name-asc"
  view: "cards", // "cards" | "map"
  chartMetric: "happiness", // "happiness" | "pollution" | "traffic" | "power" | "compare"
  chartHoverIndex: null,
  selectedDistrictId: null, // Currently open drawer district id
  theme: loadSetting("living-city-theme", "light"),
  soundEnabled: loadSetting("living-city-sound", "false") === "true",
  pollTimer: null,
  pollInFlight: false,
  audioCtx: null,
};

// Moving vehicles state for the animated SVG map loop
const mapVehicles = [
  // Top horizontal road (y=128)
  { id: "v0", axis: "x", y: 123, dir: 1, pos: 0.1, isBus: true, color: "#0284c7", minTraffic: 0 },
  { id: "v1", axis: "x", y: 133, dir: -1, pos: 0.72, isBus: false, color: "#f97316", minTraffic: 0 },
  { id: "v2", axis: "x", y: 123, dir: 1, pos: 0.56, isBus: false, color: "#e11d48", minTraffic: 38 },
  // Bottom horizontal road (y=342)
  { id: "v3", axis: "x", y: 337, dir: 1, pos: 0.3, isBus: false, color: "#14b8a6", minTraffic: 0 },
  { id: "v4", axis: "x", y: 347, dir: -1, pos: 0.85, isBus: true, color: "#eab308", minTraffic: 25 },
  { id: "v5", axis: "x", y: 337, dir: 1, pos: 0.82, isBus: false, color: "#64748b", minTraffic: 58 },
  // Left vertical road (x=190)
  { id: "v6", axis: "y", x: 185, dir: 1, pos: 0.25, isBus: false, color: "#ef4444", minTraffic: 0 },
  { id: "v7", axis: "y", x: 195, dir: -1, pos: 0.65, isBus: true, color: "#0ea5e9", minTraffic: 45 },
  // Right vertical road (x=610)
  { id: "v8", axis: "y", x: 605, dir: 1, pos: 0.5, isBus: false, color: "#f59e0b", minTraffic: 0 },
  { id: "v9", axis: "y", x: 615, dir: -1, pos: 0.15, isBus: false, color: "#22c55e", minTraffic: 55 },
];
let lastFrameTs = performance.now();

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

  // Header controls
  soundToggleBtn: document.getElementById("sound-toggle-btn"),
  soundIcon: document.getElementById("sound-icon"),
  soundLabel: document.getElementById("sound-label"),
  themeToggleBtn: document.getElementById("theme-toggle-btn"),
  themeIcon: document.getElementById("theme-icon"),
  themeLabel: document.getElementById("theme-label"),
  resetCityBtn: document.getElementById("reset-city-btn"),

  // Summary
  sumHappiness: document.getElementById("summary-happiness"),
  sumHappinessTrend: document.getElementById("summary-happiness-trend"),
  sumHappinessBar: document.getElementById("summary-happiness-bar"),
  sumHappinessNote: document.getElementById("summary-happiness-note"),
  sumTraffic: document.getElementById("summary-traffic"),
  sumTrafficTrend: document.getElementById("summary-traffic-trend"),
  sumTrafficBadge: document.getElementById("summary-traffic-badge"),
  sumTrafficBar: document.getElementById("summary-traffic-bar"),
  sumPower: document.getElementById("summary-power"),
  sumPowerTrend: document.getElementById("summary-power-trend"),
  sumPowerBadge: document.getElementById("summary-power-badge"),
  sumPowerBar: document.getElementById("summary-power-bar"),
  sumPowerNote: document.getElementById("summary-power-note"),
  sumPollution: document.getElementById("summary-pollution"),
  sumPollutionTrend: document.getElementById("summary-pollution-trend"),
  sumPollutionBadge: document.getElementById("summary-pollution-badge"),
  sumPollutionBar: document.getElementById("summary-pollution-bar"),

  // Districts & controls
  districtsGrid: document.getElementById("districts-grid"),
  cityMapPanel: document.getElementById("city-map-panel"),
  mapDistrictsLayer: document.getElementById("map-districts-layer"),
  mapTrafficLayer: document.getElementById("map-traffic-layer"),
  mapTrafficCaption: document.getElementById("map-traffic-caption"),
  sortSelect: document.getElementById("sort-select"),
  viewCardsBtn: document.getElementById("view-cards-btn"),
  viewMapBtn: document.getElementById("view-map-btn"),

  // Chart & Event Log
  trendChart: document.getElementById("trend-chart"),
  chartTooltip: document.getElementById("chart-tooltip"),
  chartEmpty: document.getElementById("chart-empty"),
  chartCompareLegend: document.getElementById("chart-compare-legend"),
  historyLimitSelect: document.getElementById("history-limit-select"),
  eventLogList: document.getElementById("event-log-list"),
  logCount: document.getElementById("log-count"),

  // Drawer
  drawerBackdrop: document.getElementById("drawer-backdrop"),
  districtDrawer: document.getElementById("district-drawer"),
  drawerTitle: document.getElementById("drawer-title"),
  drawerSubtitle: document.getElementById("drawer-subtitle"),
  drawerBody: document.getElementById("drawer-body"),
  drawerCloseBtn: document.getElementById("drawer-close-btn"),

  // Reset modal
  resetModalBackdrop: document.getElementById("reset-modal-backdrop"),
  resetCancelBtn: document.getElementById("reset-cancel-btn"),
  resetConfirmBtn: document.getElementById("reset-confirm-btn"),
};

// ============================================================================
// Helpers & Settings
// ============================================================================

function loadSetting(key, fallback) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function saveSetting(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors (private mode, etc.)
  }
}

function applyTheme(theme) {
  state.theme = theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", state.theme);
  const isDark = state.theme === "dark";
  el.themeToggleBtn.setAttribute("aria-pressed", String(isDark));
  el.themeIcon.textContent = isDark ? "☀️" : "🌙";
  el.themeLabel.textContent = isDark ? "Light Mode" : "Dark Mode";
  saveSetting("living-city-theme", state.theme);
  if (state.city) renderMap();
}

function applySoundUI() {
  el.soundToggleBtn.setAttribute("aria-pressed", String(state.soundEnabled));
  el.soundIcon.textContent = state.soundEnabled ? "🔔" : "🔇";
  el.soundLabel.textContent = state.soundEnabled ? "Sound On" : "Sound Off";
  saveSetting("living-city-sound", String(state.soundEnabled));
}

/** Play a subtle alert chime via Web Audio API when a new incident occurs. */
function playAlertChime(isOutage = false) {
  if (!state.soundEnabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!state.audioCtx) state.audioCtx = new AudioCtx();
    const ctx = state.audioCtx;
    if (ctx.state === "suspended") ctx.resume();

    const now = ctx.currentTime;
    const freqs = isOutage ? [520, 390] : [660, 780];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.09, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.25);
    });
  } catch {
    // Audio playback silently ignored if blocked
  }
}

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

/** Compute HTML for a semantic ↑ / ↓ trend indicator. */
function renderTrendArrow(current, previous, higherIsBetter = false) {
  if (previous === undefined || previous === null) return "";
  const diff = current - previous;
  if (diff === 0) return `<span class="trend-arrow trend-neutral" title="Unchanged">—</span>`;
  const arrow = diff > 0 ? "↑" : "↓";
  const isGood = higherIsBetter ? diff > 0 : diff < 0;
  const cls = isGood ? "trend-good" : "trend-bad";
  const sign = diff > 0 ? "+" : "";
  return `<span class="trend-arrow ${cls}" title="${sign}${diff} since last poll">${arrow}</span>`;
}

/** Update an existing summary trend arrow span in place without replacing its node. */
function updateTrendElement(node, current, previous, higherIsBetter = false) {
  if (!node) return;
  if (previous === undefined || previous === null) {
    node.className = "trend-arrow";
    node.textContent = "";
    node.removeAttribute("title");
    return;
  }
  const diff = current - previous;
  if (diff === 0) {
    node.className = "trend-arrow trend-neutral";
    node.textContent = "—";
    node.title = "Unchanged";
    return;
  }
  const isGood = higherIsBetter ? diff > 0 : diff < 0;
  node.className = `trend-arrow ${isGood ? "trend-good" : "trend-bad"}`;
  node.textContent = diff > 0 ? "↑" : "↓";
  node.title = `${diff > 0 ? "+" : ""}${diff} since last poll`;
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

async function fetchJson(url, options) {
  const res = await fetch(url, options);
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
    const cityData = await fetchJson(`${API}/api/city`);

    // Save previous values for ↑/↓ trend arrows
    if (state.city) {
      state.prevSummary = { ...state.city.summary };
      const map = {};
      state.city.districts.forEach((d) => {
        map[d.id] = { traffic: d.traffic, power: d.power, pollution: d.pollution };
      });
      state.prevDistricts = map;
    }

    // Detect brand new active incidents for optional sound chime
    const currentActiveIds = new Set();
    let newIncidentOutage = null;
    cityData.districts.forEach((d) => {
      if (d.activeEvent) {
        currentActiveIds.add(d.activeEvent.id);
        if (state.hasLoaded && !state.knownActiveEventIds.has(d.activeEvent.id)) {
          newIncidentOutage = d.activeEvent.type === "POWER_OUTAGE";
        }
      }
    });
    state.knownActiveEventIds = currentActiveIds;
    if (newIncidentOutage !== null) {
      playAlertChime(newIncidentOutage);
    }

    state.city = cityData;
    state.hasLoaded = true;
    setConnectionState(true);
    el.lastUpdated.textContent = `Last sync: ${formatTime(cityData.timestamp)}`;

    el.loadingScreen.classList.add("hidden");
    el.dashboard.classList.remove("hidden");

    // Fetch history & new events in parallel (non-fatal if chaos mode fails one)
    const eventsUrl =
      state.lastEventTs !== null
        ? `${API}/api/events?since=${encodeURIComponent(state.lastEventTs)}`
        : `${API}/api/events`;

    const [historyResult, eventsResult] = await Promise.allSettled([
      fetchJson(`${API}/api/city/history?limit=${state.historyLimit}`),
      fetchJson(eventsUrl),
    ]);

    if (historyResult.status === "fulfilled" && Array.isArray(historyResult.value)) {
      state.history = historyResult.value;
    }

    if (eventsResult.status === "fulfilled" && Array.isArray(eventsResult.value)) {
      const incoming = eventsResult.value;
      if (incoming.length > 0) {
        const maxTs = Math.max(...incoming.map((ev) => ev.timestamp));
        state.lastEventTs = state.lastEventTs === null ? maxTs : Math.max(state.lastEventTs, maxTs);

        const existingIds = new Set(state.events.map((ev) => ev.id));
        const fresh = incoming.filter((ev) => !existingIds.has(ev.id));
        state.events = [...fresh.reverse(), ...state.events].slice(0, 120);
      } else if (state.lastEventTs === null) {
        state.lastEventTs = 0;
      }
    }

    renderAll();
  } catch {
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

/** Call POST /api/reset to restart the simulation cleanly. */
async function resetCitySimulation() {
  el.resetConfirmBtn.disabled = true;
  el.resetConfirmBtn.textContent = "Resetting…";
  try {
    const data = await fetchJson(`${API}/api/reset`, { method: "POST" });
    state.prevSummary = null;
    state.prevDistricts = {};
    state.history = [];
    state.events = [];
    state.lastEventTs = null;
    state.knownActiveEventIds.clear();
    state.chartHoverIndex = null;
    closeResetModal();
    showToast(data.message || "Simulation reset", "success");
    await pollServer();
  } catch (err) {
    showToast(err.message || "Could not reset simulation", "error");
  } finally {
    el.resetConfirmBtn.disabled = false;
    el.resetConfirmBtn.textContent = "Yes, Reset City";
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

/** City summary KPI cards with ↑ / ↓ trend arrows. */
function renderSummary() {
  const { avgTraffic, avgPower, avgPollution, happiness } = state.city.summary;
  const prev = state.prevSummary;

  el.sumHappiness.textContent = happiness;
  updateTrendElement(el.sumHappinessTrend, happiness, prev?.happiness, true);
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

  // Average Traffic (lower is better)
  const trafficLvl = getLevel(avgTraffic);
  el.sumTraffic.textContent = avgTraffic;
  updateTrendElement(el.sumTrafficTrend, avgTraffic, prev?.avgTraffic, false);
  el.sumTrafficBadge.textContent = trafficLvl.label;
  el.sumTrafficBadge.className = `level-badge level-${trafficLvl.key}`;
  el.sumTrafficBar.style.width = `${avgTraffic}%`;
  el.sumTrafficBar.style.backgroundColor = trafficLvl.color;

  // Average Power (higher is better)
  const powerLvl = getLevel(avgPower);
  const powerOffCount = state.city.districts.filter((d) => !d.powerOn).length;
  el.sumPower.textContent = avgPower;
  updateTrendElement(el.sumPowerTrend, avgPower, prev?.avgPower, true);
  el.sumPowerBadge.textContent = powerLvl.label;
  el.sumPowerBadge.className = `level-badge level-${powerLvl.key}`;
  el.sumPowerBar.style.width = `${avgPower}%`;
  el.sumPowerBar.style.backgroundColor = powerLvl.color;
  el.sumPowerNote.textContent =
    powerOffCount > 0
      ? `${powerOffCount} district${powerOffCount > 1 ? "s" : ""} currently powered off`
      : "All 4 districts powered on";

  // Average Pollution (lower is better)
  const pollLvl = getLevel(avgPollution);
  el.sumPollution.textContent = avgPollution;
  updateTrendElement(el.sumPollutionTrend, avgPollution, prev?.avgPollution, false);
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

function renderMetricRow(label, value, prevValue, higherIsBetter = false) {
  const lvl = getLevel(value);
  return `
    <div class="metric-row">
      <div class="metric-header">
        <span class="metric-name">${label}</span>
        <span class="metric-val-group">
          ${renderTrendArrow(value, prevValue, higherIsBetter)}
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
      const prev = state.prevDistricts[d.id] || {};
      const busy = Boolean(state.pendingActions[d.id]);
      const flashed = state.highlightedDistricts.has(d.id);
      const isJam = d.activeEvent?.type === "TRAFFIC_JAM";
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
            ${renderMetricRow("Traffic", d.traffic, prev.traffic, false)}
            ${renderMetricRow("Power", d.power, prev.power, true)}
            ${renderMetricRow("Pollution", d.pollution, prev.pollution, false)}
          </div>

          <div class="card-inspect-hint">
            <span>${d.powerOn ? "All systems online" : "Grid offline — darkened mode"}</span>
            <button type="button" class="inspect-link" data-open-drawer="${escapeHtml(d.id)}">Details →</button>
          </div>

          <div class="card-actions">
            <button
              type="button"
              class="btn btn-action ${isJam ? "btn-recommended" : ""} ${busy ? "is-busy" : ""}"
              data-district-id="${escapeHtml(d.id)}"
              data-action="add_bus"
              ${busy ? "disabled" : ""}
              title="Reduce traffic by 20 and clear traffic jams"
            >
              ${isJam ? '<span class="fix-tag">Fix</span>' : ""}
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
              class="btn btn-action btn-power-toggle ${isOutage ? "btn-recommended-outage" : ""} ${busy ? "is-busy" : ""}"
              data-district-id="${escapeHtml(d.id)}"
              data-action="toggle_power"
              ${busy ? "disabled" : ""}
              title="${d.powerOn ? "Turn district power off" : "Turn district power on"}"
            >
              ${isOutage ? '<span class="fix-tag">Fix</span>' : ""}
              <span class="btn-emoji" aria-hidden="true">${d.powerOn ? "🔌" : "⚡"}</span>
              <span>${busy ? "Working…" : d.powerOn ? "Power Off" : "Power On"}</span>
            </button>
          </div>
        </article>
      `;
    })
    .join("");
}

/** Build illustrated buildings/trees SVG art for each district on the map. */
function buildDistrictArtwork(districtId, powerOn, pollution, isDarkTheme) {
  const litColor = "#fde047";
  const dimWin = isDarkTheme ? "#1e293b" : "#475569";
  const winFill = powerOn ? litColor : dimWin;
  const winFilter = powerOn ? 'filter="url(#glow-window)"' : "";
  const roof = powerOn ? (isDarkTheme ? "#334155" : "#64748b") : "#1e293b";
  const wall = powerOn ? (isDarkTheme ? "#475569" : "#e2e8f0") : "#263244";
  const wallAlt = powerOn ? (isDarkTheme ? "#3b4c63" : "#cbd5e1") : "#1c2536";

  if (districtId === "residential") {
    return `
      <g transform="translate(18, 42)">
        <!-- Ground lawn -->
        <rect x="0" y="54" width="254" height="10" rx="4" fill="${powerOn ? "#86efac" : "#1e3a2f"}" opacity="0.55" />
        <!-- House 1 -->
        <rect x="14" y="30" width="38" height="28" rx="2" fill="${wall}" />
        <polygon points="8,32 33,12 58,32" fill="${powerOn ? "#ef4444" : "#3b2323"}" />
        <rect x="20" y="37" width="8" height="8" rx="1" fill="${winFill}" ${winFilter} />
        <rect x="36" y="37" width="8" height="8" rx="1" fill="${winFill}" ${winFilter} />
        <rect x="28" y="45" width="9" height="13" fill="#475569" />
        <!-- House 2 -->
        <rect x="74" y="24" width="46" height="34" rx="2" fill="${wallAlt}" />
        <polygon points="68,26 97,4 126,26" fill="${powerOn ? "#0ea5e9" : "#1e3346"}" />
        <rect x="82" y="31" width="9" height="9" rx="1" fill="${winFill}" ${winFilter} />
        <rect x="103" y="31" width="9" height="9" rx="1" fill="${winFill}" ${winFilter} />
        <rect x="92" y="45" width="10" height="13" fill="#334155" />
        <!-- Apartment block -->
        <rect x="142" y="10" width="48" height="48" rx="3" fill="${wall}" />
        <rect x="150" y="18" width="8" height="7" rx="1" fill="${winFill}" ${winFilter} />
        <rect x="166" y="18" width="8" height="7" rx="1" fill="${winFill}" ${winFilter} />
        <rect x="150" y="30" width="8" height="7" rx="1" fill="${winFill}" ${winFilter} />
        <rect x="166" y="30" width="8" height="7" rx="1" fill="${winFill}" ${winFilter} />
        <rect x="150" y="42" width="8" height="7" rx="1" fill="${winFill}" ${winFilter} />
        <!-- Cozy trees -->
        <circle cx="212" cy="40" r="11" fill="${powerOn ? "#22c55e" : "#1f3d2b"}" />
        <rect x="210" y="48" width="4" height="9" fill="#78350f" />
        <circle cx="234" cy="43" r="8" fill="${powerOn ? "#16a34a" : "#193324"}" />
        <rect x="232.5" y="49" width="3" height="8" fill="#78350f" />
      </g>
    `;
  }

  if (districtId === "commercial") {
    return `
      <g transform="translate(18, 40)">
        <rect x="0" y="56" width="254" height="10" rx="4" fill="${powerOn ? "#94a3b8" : "#1e293b"}" opacity="0.45" />
        <!-- Tower 1 -->
        <rect x="14" y="20" width="36" height="40" rx="2" fill="${wallAlt}" />
        <rect x="21" y="26" width="7" height="6" fill="${winFill}" ${winFilter} />
        <rect x="35" y="26" width="7" height="6" fill="${winFill}" ${winFilter} />
        <rect x="21" y="37" width="7" height="6" fill="${winFill}" ${winFilter} />
        <rect x="35" y="37" width="7" height="6" fill="${winFill}" ${winFilter} />
        <!-- Main Skyscraper -->
        <rect x="64" y="0" width="46" height="60" rx="3" fill="${powerOn ? (isDarkTheme ? "#1d4ed8" : "#0284c7") : "#1e293b"}" />
        <rect x="84" y="-8" width="6" height="8" fill="${roof}" />
        <circle cx="87" cy="-9" r="2.2" fill="${powerOn ? "#ef4444" : "#475569"}" />
        <rect x="72" y="8" width="8" height="7" rx="1" fill="${winFill}" ${winFilter} />
        <rect x="94" y="8" width="8" height="7" rx="1" fill="${winFill}" ${winFilter} />
        <rect x="72" y="20" width="8" height="7" rx="1" fill="${winFill}" ${winFilter} />
        <rect x="94" y="20" width="8" height="7" rx="1" fill="${winFill}" ${winFilter} />
        <rect x="72" y="32" width="8" height="7" rx="1" fill="${winFill}" ${winFilter} />
        <rect x="94" y="32" width="8" height="7" rx="1" fill="${winFill}" ${winFilter} />
        <rect x="72" y="44" width="8" height="7" rx="1" fill="${winFill}" ${winFilter} />
        <rect x="94" y="44" width="8" height="7" rx="1" fill="${winFill}" ${winFilter} />
        <!-- Glass plaza -->
        <rect x="124" y="14" width="54" height="46" rx="2" fill="${wall}" />
        <rect x="132" y="22" width="14" height="8" rx="1" fill="${winFill}" ${winFilter} />
        <rect x="155" y="22" width="14" height="8" rx="1" fill="${winFill}" ${winFilter} />
        <rect x="132" y="36" width="14" height="8" rx="1" fill="${winFill}" ${winFilter} />
        <rect x="155" y="36" width="14" height="8" rx="1" fill="${winFill}" ${winFilter} />
        <!-- Retail shop -->
        <rect x="192" y="30" width="48" height="30" rx="2" fill="${wallAlt}" />
        <rect x="192" y="30" width="48" height="7" rx="1" fill="${powerOn ? "#f59e0b" : "#3f321b"}" />
        <rect x="200" y="42" width="14" height="12" rx="1" fill="${winFill}" ${winFilter} />
        <rect x="220" y="42" width="12" height="12" rx="1" fill="${winFill}" ${winFilter} />
      </g>
    `;
  }

  if (districtId === "industrial") {
    const smokeColor = pollution >= 70 ? "#64748b" : "#94a3b8";
    const smokeHtml =
      pollution >= 35
        ? `
          <g fill="${smokeColor}">
            <circle class="smoke-puff" cx="55" cy="-4" r="6" opacity="0.65" />
            <circle class="smoke-puff smoke-puff-2" cx="58" cy="-4" r="8" opacity="0.55" />
            ${pollution >= 65 ? '<circle class="smoke-puff smoke-puff-3" cx="52" cy="-4" r="9" opacity="0.6" />' : ""}
            <circle class="smoke-puff smoke-puff-2" cx="85" cy="0" r="5" opacity="0.55" />
            ${pollution >= 65 ? '<circle class="smoke-puff" cx="88" cy="0" r="7" opacity="0.55" />' : ""}
          </g>
        `
        : "";
    return `
      <g transform="translate(18, 42)">
        <rect x="0" y="54" width="254" height="10" rx="4" fill="${powerOn ? "#94a3b8" : "#1e293b"}" opacity="0.45" />
        ${smokeHtml}
        <!-- Twin smokestacks -->
        <rect x="46" y="0" width="18" height="38" rx="2" fill="${roof}" />
        <rect x="46" y="4" width="18" height="5" fill="${powerOn ? "#ef4444" : "#3f2020"}" />
        <rect x="76" y="6" width="16" height="32" rx="2" fill="${roof}" />
        <rect x="76" y="10" width="16" height="5" fill="${powerOn ? "#ef4444" : "#3f2020"}" />
        <!-- Factory sawtooth hall -->
        <polygon points="18,58 18,30 48,18 48,30 82,18 82,30 120,18 120,58" fill="${wall}" />
        <rect x="28" y="38" width="12" height="10" rx="1" fill="${winFill}" ${winFilter} />
        <rect x="52" y="38" width="12" height="10" rx="1" fill="${winFill}" ${winFilter} />
        <rect x="76" y="38" width="12" height="10" rx="1" fill="${winFill}" ${winFilter} />
        <rect x="100" y="38" width="12" height="10" rx="1" fill="${winFill}" ${winFilter} />
        <!-- Power substation / silos -->
        <rect x="142" y="20" width="32" height="38" rx="10" fill="${wallAlt}" />
        <rect x="182" y="28" width="28" height="30" rx="8" fill="${wall}" />
        <path d="M 222 58 L 232 22 L 242 58 M 225 44 L 239 44 M 228 34 L 236 34" stroke="${powerOn ? "#f59e0b" : "#475569"}" stroke-width="2.5" fill="none" />
      </g>
    `;
  }

  // Green Zone
  return `
    <g transform="translate(18, 42)">
      <rect x="0" y="54" width="254" height="10" rx="6" fill="${powerOn ? "#86efac" : "#1e3a2f"}" opacity="0.65" />
      <!-- Scenic pond -->
      <ellipse cx="132" cy="52" rx="40" ry="9" fill="${powerOn ? "#38bdf8" : "#1e3a4c"}" opacity="0.7" />
      <!-- Park trees -->
      <rect x="25" y="42" width="5" height="15" fill="#78350f" />
      <circle cx="27.5" cy="30" r="16" fill="${powerOn ? "#16a34a" : "#193324"}" />
      <rect x="64" y="44" width="4" height="13" fill="#78350f" />
      <circle cx="66" cy="35" r="12" fill="${powerOn ? "#22c55e" : "#1f3d2b"}" />
      <rect x="92" y="46" width="4" height="11" fill="#78350f" />
      <polygon points="82,48 94,16 106,48" fill="${powerOn ? "#15803d" : "#162d1e"}" />
      <rect x="180" y="44" width="4" height="13" fill="#78350f" />
      <polygon points="168,46 182,12 196,46" fill="${powerOn ? "#16a34a" : "#193324"}" />
      <rect x="218" y="42" width="5" height="15" fill="#78350f" />
      <circle cx="220.5" cy="29" r="15" fill="${powerOn ? "#22c55e" : "#1f3d2b"}" />
      <!-- Park lamp -->
      <rect x="150" y="34" width="2.5" height="22" fill="#475569" />
      <circle cx="151.2" cy="32" r="4" fill="${winFill}" ${winFilter} />
    </g>
  `;
}

/** Render the interactive illustrated SVG city map. */
function renderMap() {
  if (!state.city) return;
  const isDarkTheme = state.theme === "dark";
  const layer = el.mapDistrictsLayer;

  layer.innerHTML = state.city.districts
    .map((d) => {
      const meta = DISTRICT_META[d.id] || { icon: "🏙️", mapPos: { x: 46, y: 34 } };
      const { x, y } = meta.mapPos;
      const w = 290;
      const h = 180;
      const isOff = !d.powerOn;
      const hasEv = Boolean(d.activeEvent);
      const isOutage = d.activeEvent?.type === "POWER_OUTAGE";

      const stroke = hasEv ? (isOutage ? "#ef4444" : "#f59e0b") : isOff ? "#334155" : isDarkTheme ? "#2c3d5e" : "#cbd5e1";
      const bg = isOff ? (isDarkTheme ? "#080c16" : "#1e293b") : isDarkTheme ? "#131c31" : "#ffffff";
      const ink = isOff ? "#cbd5e1" : isDarkTheme ? "#f1f5f9" : "#0f172a";
      const sub = isOff ? "#64748b" : "#94a3b8";

      const tCol = getLevel(d.traffic).color;
      const pCol = getLevel(d.power).color;
      const aCol = getLevel(d.pollution).color;

      const statusBadge = hasEv
        ? `<g transform="translate(${x + w - 110}, ${y + 12})">
             <circle class="map-beacon-ring" cx="9" cy="10" r="7" fill="${isOutage ? "#ef4444" : "#f59e0b"}" opacity="0.7" />
             <rect width="98" height="20" rx="10" fill="${isOutage ? "#fee2e2" : "#fef3c7"}" />
             <text x="49" y="13.5" text-anchor="middle" font-size="9.5" font-weight="700" fill="${isOutage ? "#991b1b" : "#92400e"}">${isOutage ? "⚡ OUTAGE" : "🚦 TRAFFIC JAM"}</text>
           </g>`
        : `<text x="${x + w - 14}" y="${y + 26}" text-anchor="end" font-size="10" font-weight="700" fill="${isOff ? "#94a3b8" : "#16a34a"}">${isOff ? "OFFLINE" : "● ONLINE"}</text>`;

      const barTrack = isOff ? "#1f2b3e" : isDarkTheme ? "#24324d" : "#e2e8f0";

      return `
        <g class="map-node" data-open-drawer="${escapeHtml(d.id)}" role="button" tabindex="0" aria-label="Open ${escapeHtml(d.name)} details">
          <rect class="map-node-card" x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${bg}" stroke="${stroke}" stroke-width="${hasEv ? 2.5 : 1.5}" ${isOff ? 'stroke-dasharray="6 4"' : ""} />
          <text x="${x + 16}" y="${y + 26}" font-size="14" font-weight="700" fill="${ink}">${meta.icon} ${escapeHtml(d.name)}</text>
          <text x="${x + 16}" y="${y + 40}" font-size="9.5" fill="${sub}">${escapeHtml(meta.tagline)}</text>
          ${statusBadge}

          <!-- Illustrated district skyline/nature -->
          <g transform="translate(${x}, ${y})">
            ${buildDistrictArtwork(d.id, d.powerOn, d.pollution, isDarkTheme)}
          </g>

          <!-- Compact bottom telemetry strip -->
          <g transform="translate(${x + 16}, ${y + 124})">
            <text x="0" y="0" font-size="9.5" fill="${sub}">Traffic</text>
            <text x="78" y="0" text-anchor="end" font-size="10" font-weight="700" fill="${ink}" font-family="JetBrains Mono, monospace">${d.traffic}</text>
            <rect x="0" y="5" width="78" height="6" rx="3" fill="${barTrack}" />
            <rect x="0" y="5" width="${Math.max(4, (78 * d.traffic) / 100)}" height="6" rx="3" fill="${tCol}" />

            <text x="90" y="0" font-size="9.5" fill="${sub}">Power</text>
            <text x="168" y="0" text-anchor="end" font-size="10" font-weight="700" fill="${ink}" font-family="JetBrains Mono, monospace">${d.power}</text>
            <rect x="90" y="5" width="78" height="6" rx="3" fill="${barTrack}" />
            <rect x="90" y="5" width="${d.power > 0 ? Math.max(4, (78 * d.power) / 100) : 0}" height="6" rx="3" fill="${pCol}" />

            <text x="180" y="0" font-size="9.5" fill="${sub}">Pollution</text>
            <text x="258" y="0" text-anchor="end" font-size="10" font-weight="700" fill="${ink}" font-family="JetBrains Mono, monospace">${d.pollution}</text>
            <rect x="180" y="5" width="78" height="6" rx="3" fill="${barTrack}" />
            <rect x="180" y="5" width="${Math.max(4, (78 * d.pollution) / 100)}" height="6" rx="3" fill="${aCol}" />

            <text x="129" y="34" text-anchor="middle" font-size="9.5" fill="${sub}">Click to inspect &amp; run actions</text>
          </g>
        </g>
      `;
    })
    .join("");

  // Update traffic flow caption
  const avgTraffic = state.city.summary.avgTraffic;
  if (avgTraffic >= 70) {
    el.mapTrafficCaption.textContent = `Flow: Heavy congestion (${avgTraffic})`;
  } else if (avgTraffic >= 40) {
    el.mapTrafficCaption.textContent = `Flow: Moderate traffic (${avgTraffic})`;
  } else {
    el.mapTrafficCaption.textContent = `Flow: Smooth roads (${avgTraffic})`;
  }
}

/** Initialize the tiny vehicle rectangles once inside #map-traffic-layer. */
function initMapVehicles() {
  el.mapTrafficLayer.innerHTML = mapVehicles
    .map((v) => {
      const w = v.axis === "x" ? (v.isBus ? 20 : 12) : v.isBus ? 9 : 7;
      const h = v.axis === "x" ? (v.isBus ? 9 : 7) : v.isBus ? 20 : 12;
      return `<rect id="veh-${v.id}" width="${w}" height="${h}" rx="2.5" fill="${v.color}" stroke="#ffffff" stroke-width="0.9" />`;
    })
    .join("");
}

/** Smoothly animate vehicles on the road network at speed driven by avgTraffic. */
function tickMapVehicles(now) {
  const dt = Math.min(0.1, (now - lastFrameTs) / 1000);
  lastFrameTs = now;

  if (state.view === "map" && state.city) {
    const traffic = state.city.summary.avgTraffic;
    // Higher traffic = slower speed (0.045–0.18 loops/sec)
    const speed = Math.max(0.035, 0.19 - (traffic / 100) * 0.145);

    mapVehicles.forEach((v) => {
      const node = document.getElementById(`veh-${v.id}`);
      if (!node) return;
      const visible = traffic >= v.minTraffic;
      node.style.display = visible ? "" : "none";
      if (!visible) return;

      v.pos = (v.pos + dt * speed * v.dir + 1) % 1;
      if (v.axis === "x") {
        const px = 190 + v.pos * (610 - 190) - (v.isBus ? 10 : 6);
        node.setAttribute("x", px.toFixed(1));
        node.setAttribute("y", v.y - (v.isBus ? 4.5 : 3.5));
      } else {
        const py = 128 + v.pos * (342 - 128) - (v.isBus ? 10 : 6);
        node.setAttribute("x", v.x - (v.isBus ? 4.5 : 3.5));
        node.setAttribute("y", py.toFixed(1));
      }
    });
  }

  requestAnimationFrame(tickMapVehicles);
}

/** Render the interactive SVG line chart (single metric or Compare All 4). */
function renderChart() {
  const data = state.history;
  if (!data || data.length < 2) {
    el.trendChart.classList.add("hidden");
    el.chartEmpty.classList.remove("hidden");
    el.chartTooltip.classList.add("hidden");
    return;
  }

  el.trendChart.classList.remove("hidden");
  el.chartEmpty.classList.add("hidden");

  const isCompare = state.chartMetric === "compare";
  el.chartCompareLegend.classList.toggle("hidden", !isCompare);

  const seriesList = isCompare
    ? Object.values(CHART_SERIES)
    : [CHART_SERIES[state.chartMetric] || CHART_SERIES.happiness];

  const W = 420;
  const H = 195;
  const pad = { top: 20, right: 16, bottom: 26, left: 32 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const xFor = (idx) => pad.left + (idx / (data.length - 1)) * plotW;
  const yFor = (val) => pad.top + plotH - (Math.max(0, Math.min(100, val)) / 100) * plotH;

  const gridLines = [0, 25, 50, 75, 100]
    .map((tick) => {
      const y = yFor(tick);
      return `
        <line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="var(--chart-grid)" stroke-dasharray="${tick === 0 ? "" : "3 3"}" />
        <text x="${pad.left - 6}" y="${y + 3.5}" text-anchor="end" font-size="9.5" fill="var(--chart-text)" font-family="JetBrains Mono, monospace">${tick}</text>
      `;
    })
    .join("");

  const pathsSvg = seriesList
    .map((cfg) => {
      const pts = data.map((entry, idx) => ({
        x: xFor(idx),
        y: yFor(entry[cfg.field] ?? 0),
        val: entry[cfg.field] ?? 0,
      }));
      const linePath = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
      const last = pts[pts.length - 1];
      const areaSvg = !isCompare
        ? `<path d="${linePath} L ${last.x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z" fill="${cfg.fill}" />`
        : "";
      return `
        ${areaSvg}
        <path d="${linePath}" fill="none" stroke="${cfg.color}" stroke-width="${isCompare ? 2 : 2.5}" stroke-linejoin="round" stroke-linecap="round" />
        <circle cx="${last.x}" cy="${last.y}" r="${isCompare ? 3.2 : 4.2}" fill="${cfg.color}" stroke="var(--surface)" stroke-width="1.8" />
      `;
    })
    .join("");

  const titleLabel = !isCompare
    ? `<text x="${W - pad.right}" y="12" text-anchor="end" font-size="10" font-weight="700" fill="${seriesList[0].color}">${seriesList[0].label}: ${data[data.length - 1][seriesList[0].field] ?? 0}</text>`
    : `<text x="${W - pad.right}" y="12" text-anchor="end" font-size="10" font-weight="600" fill="var(--chart-text)">All 4 metrics (${data.length} pts)</text>`;

  // Hover crosshair + dots
  let hoverSvg = "";
  if (state.chartHoverIndex !== null && data[state.chartHoverIndex]) {
    const idx = state.chartHoverIndex;
    const entry = data[idx];
    const hx = xFor(idx);
    hoverSvg = `
      <line x1="${hx}" y1="${pad.top}" x2="${hx}" y2="${pad.top + plotH}" stroke="var(--ink-muted)" stroke-width="1" stroke-dasharray="3 3" opacity="0.7" />
      ${seriesList
        .map((cfg) => {
          const hy = yFor(entry[cfg.field] ?? 0);
          return `<circle cx="${hx}" cy="${hy}" r="4.5" fill="${cfg.color}" stroke="var(--surface)" stroke-width="2" />`;
        })
        .join("")}
    `;

    // Position and populate tooltip
    const tooltipHtml = `
      <div class="chart-tooltip-time">${formatTime(entry.timestamp)}</div>
      ${seriesList
        .map(
          (cfg) => `
          <div class="chart-tooltip-row">
            <span class="chart-tooltip-label"><i class="chart-tooltip-dot" style="background:${cfg.color}"></i>${cfg.label}</span>
            <strong class="mono">${entry[cfg.field] ?? 0}</strong>
          </div>
        `
        )
        .join("")}
    `;
    el.chartTooltip.innerHTML = tooltipHtml;
    el.chartTooltip.classList.remove("hidden");
    const pct = (hx / W) * 100;
    if (pct > 62) {
      el.chartTooltip.style.left = "auto";
      el.chartTooltip.style.right = `${100 - pct + 3}%`;
    } else {
      el.chartTooltip.style.right = "auto";
      el.chartTooltip.style.left = `${pct + 3}%`;
    }
  } else {
    el.chartTooltip.classList.add("hidden");
  }

  const firstLabel = formatTime(data[0].timestamp);
  const lastLabel = formatTime(data[data.length - 1].timestamp);

  el.trendChart.innerHTML = `
    ${gridLines}
    ${pathsSvg}
    ${hoverSvg}
    <text x="${pad.left}" y="${H - 7}" font-size="9.5" fill="var(--chart-text)" font-family="JetBrains Mono, monospace">${firstLabel}</text>
    <text x="${W - pad.right}" y="${H - 7}" text-anchor="end" font-size="9.5" fill="var(--chart-text)" font-family="JetBrains Mono, monospace">${lastLabel}</text>
    ${titleLabel}
  `;
}

/** Render the event log (newest first, styled and filterable by type). */
function renderEventLog() {
  const filtered =
    state.logFilter === "ALL"
      ? state.events
      : state.events.filter((ev) => ev.type === state.logFilter);

  el.logCount.textContent =
    state.logFilter === "ALL" ? state.events.length : `${filtered.length}/${state.events.length}`;

  if (filtered.length === 0) {
    el.eventLogList.innerHTML = `<li class="log-empty">${
      state.events.length === 0
        ? "No events recorded yet. Actions and city incidents will appear here."
        : `No ${state.logFilter} entries yet.`
    }</li>`;
    return;
  }

  el.eventLogList.innerHTML = filtered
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
  const prev = state.prevDistricts[d.id] || {};
  const busy = Boolean(state.pendingActions[d.id]);
  const isJam = d.activeEvent?.type === "TRAFFIC_JAM";
  const isOutage = d.activeEvent?.type === "POWER_OUTAGE";

  el.districtDrawer.classList.remove("hidden");
  el.drawerBackdrop.classList.remove("hidden");
  el.drawerTitle.textContent = `${meta.icon} ${d.name}`;
  el.drawerSubtitle.textContent = d.powerOn ? "Online · Grid connected" : "Offline · Power disconnected";

  const eventBlock = d.activeEvent
    ? `
      <div class="district-event-badge ${isOutage ? "is-outage" : ""}">
        <span>${isOutage ? "⚡" : "🚦"} ${escapeHtml(formatEventType(d.activeEvent.type))}</span>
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
        ${renderMetricRow("Traffic", d.traffic, prev.traffic, false)}
        ${renderMetricRow("Power", d.power, prev.power, true)}
        ${renderMetricRow("Pollution", d.pollution, prev.pollution, false)}
      </div>
    </div>

    <div>
      <h3 class="drawer-section-title">District Controls</h3>
      <div class="drawer-actions">
        <button type="button" class="btn ${isJam ? "btn-recommended" : ""}" data-district-id="${escapeHtml(d.id)}" data-action="add_bus" ${busy ? "disabled" : ""}>
          <span>🚌 Add Bus Route ${isJam ? "(Fixes Jam)" : ""}</span>
          <span class="mono">Traffic −20</span>
        </button>
        <button type="button" class="btn" data-district-id="${escapeHtml(d.id)}" data-action="plant_trees" ${busy ? "disabled" : ""}>
          <span>🌱 Plant Trees</span>
          <span class="mono">${d.powerOn ? "Pollution −15" : "Needs power"}</span>
        </button>
        <button type="button" class="btn ${isOutage ? "btn-recommended-outage" : ""}" data-district-id="${escapeHtml(d.id)}" data-action="toggle_power" ${busy ? "disabled" : ""}>
          <span>${d.powerOn ? "🔌 Turn Power Off" : "⚡ Turn Power On"} ${isOutage ? "(Fixes Outage)" : ""}</span>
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

function closeDrawer() {
  state.selectedDistrictId = null;
  renderDrawer();
}

function openResetModal() {
  el.resetModalBackdrop.classList.remove("hidden");
}

function closeResetModal() {
  el.resetModalBackdrop.classList.add("hidden");
}

// ============================================================================
// Event Listeners
// ============================================================================

// Delegate clicks inside main dashboard & drawer
document.addEventListener("click", (e) => {
  const actionBtn = e.target.closest("[data-action][data-district-id]");
  if (actionBtn) {
    performAction(actionBtn.dataset.districtId, actionBtn.dataset.action);
    return;
  }

  const quickBtn = e.target.closest("[data-quick-action][data-quick-district]");
  if (quickBtn) {
    performAction(quickBtn.dataset.quickDistrict, quickBtn.dataset.quickAction);
    return;
  }

  const openTrigger = e.target.closest("[data-open-drawer]");
  if (openTrigger) {
    state.selectedDistrictId = openTrigger.dataset.openDrawer;
    renderDrawer();
    return;
  }

  const filterChip = e.target.closest("[data-filter]");
  if (filterChip) {
    state.filter = filterChip.dataset.filter;
    document.querySelectorAll("[data-filter]").forEach((c) => {
      c.classList.toggle("active", c.dataset.filter === state.filter);
    });
    renderDistricts();
    return;
  }

  const logChip = e.target.closest("[data-log-filter]");
  if (logChip) {
    state.logFilter = logChip.dataset.logFilter;
    document.querySelectorAll("[data-log-filter]").forEach((c) => {
      c.classList.toggle("active", c.dataset.logFilter === state.logFilter);
    });
    renderEventLog();
    return;
  }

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

// Keyboard activation on SVG map nodes
el.mapDistrictsLayer.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    const node = e.target.closest("[data-open-drawer]");
    if (node) {
      e.preventDefault();
      state.selectedDistrictId = node.dataset.openDrawer;
      renderDrawer();
    }
  }
});

// Interactive hover tooltip on SVG trend chart
el.trendChart.addEventListener("mousemove", (e) => {
  const data = state.history;
  if (!data || data.length < 2) return;
  const rect = el.trendChart.getBoundingClientRect();
  const relX = ((e.clientX - rect.left) / rect.width) * 420;
  const padLeft = 32;
  const plotW = 420 - padLeft - 16;
  const ratio = Math.max(0, Math.min(1, (relX - padLeft) / plotW));
  const idx = Math.round(ratio * (data.length - 1));
  if (idx !== state.chartHoverIndex) {
    state.chartHoverIndex = idx;
    renderChart();
  }
});

el.trendChart.addEventListener("mouseleave", () => {
  state.chartHoverIndex = null;
  renderChart();
});

// History limit selector
el.historyLimitSelect.addEventListener("change", (e) => {
  state.historyLimit = Number(e.target.value) || 50;
  state.chartHoverIndex = null;
  pollServer();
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

// Header controls
el.themeToggleBtn.addEventListener("click", () => {
  applyTheme(state.theme === "dark" ? "light" : "dark");
});

el.soundToggleBtn.addEventListener("click", () => {
  state.soundEnabled = !state.soundEnabled;
  applySoundUI();
  if (state.soundEnabled) playAlertChime(false);
});

el.resetCityBtn.addEventListener("click", openResetModal);
el.resetCancelBtn.addEventListener("click", closeResetModal);
el.resetConfirmBtn.addEventListener("click", resetCitySimulation);
el.resetModalBackdrop.addEventListener("click", (e) => {
  if (e.target === el.resetModalBackdrop) closeResetModal();
});

// Close drawer
el.drawerCloseBtn.addEventListener("click", closeDrawer);
el.drawerBackdrop.addEventListener("click", closeDrawer);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (!el.resetModalBackdrop.classList.contains("hidden")) closeResetModal();
    else if (state.selectedDistrictId) closeDrawer();
  }
});

// Retry button on Connection Lost banner
el.retryBtn.addEventListener("click", () => {
  pollServer();
});

// ============================================================================
// Startup
// ============================================================================
applyTheme(state.theme);
applySoundUI();
initMapVehicles();
pollServer();
state.pollTimer = setInterval(pollServer, POLL_INTERVAL_MS);
setInterval(updateLiveTimers, 1000);
requestAnimationFrame(tickMapVehicles);
