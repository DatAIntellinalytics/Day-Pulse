// =========================================
// DayPulse — Multi-Day Screen Time & Food Tracker
// Compatible with Desktop & iPadOS Edge (WebKit)
// =========================================

const STORAGE_KEY_V2 = "daypulse_history_v2";
const STORAGE_KEY_V1 = "daypulse_data_v1";
const THEME_STORAGE_KEY = "daypulse_theme_v1";

// Color palette for category & meal breakdown charts
const SCREEN_COLORS = {
  "Work & Study": "#4f46e5",
  "Social Media": "#ec4899",
  Entertainment: "#8b5cf6",
  Gaming: "#f59e0b",
  Other: "#64748b",
};

const FOOD_COLORS = {
  Breakfast: "#10b981",
  Lunch: "#059669",
  Dinner: "#0d9488",
  Snack: "#f59e0b",
};

// ---------- Date Helpers (Timezone-safe for WebKit / iPadOS) ----------

function formatDateKey(dateObj) {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, "0");
  const day = String(dateObj.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getTodayKey() {
  return formatDateKey(new Date());
}

// Parse YYYY-MM-DD safely in local time (avoids UTC shift bug in Safari/iPad Edge)
function parseDateKey(dateKey) {
  const parts = dateKey.split("-").map(Number);
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function shiftDateKey(dateKey, offsetDays) {
  const dateObj = parseDateKey(dateKey);
  dateObj.setDate(dateObj.getDate() + offsetDays);
  return formatDateKey(dateObj);
}

function formatFriendlyDate(dateKey) {
  const today = getTodayKey();
  const yesterday = shiftDateKey(today, -1);

  const dateObj = parseDateKey(dateKey);
  const formatted = dateObj.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

  if (dateKey === today) return `Today (${formatted})`;
  if (dateKey === yesterday) return `Yesterday (${formatted})`;
  return formatted;
}

function formatShortDate(dateKey) {
  const dateObj = parseDateKey(dateKey);
  return dateObj.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

// Format minutes into "Xh Ym" (e.g. 95 -> "1h 35m")
function formatDuration(totalMinutes) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${minutes}m`;
}

// Safely escape user text before inserting into HTML
function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

// ---------- Safe Storage Wrapper (handles iPad Private Browsing gracefully) ----------

let storageAvailable = true;

function safeGetItem(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    storageAvailable = false;
    return null;
  }
}

function safeSetItem(key, value) {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    storageAvailable = false;
    return false;
  }
}

function createEmptyDay() {
  return {
    screenEntries: [],
    foodEntries: [],
  };
}

function loadStore() {
  const defaultStore = {
    version: 2,
    screenGoal: 360,
    mealGoal: 4,
    days: {},
  };

  // 1. Try loading v2 multi-day history
  const rawV2 = safeGetItem(STORAGE_KEY_V2);
  if (rawV2) {
    try {
      const parsed = JSON.parse(rawV2);
      return {
        version: 2,
        screenGoal: Number(parsed.screenGoal) || 360,
        mealGoal: Number(parsed.mealGoal) || 4,
        days: parsed.days && typeof parsed.days === "object" ? parsed.days : {},
      };
    } catch {
      return defaultStore;
    }
  }

  // 2. Migrate any existing v1 data seamlessly so nothing is lost
  const rawV1 = safeGetItem(STORAGE_KEY_V1);
  if (rawV1) {
    try {
      const old = JSON.parse(rawV1);
      const dayKey = old.date || getTodayKey();
      const migrated = {
        version: 2,
        screenGoal: Number(old.screenGoal) || 360,
        mealGoal: Number(old.mealGoal) || 4,
        days: {},
      };
      if (
        (Array.isArray(old.screenEntries) && old.screenEntries.length > 0) ||
        (Array.isArray(old.foodEntries) && old.foodEntries.length > 0)
      ) {
        migrated.days[dayKey] = {
          screenEntries: Array.isArray(old.screenEntries) ? old.screenEntries : [],
          foodEntries: Array.isArray(old.foodEntries) ? old.foodEntries : [],
        };
      }
      safeSetItem(STORAGE_KEY_V2, JSON.stringify(migrated));
      return migrated;
    } catch {
      return defaultStore;
    }
  }

  return defaultStore;
}

function saveStore() {
  // Clean up empty days so history stays tidy
  for (const [dateKey, dayData] of Object.entries(store.days)) {
    if (
      (!dayData.screenEntries || dayData.screenEntries.length === 0) &&
      (!dayData.foodEntries || dayData.foodEntries.length === 0)
    ) {
      delete store.days[dateKey];
    }
  }

  const ok = safeSetItem(STORAGE_KEY_V2, JSON.stringify(store));
  if (!ok) {
    storageBannerEl.classList.remove("hidden");
  }
}

function getSelectedDayData() {
  if (!store.days[selectedDate]) {
    return createEmptyDay();
  }
  return store.days[selectedDate];
}

function ensureDayData(dateKey) {
  if (!store.days[dateKey]) {
    store.days[dateKey] = createEmptyDay();
  }
  return store.days[dateKey];
}

// ---------- Application State ----------
let store = loadStore();
let selectedDate = getTodayKey();
let activeTab = "dashboard";
let analyticsRange = "7d"; // "7d" | "30d" | "month" | "all"
let analyticsMonth = getTodayKey().slice(0, 7); // YYYY-MM

// ---------- DOM Elements ----------
const tabDashboardBtn = document.getElementById("tab-dashboard");
const tabAnalyticsBtn = document.getElementById("tab-analytics");
const viewDashboardEl = document.getElementById("view-dashboard");
const viewAnalyticsEl = document.getElementById("view-analytics");
const dashboardDateControlsEl = document.getElementById("dashboard-date-controls");

const prevDayBtn = document.getElementById("prev-day-btn");
const nextDayBtn = document.getElementById("next-day-btn");
const datePicker = document.getElementById("date-picker");
const todayBtn = document.getElementById("today-btn");
const clearDayBtn = document.getElementById("clear-day-btn");
const themeToggleBtn = document.getElementById("theme-toggle-btn");
const iconMoonEl = themeToggleBtn.querySelector(".icon-moon");
const iconSunEl = themeToggleBtn.querySelector(".icon-sun");
const storageBannerEl = document.getElementById("storage-banner");

const screenGoalInput = document.getElementById("screen-goal-input");
const totalScreenTimeEl = document.getElementById("total-screen-time");
const screenRemainingEl = document.getElementById("screen-remaining");
const screenProgressTrack = document.getElementById("screen-progress-track");
const screenProgressFill = document.getElementById("screen-progress-fill");

const foodPillEl = document.getElementById("food-pill");
const mealGoalInput = document.getElementById("meal-goal-input");
const totalMealsEl = document.getElementById("total-meals");
const mealsRemainingEl = document.getElementById("meals-remaining");
const mealProgressTrack = document.getElementById("meal-progress-track");
const mealProgressFill = document.getElementById("meal-progress-fill");

const selectedDateLabelEl = document.getElementById("selected-date-label");
const screenCountEl = document.getElementById("screen-count");
const foodCountEl = document.getElementById("food-count");
const dailyStatusNoteEl = document.getElementById("daily-status-note");

const screenChartEl = document.getElementById("screen-chart");
const foodChartEl = document.getElementById("food-chart");

const screenForm = document.getElementById("screen-form");
const screenDateInput = document.getElementById("screen-date");
const screenAppInput = document.getElementById("screen-app");
const screenCategoryInput = document.getElementById("screen-category");
const screenMinutesInput = document.getElementById("screen-minutes");
const screenListTitleEl = document.getElementById("screen-list-title");
const screenListEl = document.getElementById("screen-list");

const foodForm = document.getElementById("food-form");
const foodDateInput = document.getElementById("food-date");
const foodNameInput = document.getElementById("food-name");
const foodMealTypeInput = document.getElementById("food-meal-type");
const foodQuantityInput = document.getElementById("food-quantity");
const foodListTitleEl = document.getElementById("food-list-title");
const foodListEl = document.getElementById("food-list");

const historyListEl = document.getElementById("history-list");
const exportBtn = document.getElementById("export-btn");
const importBtn = document.getElementById("import-btn");
const importFileInput = document.getElementById("import-file-input");

// Analytics DOM Elements
const analyticsRangeBtns = document.querySelectorAll(".seg-btn[data-range]");
const analyticsMonthPicker = document.getElementById("analytics-month-picker");
const analyticsRangeSubtitleEl = document.getElementById("analytics-range-subtitle");
const kpiTotalScreenEl = document.getElementById("kpi-total-screen");
const kpiAvgScreenEl = document.getElementById("kpi-avg-screen");
const kpiTotalMealsEl = document.getElementById("kpi-total-meals");
const kpiAvgMealsEl = document.getElementById("kpi-avg-meals");
const kpiDaysTrackedEl = document.getElementById("kpi-days-tracked");
const kpiScreenAdherenceEl = document.getElementById("kpi-screen-adherence");
const kpiMealHitsEl = document.getElementById("kpi-meal-hits");
const kpiMealOverEl = document.getElementById("kpi-meal-over");
const screenTrendTitleEl = document.getElementById("screen-trend-title");
const foodTrendTitleEl = document.getElementById("food-trend-title");
const analyticsScreenBarEl = document.getElementById("analytics-screen-bar-chart");
const analyticsFoodBarEl = document.getElementById("analytics-food-bar-chart");
const analyticsScreenPieEl = document.getElementById("analytics-screen-pie");
const analyticsFoodPieEl = document.getElementById("analytics-food-pie");

// ---------- Render Functions ----------

function renderDateHeader() {
  const isToday = selectedDate === getTodayKey();
  datePicker.value = selectedDate;
  screenDateInput.value = selectedDate;
  foodDateInput.value = selectedDate;
  todayBtn.classList.toggle("hidden", isToday);
  selectedDateLabelEl.textContent = formatFriendlyDate(selectedDate);

  const dayPrefix = isToday ? "Today's" : `${formatShortDate(selectedDate)}`;
  screenListTitleEl.textContent = `${dayPrefix} Screen Log`;
  foodListTitleEl.textContent = `${dayPrefix} Food Log`;
}

function renderSummary() {
  const dayData = getSelectedDayData();
  const isToday = selectedDate === getTodayKey();
  const daySuffix = isToday ? "today" : "for this day";

  // 1. Screen Time totals
  const totalMinutes = dayData.screenEntries.reduce((sum, item) => sum + item.minutes, 0);
  const screenGoal = Math.max(1, store.screenGoal);
  const screenPct = Math.min(100, Math.round((totalMinutes / screenGoal) * 100));
  const screenDiff = screenGoal - totalMinutes;

  totalScreenTimeEl.textContent = formatDuration(totalMinutes);
  screenProgressFill.style.width = `${screenPct}%`;
  screenProgressTrack.setAttribute("aria-valuenow", String(screenPct));

  if (screenDiff >= 0) {
    screenRemainingEl.textContent = `${screenDiff} min left ${daySuffix}`;
    screenRemainingEl.classList.remove("over-limit");
    screenProgressFill.classList.remove("progress-over");
    screenProgressFill.classList.add("progress-indigo");
  } else {
    screenRemainingEl.textContent = `${Math.abs(screenDiff)} min over limit`;
    screenRemainingEl.classList.add("over-limit");
    screenProgressFill.classList.remove("progress-indigo");
    screenProgressFill.classList.add("progress-over");
  }

  // 2. Meals logged totals (Purple < goal, Green === goal, Red > goal)
  const totalMeals = dayData.foodEntries.length;
  const mealGoal = Math.max(1, store.mealGoal);
  const mealPct = Math.min(100, Math.round((totalMeals / mealGoal) * 100));
  const mealDiff = mealGoal - totalMeals;

  totalMealsEl.textContent = `${totalMeals} ${totalMeals === 1 ? "meal" : "meals"}`;
  mealProgressFill.style.width = `${mealPct}%`;
  mealProgressTrack.setAttribute("aria-valuenow", String(mealPct));

  mealsRemainingEl.classList.remove("status-purple", "status-emerald", "over-limit");
  mealProgressFill.classList.remove("progress-purple", "progress-emerald", "progress-over");
  foodPillEl.classList.remove("pill-purple", "pill-emerald", "pill-rose");

  if (totalMeals < mealGoal) {
    mealsRemainingEl.textContent = `${mealDiff} ${mealDiff === 1 ? "meal" : "meals"} remaining ${daySuffix}`;
    mealsRemainingEl.classList.add("status-purple");
    mealProgressFill.classList.add("progress-purple");
    foodPillEl.classList.add("pill-purple");
  } else if (totalMeals === mealGoal) {
    mealsRemainingEl.textContent = "Daily meal goal reached!";
    mealsRemainingEl.classList.add("status-emerald");
    mealProgressFill.classList.add("progress-emerald");
    foodPillEl.classList.add("pill-emerald");
  } else {
    const overBy = totalMeals - mealGoal;
    mealsRemainingEl.textContent = `Over limit (${overBy} ${overBy === 1 ? "meal" : "meals"} over)`;
    mealsRemainingEl.classList.add("over-limit");
    mealProgressFill.classList.add("progress-over");
    foodPillEl.classList.add("pill-rose");
  }

  // 3. Snapshot card
  screenCountEl.textContent = String(dayData.screenEntries.length);
  foodCountEl.textContent = String(dayData.foodEntries.length);

  if (dayData.screenEntries.length === 0 && dayData.foodEntries.length === 0) {
    dailyStatusNoteEl.textContent = "No entries logged for this day yet.";
  } else if (screenDiff < 0 || totalMeals > mealGoal) {
    dailyStatusNoteEl.textContent = "Heads up — a daily limit was exceeded on this day.";
  } else {
    dailyStatusNoteEl.textContent = "Looking great! Within daily targets.";
  }
}

function renderScreenList() {
  const { screenEntries } = getSelectedDayData();

  if (screenEntries.length === 0) {
    screenListEl.innerHTML = `<li class="empty-state">No screen time logged for this day.</li>`;
    return;
  }

  screenListEl.innerHTML = screenEntries
    .map(
      (entry) => `
      <li class="entry-item">
        <div class="entry-info">
          <span class="entry-name">${escapeHtml(entry.app)}</span>
          <span class="entry-meta">${escapeHtml(entry.category)} &middot; ${escapeHtml(entry.time)}</span>
        </div>
        <div class="entry-right">
          <span class="entry-value">${entry.minutes} min</span>
          <button
            type="button"
            class="delete-btn"
            data-type="screen"
            data-id="${entry.id}"
            aria-label="Delete ${escapeHtml(entry.app)}"
            title="Remove entry"
          >
            &times;
          </button>
        </div>
      </li>
    `
    )
    .join("");
}

function renderFoodList() {
  const { foodEntries } = getSelectedDayData();

  if (foodEntries.length === 0) {
    foodListEl.innerHTML = `<li class="empty-state">No meals logged for this day.</li>`;
    return;
  }

  foodListEl.innerHTML = foodEntries
    .map(
      (entry) => `
      <li class="entry-item">
        <div class="entry-info">
          <span class="entry-name">${escapeHtml(entry.name)}</span>
          <span class="entry-meta">${escapeHtml(entry.mealType)} &middot; ${escapeHtml(entry.time)}</span>
        </div>
        <div class="entry-right">
          <span class="entry-value">${escapeHtml(entry.quantity || "1 serving")}</span>
          <button
            type="button"
            class="delete-btn"
            data-type="food"
            data-id="${entry.id}"
            aria-label="Delete ${escapeHtml(entry.name)}"
            title="Remove entry"
          >
            &times;
          </button>
        </div>
      </li>
    `
    )
    .join("");
}

function renderBreakdownChart(container, entries, groupKey, valueKey, unit, colorMap, emptyMessage) {
  if (entries.length === 0) {
    container.innerHTML = `<p class="empty-state">${emptyMessage}</p>`;
    return;
  }

  const totals = {};
  let grandTotal = 0;

  for (const entry of entries) {
    const label = entry[groupKey];
    const value = valueKey ? entry[valueKey] : 1;
    totals[label] = (totals[label] || 0) + value;
    grandTotal += value;
  }

  const sorted = Object.entries(totals).sort((a, b) => b[1] - a[1]);

  container.innerHTML = sorted
    .map(([label, value]) => {
      const pct = Math.round((value / grandTotal) * 100);
      const barColor = colorMap[label] || "#64748b";
      const displayUnit = unit === "item" ? (value === 1 ? "item" : "items") : unit;
      return `
        <div class="chart-row">
          <div class="chart-row-header">
            <span class="chart-label">${escapeHtml(label)}</span>
            <span class="chart-value">${value.toLocaleString()} ${displayUnit} (${pct}%)</span>
          </div>
          <div class="chart-bar-track">
            <div class="chart-bar-fill" style="width: ${pct}%; background-color: ${barColor};"></div>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderHistory() {
  const dateKeys = Object.keys(store.days).sort((a, b) => b.localeCompare(a));

  if (dateKeys.length === 0) {
    historyListEl.innerHTML = `<li class="empty-state">Your saved days will appear here once you log entries.</li>`;
    return;
  }

  historyListEl.innerHTML = dateKeys
    .map((dateKey) => {
      const day = store.days[dateKey];
      const totalMins = (day.screenEntries || []).reduce((sum, e) => sum + e.minutes, 0);
      const totalMeals = (day.foodEntries || []).length;

      const screenPillClass = totalMins > store.screenGoal ? "pill-rose" : "pill-indigo";
      let mealPillClass = "pill-purple";
      if (totalMeals === store.mealGoal) mealPillClass = "pill-emerald";
      else if (totalMeals > store.mealGoal) mealPillClass = "pill-rose";

      const isActive = dateKey === selectedDate;

      return `
        <li>
          <button
            type="button"
            class="history-item-btn ${isActive ? "active-day" : ""}"
            data-history-date="${dateKey}"
          >
            <div class="history-date-row">
              <span class="history-date">${escapeHtml(formatFriendlyDate(dateKey))}</span>
              ${isActive ? `<span class="pill pill-indigo">Viewing</span>` : ""}
            </div>
            <div class="history-metrics">
              <span class="pill ${screenPillClass}">${formatDuration(totalMins)}</span>
              <span class="pill ${mealPillClass}">${totalMeals} ${totalMeals === 1 ? "meal" : "meals"}</span>
            </div>
          </button>
        </li>
      `;
    })
    .join("");
}

function renderAll() {
  const dayData = getSelectedDayData();
  renderDateHeader();
  renderSummary();
  renderScreenList();
  renderFoodList();
  renderBreakdownChart(
    screenChartEl,
    dayData.screenEntries,
    "category",
    "minutes",
    "min",
    SCREEN_COLORS,
    "Add screen time entries to see your category breakdown."
  );
  renderBreakdownChart(
    foodChartEl,
    dayData.foodEntries,
    "mealType",
    null,
    "item",
    FOOD_COLORS,
    "Add food entries to see your meal breakdown."
  );
  renderHistory();
  if (activeTab === "analytics") {
    renderAnalytics();
  }
}

// ---------- Analytics Engine & SVG Charts ----------

function getMonthLabel(monthKey) {
  const [year, month] = monthKey.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString(undefined, {
    month: "short",
    year: "numeric",
  });
}

function getAnalyticsDateKeys() {
  const today = getTodayKey();
  const allSavedKeys = Object.keys(store.days).sort();

  if (analyticsRange === "7d") {
    const keys = [];
    for (let i = 6; i >= 0; i -= 1) {
      keys.push(shiftDateKey(today, -i));
    }
    return {
      keys,
      mode: "daily",
      subtitle: `Last 7 days (${formatShortDate(keys[0])} – ${formatShortDate(keys[keys.length - 1])})`,
    };
  }

  if (analyticsRange === "30d") {
    const keys = [];
    for (let i = 29; i >= 0; i -= 1) {
      keys.push(shiftDateKey(today, -i));
    }
    return {
      keys,
      mode: "daily",
      subtitle: `Last 30 days (${formatShortDate(keys[0])} – ${formatShortDate(keys[keys.length - 1])})`,
    };
  }

  if (analyticsRange === "month") {
    const [year, month] = analyticsMonth.split("-").map(Number);
    const daysInMonth = new Date(year, month, 0).getDate();
    const keys = [];
    for (let d = 1; d <= daysInMonth; d += 1) {
      keys.push(`${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
    }
    return {
      keys,
      mode: "daily",
      subtitle: `Month of ${getMonthLabel(analyticsMonth)}`,
    };
  }

  // "all"
  const distinctMonths = [...new Set(allSavedKeys.map((k) => k.slice(0, 7)))].sort();
  if (distinctMonths.length > 1) {
    return {
      keys: allSavedKeys,
      months: distinctMonths,
      mode: "monthly",
      subtitle: `All saved history across ${distinctMonths.length} months`,
    };
  }

  return {
    keys: allSavedKeys,
    mode: "daily",
    subtitle:
      allSavedKeys.length > 0
        ? `All saved history (${allSavedKeys.length} ${allSavedKeys.length === 1 ? "day" : "days"})`
        : "No historical data saved yet",
  };
}

function renderSvgBarChart(container, items, options) {
  const { goalValue, unit, emptyMessage, colorFn, formatValue } = options;

  const hasAnyData = items.some((item) => item.value > 0);
  if (items.length === 0 || !hasAnyData) {
    container.innerHTML = `<p class="empty-state">${emptyMessage}</p>`;
    return;
  }

  const maxData = Math.max(...items.map((item) => item.value), goalValue || 0, 1);
  const yMax = Math.ceil(maxData * 1.15);

  const height = 220;
  const padTop = 24;
  const padBottom = 38;
  const padLeft = 14;
  const padRight = 14;
  const plotHeight = height - padTop - padBottom;

  const slotWidth = items.length <= 10 ? 54 : 34;
  const width = Math.max(400, padLeft + padRight + items.length * slotWidth);
  const barWidth = Math.max(14, Math.min(34, slotWidth - 12));

  // Optional goal reference line
  let goalLineSvg = "";
  if (goalValue && goalValue > 0) {
    const goalY = padTop + plotHeight - (goalValue / yMax) * plotHeight;
    goalLineSvg = `
      <line
        x1="${padLeft}"
        y1="${goalY.toFixed(1)}"
        x2="${width - padRight}"
        y2="${goalY.toFixed(1)}"
        stroke="var(--text-muted)"
        stroke-width="1.5"
        stroke-dasharray="5 5"
      />
      <text
        x="${width - padRight}"
        y="${Math.max(12, goalY - 5).toFixed(1)}"
        text-anchor="end"
        font-size="11"
        font-weight="600"
        fill="var(--text-secondary)"
      >
        Goal: ${goalValue}${unit ? " " + unit : ""}
      </text>
    `;
  }

  const barsSvg = items
    .map((item, idx) => {
      const centerX = padLeft + idx * slotWidth + slotWidth / 2;
      const barH = item.value > 0 ? Math.max(4, (item.value / yMax) * plotHeight) : 0;
      const x = centerX - barWidth / 2;
      const y = padTop + plotHeight - barH;
      const fill = colorFn(item.value);
      const labelText = formatValue ? formatValue(item.value) : String(item.value);
      const clickAttr = item.dateKey ? `data-history-date="${item.dateKey}" class="bar-clickable"` : "";

      return `
        <g ${clickAttr}>
          <title>${escapeHtml(item.tooltip)}</title>
          <rect
            x="${x.toFixed(1)}"
            y="${y.toFixed(1)}"
            width="${barWidth}"
            height="${barH.toFixed(1)}"
            rx="5"
            fill="${fill}"
          />
          ${
            item.value > 0
              ? `<text
                  x="${centerX.toFixed(1)}"
                  y="${Math.max(14, y - 6).toFixed(1)}"
                  text-anchor="middle"
                  font-size="11"
                  font-weight="600"
                  fill="var(--text-primary)"
                >${escapeHtml(labelText)}</text>`
              : ""
          }
          <text
            x="${centerX.toFixed(1)}"
            y="${height - 12}"
            text-anchor="middle"
            font-size="11"
            fill="var(--text-secondary)"
          >${escapeHtml(item.label)}</text>
        </g>
      `;
    })
    .join("");

  container.innerHTML = `
    <svg
      class="bar-chart-svg"
      viewBox="0 0 ${width} ${height}"
      role="img"
      aria-label="Bar chart"
    >
      <line
        x1="${padLeft}"
        y1="${padTop + plotHeight}"
        x2="${width - padRight}"
        y2="${padTop + plotHeight}"
        stroke="var(--border)"
        stroke-width="1"
      />
      ${goalLineSvg}
      ${barsSvg}
    </svg>
  `;
}

function renderSvgPieChart(container, totalsMap, colorMap, options) {
  const { centerValue, centerLabel, formatLegendValue, emptyMessage } = options;

  const entries = Object.entries(totalsMap)
    .filter(([, val]) => val > 0)
    .sort((a, b) => b[1] - a[1]);

  if (entries.length === 0) {
    container.innerHTML = `<p class="empty-state">${emptyMessage}</p>`;
    return;
  }

  const grandTotal = entries.reduce((sum, [, val]) => sum + val, 0);
  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  let cumulativeOffset = 0;

  const slicesSvg = entries
    .map(([label, value]) => {
      const fraction = value / grandTotal;
      const sliceLength = fraction * circumference;
      const color = colorMap[label] || "#64748b";
      const dashArray = `${sliceLength.toFixed(2)} ${(circumference - sliceLength).toFixed(2)}`;
      const dashOffset = (-cumulativeOffset).toFixed(2);
      cumulativeOffset += sliceLength;

      return `
        <circle
          cx="90"
          cy="90"
          r="${radius}"
          fill="transparent"
          stroke="${color}"
          stroke-width="26"
          stroke-dasharray="${dashArray}"
          stroke-dashoffset="${dashOffset}"
        >
          <title>${escapeHtml(label)}: ${Math.round(fraction * 100)}%</title>
        </circle>
      `;
    })
    .join("");

  const legendHtml = entries
    .map(([label, value]) => {
      const pct = Math.round((value / grandTotal) * 100);
      const color = colorMap[label] || "#64748b";
      return `
        <li class="pie-legend-item">
          <span class="pie-legend-left">
            <span class="pie-dot" style="background-color: ${color};"></span>
            <span>${escapeHtml(label)}</span>
          </span>
          <span class="pie-legend-right">${escapeHtml(formatLegendValue(value))} (${pct}%)</span>
        </li>
      `;
    })
    .join("");

  container.innerHTML = `
    <div class="pie-svg-wrap">
      <svg width="180" height="180" viewBox="0 0 180 180" role="img" aria-label="Pie chart">
        <circle cx="90" cy="90" r="${radius}" fill="transparent" stroke="var(--slate-soft)" stroke-width="26" />
        <g transform="rotate(-90 90 90)">
          ${slicesSvg}
        </g>
        <text x="90" y="86" text-anchor="middle" font-size="18" font-weight="700" fill="var(--text-primary)">
          ${escapeHtml(centerValue)}
        </text>
        <text x="90" y="105" text-anchor="middle" font-size="11" font-weight="500" fill="var(--text-secondary)">
          ${escapeHtml(centerLabel)}
        </text>
      </svg>
    </div>
    <ul class="pie-legend">${legendHtml}</ul>
  `;
}

function renderAnalytics() {
  const { keys, months, mode, subtitle } = getAnalyticsDateKeys();
  analyticsRangeSubtitleEl.textContent = subtitle;
  analyticsMonthPicker.classList.toggle("hidden", analyticsRange !== "month");
  analyticsMonthPicker.value = analyticsMonth;

  // Aggregate metrics across all dates in range
  let totalMinutes = 0;
  let totalMeals = 0;
  let trackedDays = 0;
  let screenWithinLimitDays = 0;
  let mealGoalHitDays = 0;
  let mealOverLimitDays = 0;

  const screenCategoryTotals = {};
  const foodMealTypeTotals = {};

  for (const dateKey of keys) {
    const day = store.days[dateKey];
    if (!day) continue;

    const screenEntries = day.screenEntries || [];
    const foodEntries = day.foodEntries || [];
    if (screenEntries.length === 0 && foodEntries.length === 0) continue;

    trackedDays += 1;

    const dayMins = screenEntries.reduce((sum, e) => sum + e.minutes, 0);
    const dayMeals = foodEntries.length;

    totalMinutes += dayMins;
    totalMeals += dayMeals;

    if (dayMins <= store.screenGoal) screenWithinLimitDays += 1;
    if (dayMeals === store.mealGoal) mealGoalHitDays += 1;
    if (dayMeals > store.mealGoal) mealOverLimitDays += 1;

    for (const e of screenEntries) {
      screenCategoryTotals[e.category] = (screenCategoryTotals[e.category] || 0) + e.minutes;
    }
    for (const e of foodEntries) {
      foodMealTypeTotals[e.mealType] = (foodMealTypeTotals[e.mealType] || 0) + 1;
    }
  }

  // Update KPI cards
  const avgMins = trackedDays > 0 ? Math.round(totalMinutes / trackedDays) : 0;
  const avgMeals = trackedDays > 0 ? (totalMeals / trackedDays).toFixed(1) : "0.0";

  kpiTotalScreenEl.textContent = formatDuration(totalMinutes);
  kpiAvgScreenEl.textContent = `Avg: ${formatDuration(avgMins)} / tracked day`;

  kpiTotalMealsEl.textContent = `${totalMeals} ${totalMeals === 1 ? "meal" : "meals"}`;
  kpiAvgMealsEl.textContent = `Avg: ${avgMeals} / tracked day`;

  kpiDaysTrackedEl.textContent = `${trackedDays} ${trackedDays === 1 ? "day" : "days"}`;
  kpiScreenAdherenceEl.textContent = `${screenWithinLimitDays} of ${trackedDays} within screen limit`;

  kpiMealHitsEl.textContent = `${mealGoalHitDays} ${mealGoalHitDays === 1 ? "day" : "days"}`;
  kpiMealOverEl.textContent = `${mealOverLimitDays} ${mealOverLimitDays === 1 ? "day" : "days"} over meal limit`;

  // Build Bar Chart series (monthly if All Time spans >1 month, else daily)
  let screenBars = [];
  let foodBars = [];

  if (mode === "monthly" && months) {
    screenTrendTitleEl.textContent = "Monthly Screen Time";
    foodTrendTitleEl.textContent = "Monthly Meals Logged";

    screenBars = months.map((monthKey) => {
      const mins = keys
        .filter((k) => k.startsWith(monthKey))
        .reduce(
          (sum, k) => sum + (store.days[k]?.screenEntries || []).reduce((s, e) => s + e.minutes, 0),
          0
        );
      return {
        label: getMonthLabel(monthKey).split(" ")[0],
        value: mins,
        tooltip: `${getMonthLabel(monthKey)}: ${formatDuration(mins)}`,
      };
    });

    foodBars = months.map((monthKey) => {
      const count = keys
        .filter((k) => k.startsWith(monthKey))
        .reduce((sum, k) => sum + (store.days[k]?.foodEntries || []).length, 0);
      return {
        label: getMonthLabel(monthKey).split(" ")[0],
        value: count,
        tooltip: `${getMonthLabel(monthKey)}: ${count} meals`,
      };
    });
  } else {
    screenTrendTitleEl.textContent = "Screen Time Trend (Daily)";
    foodTrendTitleEl.textContent = "Meals Logged Trend (Daily)";

    screenBars = keys.map((dateKey) => {
      const mins = (store.days[dateKey]?.screenEntries || []).reduce((s, e) => s + e.minutes, 0);
      const shortLabel =
        analyticsRange === "month"
          ? String(Number(dateKey.slice(8, 10)))
          : formatShortDate(dateKey).replace(" ", "\u00A0");
      return {
        dateKey,
        label: shortLabel,
        value: mins,
        tooltip: `${formatFriendlyDate(dateKey)}: ${formatDuration(mins)} (${mins} min)`,
      };
    });

    foodBars = keys.map((dateKey) => {
      const count = (store.days[dateKey]?.foodEntries || []).length;
      const shortLabel =
        analyticsRange === "month"
          ? String(Number(dateKey.slice(8, 10)))
          : formatShortDate(dateKey).replace(" ", "\u00A0");
      return {
        dateKey,
        label: shortLabel,
        value: count,
        tooltip: `${formatFriendlyDate(dateKey)}: ${count} ${count === 1 ? "meal" : "meals"}`,
      };
    });
  }

  renderSvgBarChart(analyticsScreenBarEl, screenBars, {
    goalValue: mode === "daily" ? store.screenGoal : null,
    unit: "m",
    emptyMessage: "No screen time logged in this period yet.",
    colorFn: (val) => (mode === "daily" && val > store.screenGoal ? "#e11d48" : "#4f46e5"),
    formatValue: (val) => (val >= 60 ? `${(val / 60).toFixed(1)}h` : `${val}m`),
  });

  renderSvgBarChart(analyticsFoodBarEl, foodBars, {
    goalValue: mode === "daily" ? store.mealGoal : null,
    unit: "",
    emptyMessage: "No meals logged in this period yet.",
    colorFn: (val) => {
      if (mode !== "daily") return "#059669";
      if (val > store.mealGoal) return "#e11d48";
      if (val === store.mealGoal) return "#059669";
      return "#7c3aed";
    },
  });

  // Render Pie / Donut Charts
  renderSvgPieChart(analyticsScreenPieEl, screenCategoryTotals, SCREEN_COLORS, {
    centerValue: formatDuration(totalMinutes),
    centerLabel: "Total Time",
    formatLegendValue: (mins) => formatDuration(mins),
    emptyMessage: "No screen time data in this period.",
  });

  renderSvgPieChart(analyticsFoodPieEl, foodMealTypeTotals, FOOD_COLORS, {
    centerValue: String(totalMeals),
    centerLabel: totalMeals === 1 ? "Meal" : "Meals",
    formatLegendValue: (count) => `${count} ${count === 1 ? "meal" : "meals"}`,
    emptyMessage: "No food entries in this period.",
  });
}

function switchTab(tabName) {
  activeTab = tabName;
  const isDashboard = tabName === "dashboard";

  tabDashboardBtn.classList.toggle("active", isDashboard);
  tabDashboardBtn.setAttribute("aria-selected", String(isDashboard));
  tabAnalyticsBtn.classList.toggle("active", !isDashboard);
  tabAnalyticsBtn.setAttribute("aria-selected", String(!isDashboard));

  viewDashboardEl.classList.toggle("hidden", !isDashboard);
  viewAnalyticsEl.classList.toggle("hidden", isDashboard);

  // Show daily date controls only on the Dashboard tab
  dashboardDateControlsEl.classList.toggle("hidden", !isDashboard);
  clearDayBtn.classList.toggle("hidden", !isDashboard);
  if (!isDashboard) {
    todayBtn.classList.add("hidden");
    renderAnalytics();
  } else {
    renderDateHeader();
  }
}

// ---------- Event Handlers ----------

tabDashboardBtn.addEventListener("click", () => switchTab("dashboard"));
tabAnalyticsBtn.addEventListener("click", () => switchTab("analytics"));

analyticsRangeBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    analyticsRange = btn.dataset.range;
    analyticsRangeBtns.forEach((b) => b.classList.toggle("active", b === btn));
    renderAnalytics();
  });
});

analyticsMonthPicker.addEventListener("change", () => {
  if (analyticsMonthPicker.value) {
    analyticsMonth = analyticsMonthPicker.value;
    renderAnalytics();
  }
});

function switchDate(newDateKey) {
  if (!newDateKey) return;
  selectedDate = newDateKey;
  renderAll();
}

prevDayBtn.addEventListener("click", () => {
  switchDate(shiftDateKey(selectedDate, -1));
});

nextDayBtn.addEventListener("click", () => {
  switchDate(shiftDateKey(selectedDate, 1));
});

datePicker.addEventListener("change", () => {
  if (datePicker.value) {
    switchDate(datePicker.value);
  }
});

todayBtn.addEventListener("click", () => {
  switchDate(getTodayKey());
});

// Add Screen Time entry for any chosen date
screenForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const entryDate = screenDateInput.value || selectedDate;
  const app = screenAppInput.value.trim();
  const category = screenCategoryInput.value;
  const minutes = Number.parseInt(screenMinutesInput.value, 10);

  if (!app || Number.isNaN(minutes) || minutes <= 0) return;

  const dayData = ensureDayData(entryDate);
  dayData.screenEntries.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    app,
    category,
    minutes,
    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
  });

  selectedDate = entryDate;
  saveStore();
  renderAll();

  screenAppInput.value = "";
  screenMinutesInput.value = "";
  screenDateInput.value = selectedDate;
  screenAppInput.focus();
});

// Add Food entry for any chosen date
foodForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const entryDate = foodDateInput.value || selectedDate;
  const name = foodNameInput.value.trim();
  const mealType = foodMealTypeInput.value;
  const quantity = foodQuantityInput.value.trim();

  if (!name || !quantity) return;

  const dayData = ensureDayData(entryDate);
  dayData.foodEntries.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    mealType,
    quantity,
    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
  });

  selectedDate = entryDate;
  saveStore();
  renderAll();

  foodNameInput.value = "";
  foodQuantityInput.value = "";
  foodDateInput.value = selectedDate;
  foodNameInput.focus();
});

// Delete entry or jump to a history date (event delegation)
document.addEventListener("click", (event) => {
  const deleteButton = event.target.closest(".delete-btn");
  if (deleteButton) {
    const { type, id } = deleteButton.dataset;
    const dayData = getSelectedDayData();

    if (type === "screen") {
      dayData.screenEntries = dayData.screenEntries.filter((item) => item.id !== id);
    } else if (type === "food") {
      dayData.foodEntries = dayData.foodEntries.filter((item) => item.id !== id);
    }

    saveStore();
    renderAll();
    return;
  }

  const historyButton = event.target.closest("[data-history-date]");
  if (historyButton) {
    switchDate(historyButton.dataset.historyDate);
    if (activeTab !== "dashboard") {
      switchTab("dashboard");
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
});

// Update Screen Time daily limit
screenGoalInput.addEventListener("change", () => {
  const value = Number.parseInt(screenGoalInput.value, 10);
  if (!Number.isNaN(value) && value >= 15) {
    store.screenGoal = value;
    saveStore();
    renderAll();
  }
});

// Update Daily Meal goal
mealGoalInput.addEventListener("change", () => {
  const value = Number.parseInt(mealGoalInput.value, 10);
  if (!Number.isNaN(value) && value >= 1) {
    store.mealGoal = value;
    saveStore();
    renderAll();
  }
});

// Clear all entries for selected day
clearDayBtn.addEventListener("click", () => {
  const dayData = getSelectedDayData();
  if (dayData.screenEntries.length === 0 && dayData.foodEntries.length === 0) return;

  const confirmed = window.confirm(
    `Clear all screen time and food entries for ${formatFriendlyDate(selectedDate)}?`
  );
  if (!confirmed) return;

  delete store.days[selectedDate];
  saveStore();
  renderAll();
});

// Export all history as JSON (iPadOS Edge / WebKit compatible download)
exportBtn.addEventListener("click", () => {
  const jsonText = JSON.stringify(store, null, 2);
  const blob = new Blob([jsonText], { type: "application/json" });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = `daypulse-backup-${getTodayKey()}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  // Delay revoking URL so iPadOS WebKit finishes starting the download
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

// Import history from JSON backup
importBtn.addEventListener("click", () => {
  importFileInput.value = "";
  importFileInput.click();
});

importFileInput.addEventListener("change", () => {
  const file = importFileInput.files && importFileInput.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    try {
      const imported = JSON.parse(String(reader.result));
      if (!imported || typeof imported !== "object" || typeof imported.days !== "object") {
        window.alert("This file does not look like a valid DayPulse backup.");
        return;
      }

      const mergeConfirmed = window.confirm(
        "Import this backup? Existing days with matching dates will be updated with the backup data."
      );
      if (!mergeConfirmed) return;

      store = {
        version: 2,
        screenGoal: Number(imported.screenGoal) || store.screenGoal,
        mealGoal: Number(imported.mealGoal) || store.mealGoal,
        days: {
          ...store.days,
          ...imported.days,
        },
      };

      screenGoalInput.value = store.screenGoal;
      mealGoalInput.value = store.mealGoal;
      saveStore();
      renderAll();
      window.alert("Backup imported successfully!");
    } catch {
      window.alert("Could not read that JSON file. Please choose a valid DayPulse backup.");
    }
  };
  reader.readAsText(file);
});

// ---------- Theme Toggle (Light / Dark Mode) ----------

function applyTheme(theme) {
  const isDark = theme === "dark";
  document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
  iconMoonEl.classList.toggle("hidden", isDark);
  iconSunEl.classList.toggle("hidden", !isDark);
  themeToggleBtn.setAttribute(
    "aria-label",
    isDark ? "Switch to light mode" : "Switch to dark mode"
  );
  themeToggleBtn.setAttribute(
    "title",
    isDark ? "Switch to light mode" : "Switch to dark mode"
  );
}

themeToggleBtn.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme") || "light";
  const next = current === "dark" ? "light" : "dark";
  applyTheme(next);
  safeSetItem(THEME_STORAGE_KEY, next);
});

// ---------- Initialize App ----------
applyTheme(safeGetItem(THEME_STORAGE_KEY) || "light");
if (!storageAvailable) {
  storageBannerEl.classList.remove("hidden");
}
screenGoalInput.value = store.screenGoal;
mealGoalInput.value = store.mealGoal;
renderAll();
