/**
 * Line chart — daily view, hourly drill-down, filter-aware via fetch_timeline.php
 */
document.addEventListener("DOMContentLoaded", function () {
  let currentMode = "day";
  let selectedDay = null;
  const eventsByDay = {};

  const searchInput = document.getElementById("filterSystemInput");
  const resetBtn = document.getElementById("resetBtn");
  const chartCanvas = document.getElementById("eventsTimeChart");
  const chartContainer = chartCanvas?.parentNode;
  const filterLabel = document.getElementById("linechartFilterLabel");
  const backBtn = document.getElementById("backToDays");
  let eventsTimeChart = null;

  if (!chartCanvas || typeof Chart === "undefined") return;

  const palette = {
    line: "#0f6e64",
    fill: "rgba(15, 110, 100, 0.12)",
    today: "#a33b3b",
    point: "#0f6e64",
  };

  function localYmd(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function rebuildEventsByDay() {
    Object.keys(eventsByDay).forEach((key) => delete eventsByDay[key]);
    Object.entries(window.eventsByHour || {}).forEach(([label, count]) => {
      const day = label.slice(0, 10);
      eventsByDay[day] = (eventsByDay[day] || 0) + count;
    });
  }

  rebuildEventsByDay();

  function buildFilterParams() {
    const filter = window.filterSystem?.currentFilter || {
      searchTerm: "",
      exactMatch: false,
      combinedFilters: [],
    };
    const params = new URLSearchParams();
    if (filter.searchTerm) params.set("q", filter.searchTerm);
    if (filter.exactMatch) params.set("exact", "1");
    if (filter.combinedFilters?.length) {
      params.set("filters", JSON.stringify(filter.combinedFilters));
    }
    return params;
  }

  function hasFilter() {
    const f = window.filterSystem?.currentFilter;
    return Boolean(f?.searchTerm?.trim()) || (f?.combinedFilters?.length > 0);
  }

  function setChartData(labels, values, label, xTitle, pointColors) {
    if (!eventsTimeChart) return;
    eventsTimeChart.data.labels = labels;
    eventsTimeChart.data.datasets[0].data = values;
    eventsTimeChart.data.datasets[0].label = label;
    eventsTimeChart.data.datasets[0].pointBackgroundColor = pointColors || labels.map(() => palette.point);
    eventsTimeChart.options.scales.x.title.text = xTitle;
    eventsTimeChart.update({ duration: 650, easing: "easeOutCubic" });
  }

  function windowDays() {
    const fromBootstrap = Number(window.UAD?.bootstrap?.windowDays);
    return Number.isFinite(fromBootstrap) && fromBootstrap > 0 ? fromBootstrap : 7;
  }

  function dailyFromBootstrap() {
    currentMode = "day";
    selectedDay = null;
    if (backBtn) backBtn.hidden = true;

    const span = windowDays();
    const today = new Date();
    const labels = [];
    const values = [];
    for (let i = span; i >= 0; i--) {
      const date = new Date(today);
      date.setDate(today.getDate() - i);
      const label = localYmd(date);
      labels.push(label);
      values.push(eventsByDay[label] || 0);
    }
    const todayLabel = localYmd(today);
    const pointColors = labels.map((label) => (label === todayLabel ? palette.today : palette.point));
    setChartData(labels, values, `Audit events (last ${span + 1} days)`, "Date", pointColors);
  }

  async function fetchTimeline(extra = {}) {
    const params = buildFilterParams();
    Object.entries(extra).forEach(([k, v]) => params.set(k, v));
    const response = await fetch(`${window.UAD.api.timeline}?${params.toString()}`, {
      headers: { Accept: "application/json", "X-Requested-With": "XMLHttpRequest" },
    });
    if (!response.ok) throw new Error("timeline HTTP " + response.status);
    const payload = await response.json();
    if (payload.status !== "success") throw new Error(payload.message || "timeline error");
    return payload.data;
  }

  async function drillDownToHours(day) {
    currentMode = "hour";
    selectedDay = day;
    if (backBtn) backBtn.hidden = false;
    try {
      const data = await fetchTimeline({ day });
      setChartData(
        data.labels,
        data.values,
        `Audit events for ${day}`,
        "Hour of day",
        data.labels.map(() => palette.point)
      );
    } catch (err) {
      console.error(err);
    }
  }

  async function refreshFilteredDaily() {
    currentMode = "day";
    selectedDay = null;
    if (backBtn) backBtn.hidden = true;
    try {
      const span = windowDays();
      const data = await fetchTimeline({ days: String(span) });
      const todayLabel = localYmd(new Date());
      const pointColors = data.labels.map((label) =>
        label === todayLabel ? palette.today : palette.point
      );
      setChartData(
        data.labels,
        data.values,
        hasFilter() ? "Audit events (filtered)" : `Audit events (last ${span + 1} days)`,
        "Date",
        pointColors
      );
    } catch (err) {
      console.error(err);
    }
  }

  function updateSearchInput(value) {
    if (!searchInput) return;
    searchInput.value = value;
    if (window.filterSystem) {
      window.filterSystem.currentFilter.searchTerm = value;
      window.filterSystem.currentFilter.exactMatch = false;
      window.filterSystem.currentFilter.combinedFilters = [];
      const exact = document.getElementById("exactMatchCheckbox");
      if (exact) exact.checked = false;
    }
    if (filterLabel) filterLabel.textContent = `Filter active: ${value}`;
    if (typeof window.applyCurrentFilter === "function") {
      window.applyCurrentFilter();
    } else {
      searchInput.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }

  const span = windowDays();
  const labels = [];
  const values = [];
  const today = new Date();
  for (let i = span; i >= 0; i--) {
    const date = new Date(today);
    date.setDate(today.getDate() - i);
    const label = localYmd(date);
    labels.push(label);
    values.push(eventsByDay[label] || 0);
  }

  if (values.every((val) => val === 0) && chartContainer) {
    chartContainer.innerHTML = '<p class="chart-empty">Currently no data to display</p>';
  } else {
    const todayLabel = localYmd(today);
    const pointColors = labels.map((label) => (label === todayLabel ? palette.today : palette.point));
    eventsTimeChart = new Chart(chartCanvas.getContext("2d"), {
      type: "line",
      data: {
        labels,
        datasets: [
          {
            label: `Audit events (last ${span + 1} days)`,
            data: values,
            borderColor: palette.line,
            backgroundColor: palette.fill,
            fill: true,
            tension: 0.28,
            pointRadius: 4,
            pointHoverRadius: 8,
            borderWidth: 2,
            pointBackgroundColor: pointColors,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 900, easing: "easeOutQuart" },
        scales: {
          x: {
            title: { display: true, text: "Date", color: "#3d4f5a" },
            ticks: { autoSkip: false, color: "#3d4f5a" },
            grid: { color: "rgba(20,32,40,0.06)" },
          },
          y: {
            title: { display: true, text: "Events", color: "#3d4f5a" },
            ticks: { color: "#3d4f5a", precision: 0 },
            grid: { color: "rgba(20,32,40,0.06)" },
            beginAtZero: true,
          },
        },
        plugins: {
          legend: { labels: { color: "#142028" } },
          tooltip: {
            callbacks: {
              title: (items) => items[0]?.label || "",
              label: (item) => `Events: ${item.formattedValue}`,
            },
          },
        },
      },
    });
  }

  chartCanvas.addEventListener("click", function (evt) {
    if (!eventsTimeChart) return;
    const points = eventsTimeChart.getElementsAtEventForMode(evt, "nearest", { intersect: true }, true);
    if (!points.length) return;
    const dateLabel = eventsTimeChart.data.labels[points[0].index];

    if (currentMode === "day") {
      selectedDay = dateLabel;
      drillDownToHours(selectedDay);
      updateSearchInput(selectedDay);
    } else if (currentMode === "hour") {
      updateSearchInput(`${selectedDay} ${String(dateLabel).slice(0, 2)}`);
    }
  });

  if (backBtn) {
    backBtn.addEventListener("click", () => {
      if (hasFilter()) refreshFilteredDaily();
      else {
        rebuildEventsByDay();
        dailyFromBootstrap();
      }
      if (filterLabel) filterLabel.textContent = "";
    });
  }

  document.addEventListener("uad:filter-changed", function () {
    if (!eventsTimeChart) return;
    if (!hasFilter()) {
      if (filterLabel) filterLabel.textContent = "";
      rebuildEventsByDay();
      dailyFromBootstrap();
      return;
    }
    const term = window.filterSystem.currentFilter.searchTerm || "";
    if (filterLabel) filterLabel.textContent = term ? `Filter active: ${term}` : "Filter active";
    if (currentMode === "hour" && selectedDay) {
      drillDownToHours(selectedDay);
    } else {
      refreshFilteredDaily();
    }
  });

  if (resetBtn) {
    resetBtn.addEventListener("click", function () {
      if (filterLabel) filterLabel.textContent = "";
      rebuildEventsByDay();
      dailyFromBootstrap();
    });
  }

  const toggleButton = document.getElementById("toggleLineChart");
  const lineChartContainer = document.getElementById("lineChartContainer");
  let isCollapsed = false;

  function applyLineChartState() {
    if (!lineChartContainer || !toggleButton) return;
    lineChartContainer.hidden = isCollapsed;
    const icon = toggleButton.querySelector("span");
    if (icon) icon.textContent = isCollapsed ? "Expand" : "Collapse";
    toggleButton.setAttribute("aria-expanded", isCollapsed ? "false" : "true");
  }

  fetch("fetch_session.php?linechart")
    .then((r) => r.text())
    .then((text) => {
      isCollapsed = text.trim() === "true";
      applyLineChartState();
    })
    .catch(() => applyLineChartState());

  toggleButton?.addEventListener("click", function () {
    isCollapsed = !isCollapsed;
    applyLineChartState();
    fetch("save_session.php", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "linechart_collapsed=" + (isCollapsed ? "1" : "0"),
    });
  });
});
