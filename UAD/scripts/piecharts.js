/**
 * Sidebar pie charts — click to filter / click again to clear
 */
document.addEventListener("DOMContentLoaded", function () {
  let activeFilter = null;
  const colors = ["#0f6e64", "#2f5d8c", "#b8860b", "#8a4b2e", "#4a6670", "#5c7a6e"];

  function emptyChart(canvasId) {
    const canvas = document.getElementById(canvasId);
    if (!canvas?.parentNode) return;
    canvas.parentNode.innerHTML = '<p class="chart-empty">No data</p>';
  }

  function makePie(canvasId, labels, data) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    if (!data || data.length === 0) {
      emptyChart(canvasId);
      return;
    }

    new Chart(canvas.getContext("2d"), {
      type: "pie",
      data: {
        labels,
        datasets: [
          {
            data,
            backgroundColor: colors.slice(0, data.length),
            borderColor: "#f5f7f5",
            borderWidth: 2,
          },
        ],
      },
      options: {
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: "bottom",
            labels: {
              boxWidth: 10,
              font: { size: 10, family: "IBM Plex Sans" },
              color: "#3d4f5a",
            },
          },
        },
        animation: {
          animateRotate: true,
          duration: 850,
        },
        onClick: function (_event, elements) {
          if (!elements.length) return;
          handleChartClick(labels[elements[0].index]);
        },
      },
    });
  }

  makePie("auditTypesChart", window.actionLabels || [], window.actionData || []);
  makePie("dbUsersChart", window.dbUserLabels || [], window.dbUserData || []);
  makePie("sourceDatabaseChart", window.sourceDatabaseLabels || [], window.sourceDatabaseData || []);
  makePie("userhostChart", window.userhostLabels || [], window.userhostData || []);

  function handleChartClick(clickedLabel) {
    if (activeFilter === clickedLabel) {
      resetAllFilters();
      activeFilter = null;
      return;
    }
    if (typeof window.setFilterByChart === "function") {
      window.setFilterByChart(clickedLabel);
    }
    activeFilter = clickedLabel;
  }

  function resetAllFilters() {
    const searchInput = document.getElementById("filterSystemInput");
    const resetBtn = document.getElementById("resetBtn");
    if (resetBtn) {
      resetBtn.click();
      return;
    }
    if (searchInput) {
      searchInput.value = "";
      if (window.filterSystem) {
        window.filterSystem.currentFilter = {
          searchTerm: "",
          exactMatch: false,
          combinedFilters: [],
        };
      }
      if (typeof window.applyCurrentFilter === "function") {
        window.applyCurrentFilter();
      }
    }
  }

  document.addEventListener("uad:filter-changed", function (e) {
    const term = e.detail?.searchTerm || "";
    if (!term) activeFilter = null;
  });
});
