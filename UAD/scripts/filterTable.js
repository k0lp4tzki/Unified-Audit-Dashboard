/**
 * Filter UI — combine / save / column toggles / click-to-filter
 * Filtering is applied server-side via window.fetchEntries().
 */
window.filterSystem = {
  currentFilter: JSON.parse(localStorage.getItem("lastActiveFilter")) || {
    searchTerm: "",
    exactMatch: false,
    combinedFilters: [],
  },
  savedFilters: JSON.parse(localStorage.getItem("savedFilters")) || {},
  columnVisibility: JSON.parse(localStorage.getItem("columnVisibility")) || {},
  columnKeys: [
    "EVENT_TIMESTAMP",
    "OS_USERNAME",
    "USERHOST",
    "DBUSERNAME",
    "ACTION_NAME",
    "RETURN_CODE",
    "CLIENT_PROGRAM_NAME",
    "OS_PROCESS",
    "SYSTEM_PRIVILEGE_USED",
    "CURRENT_USER",
    "UNIFIED_AUDIT_POLICIES",
    "SOURCE_DATABASE",
  ],
  columnTitles: {
    EVENT_TIMESTAMP: "Event Timestamp",
    OS_USERNAME: "OS User",
    USERHOST: "Host",
    DBUSERNAME: "DB User",
    ACTION_NAME: "Action",
    RETURN_CODE: "Return Code",
    CLIENT_PROGRAM_NAME: "Client Program",
    OS_PROCESS: "OS Process",
    SYSTEM_PRIVILEGE_USED: "Privilege",
    CURRENT_USER: "Current User",
    UNIFIED_AUDIT_POLICIES: "Audit Policies",
    SOURCE_DATABASE: "Source Database",
  },
};

let filterDebounceTimer = null;

document.addEventListener("DOMContentLoaded", function () {
  createFilterUI();
  initializeColumnVisibility();
  setupTableObserver();
  updateUI();
  setupKeyboardListener();
  // Initial table load is handled by main.js (reads currentFilter from localStorage).
});

function scheduleFilterApply(delay = 280) {
  clearTimeout(filterDebounceTimer);
  filterDebounceTimer = setTimeout(() => applyCurrentFilter(), delay);
}

function createFilterUI() {
  const container = document.createElement("div");
  container.className = "unified-filter-system";
  container.appendChild(createSearchSection());
  container.appendChild(createColumnsSection());

  const mount = document.getElementById("filterMount");
  if (mount) {
    mount.appendChild(container);
    return;
  }

  const tableContainer = document.getElementById("table-container");
  if (tableContainer?.parentNode) {
    tableContainer.parentNode.insertBefore(container, tableContainer);
  }
}

function createSearchSection() {
  const section = document.createElement("div");

  const searchRow = document.createElement("div");
  searchRow.className = "filter-search-row";

  const searchInput = document.createElement("input");
  searchInput.type = "search";
  searchInput.id = "filterSystemInput";
  searchInput.className = "filter-input";
  searchInput.placeholder = "Search across visible fields…";
  searchInput.value = window.filterSystem.currentFilter.searchTerm;
  searchInput.autocomplete = "off";

  const exactMatchCheckbox = document.createElement("input");
  exactMatchCheckbox.type = "checkbox";
  exactMatchCheckbox.id = "exactMatchCheckbox";
  exactMatchCheckbox.checked = window.filterSystem.currentFilter.exactMatch;

  const exactMatchLabel = document.createElement("label");
  exactMatchLabel.htmlFor = "exactMatchCheckbox";
  exactMatchLabel.textContent = "Exact";

  const exactMatchContainer = document.createElement("div");
  exactMatchContainer.className = "exact-match";
  exactMatchContainer.append(exactMatchCheckbox, exactMatchLabel);

  const saveBtn = document.createElement("button");
  saveBtn.type = "button";
  saveBtn.className = "btn-solid";
  saveBtn.textContent = "Save";
  saveBtn.onclick = saveCurrentFilter;

  const resetBtn = document.createElement("button");
  resetBtn.type = "button";
  resetBtn.className = "btn-danger";
  resetBtn.id = "resetBtn";
  resetBtn.textContent = "Clear";
  resetBtn.onclick = resetFilter;

  const combineBtn = document.createElement("button");
  combineBtn.type = "button";
  combineBtn.className = "btn-ghost btn-info";
  combineBtn.textContent = "+ Combine";
  combineBtn.setAttribute("aria-label", "Combine filter");
  combineBtn.onclick = addCombinedFilter;

  searchRow.append(searchInput, exactMatchContainer, saveBtn, resetBtn, combineBtn);

  const activeFilterDisplay = document.createElement("div");
  activeFilterDisplay.id = "activeFilterDisplay";

  const savedFiltersHeader = document.createElement("h5");
  savedFiltersHeader.className = "saved-filters-title";
  savedFiltersHeader.textContent = "Saved filters";

  const savedFiltersContainer = document.createElement("div");
  savedFiltersContainer.id = "savedFiltersContainer";
  savedFiltersContainer.className = "filter-chip-row";

  section.append(searchRow, activeFilterDisplay, savedFiltersHeader, savedFiltersContainer);

  searchInput.addEventListener("input", (e) => {
    window.filterSystem.currentFilter.searchTerm = e.target.value;
    scheduleFilterApply();
  });

  exactMatchCheckbox.addEventListener("change", (e) => {
    window.filterSystem.currentFilter.exactMatch = e.target.checked;
    scheduleFilterApply(80);
  });

  return section;
}

function createColumnsSection() {
  const section = document.createElement("div");
  section.className = "columns-block";

  const headerContainer = document.createElement("div");
  headerContainer.className = "columns-head";

  const header = document.createElement("h5");
  header.textContent = "Show columns";

  const resetLink = document.createElement("a");
  resetLink.href = "#";
  resetLink.textContent = "Show all";
  resetLink.onclick = function (e) {
    e.preventDefault();
    window.filterSystem.columnKeys.forEach((key) => {
      window.filterSystem.columnVisibility[key] = true;
    });
    document.querySelectorAll('#columnsContainer input[type="checkbox"]').forEach((checkbox) => {
      checkbox.checked = true;
    });
    localStorage.setItem("columnVisibility", JSON.stringify(window.filterSystem.columnVisibility));
    applyColumnVisibility();
  };

  headerContainer.append(header, resetLink);

  const columnsContainer = document.createElement("div");
  columnsContainer.id = "columnsContainer";

  window.filterSystem.columnKeys.forEach((columnKey) => {
    const checkboxId = `colToggle_${columnKey}`;
    const isChecked = window.filterSystem.columnVisibility[columnKey] !== false;

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.id = checkboxId;
    checkbox.checked = isChecked;
    checkbox.onchange = () => toggleColumnVisibility(columnKey);

    const label = document.createElement("label");
    label.htmlFor = checkboxId;
    label.textContent = window.filterSystem.columnTitles[columnKey] || columnKey;

    const container = document.createElement("label");
    container.className = "column-toggle";
    container.htmlFor = checkboxId;
    container.append(checkbox, label);
    columnsContainer.appendChild(container);
  });

  section.append(headerContainer, columnsContainer);
  return section;
}

function initializeColumnVisibility() {
  let needsSave = false;
  window.filterSystem.columnKeys.forEach((key) => {
    if (window.filterSystem.columnVisibility[key] === undefined) {
      window.filterSystem.columnVisibility[key] = true;
      needsSave = true;
    }
  });
  if (needsSave) {
    localStorage.setItem("columnVisibility", JSON.stringify(window.filterSystem.columnVisibility));
  }
}

function toggleColumnVisibility(columnKey) {
  window.filterSystem.columnVisibility[columnKey] = !window.filterSystem.columnVisibility[columnKey];
  localStorage.setItem("columnVisibility", JSON.stringify(window.filterSystem.columnVisibility));
  applyColumnVisibility();
}

function applyColumnVisibility() {
  const table = document.querySelector("#table-container table");
  if (!table) return;

  const headers = table.querySelectorAll("thead th");
  const rows = table.querySelectorAll("tbody tr");

  window.filterSystem.columnKeys.forEach((columnKey, index) => {
    const isVisible = window.filterSystem.columnVisibility[columnKey] !== false;
    if (headers[index]) headers[index].style.display = isVisible ? "" : "none";
    rows.forEach((row) => {
      if (row.cells[index]) row.cells[index].style.display = isVisible ? "" : "none";
    });
  });
}
window.applyColumnVisibility = applyColumnVisibility;

function setupKeyboardListener() {
  const filterInput = document.getElementById("filterSystemInput");
  if (!filterInput) return;

  filterInput.addEventListener("keydown", function (e) {
    if (e.key === "+" && !e.shiftKey) {
      e.preventDefault();
      triggerFilterAnimation();
      addCombinedFilter();
    }
    if (e.key === "Enter") {
      e.preventDefault();
      applyCurrentFilter();
    }
    if (e.key === "Escape") {
      resetFilter();
    }
  });
}

function addCombinedFilter() {
  const filterInput = document.getElementById("filterSystemInput");
  let currentTerm = filterInput.value.trim();

  if (!localStorage.getItem("combineHintShown")) {
    showFirstFilterHint();
    localStorage.setItem("combineHintShown", "true");
  }

  if (currentTerm.endsWith("+")) {
    currentTerm = currentTerm.slice(0, -1).trim();
    filterInput.value = currentTerm;
  }

  if (!currentTerm) {
    showQuickToast("Missing keyword", "error");
    return;
  }

  window.filterSystem.currentFilter.combinedFilters.push({
    term: currentTerm,
    exact: document.getElementById("exactMatchCheckbox").checked,
  });

  filterInput.value = "";
  window.filterSystem.currentFilter.searchTerm = "";
  filterInput.focus();
  applyCurrentFilter();
}

function showFirstFilterHint() {
  const hint = document.createElement("div");
  hint.className = "first-filter-hint";
  hint.innerHTML = `
    <span>Tip: press <strong>+</strong> to combine filters (AND)</span>
    <button type="button" class="close-hint" aria-label="Dismiss">&times;</button>
  `;
  document.querySelector(".unified-filter-system")?.appendChild(hint);
  hint.querySelector(".close-hint")?.addEventListener("click", () => {
    hint.style.opacity = "0";
    setTimeout(() => hint.remove(), 300);
  });
}

function triggerFilterAnimation() {
  const btn = document.querySelector("button.btn-info");
  if (!btn) return;
  btn.classList.add("btn-pulse");
  setTimeout(() => btn.classList.remove("btn-pulse"), 300);
}

function showQuickToast(message, type = "info") {
  const toast = document.createElement("div");
  toast.className = `quick-toast ${type}`;
  toast.textContent = message;
  toast.setAttribute("role", "status");
  document.body.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = "0";
    setTimeout(() => toast.remove(), 300);
  }, 2500);
}

function clearCombinedFilters() {
  window.filterSystem.currentFilter.combinedFilters = [];
  applyCurrentFilter();
}

window.removeCombinedFilter = function (index) {
  window.filterSystem.currentFilter.combinedFilters.splice(index, 1);
  applyCurrentFilter();
};

function applyCurrentFilter() {
  localStorage.setItem("lastActiveFilter", JSON.stringify(window.filterSystem.currentFilter));
  updateUI();
  if (typeof window.fetchEntries === "function") {
    window.fetchEntries(1);
  }
  document.dispatchEvent(
    new CustomEvent("uad:filter-changed", { detail: window.filterSystem.currentFilter })
  );
}
window.applyCurrentFilter = applyCurrentFilter;

function resetFilter() {
  window.filterSystem.currentFilter = {
    searchTerm: "",
    exactMatch: false,
    combinedFilters: [],
  };
  const input = document.getElementById("filterSystemInput");
  const exact = document.getElementById("exactMatchCheckbox");
  if (input) input.value = "";
  if (exact) exact.checked = false;
  applyCurrentFilter();
}

function saveCurrentFilter() {
  const filterName = prompt("Enter name for filter:");
  if (!filterName) return;

  if (
    window.filterSystem.savedFilters[filterName] &&
    !confirm(`Filter "${filterName}" already exists. Overwrite?`)
  ) {
    return;
  }

  window.filterSystem.savedFilters[filterName] = {
    ...window.filterSystem.currentFilter,
    combinedFilters: [...window.filterSystem.currentFilter.combinedFilters],
  };
  localStorage.setItem("savedFilters", JSON.stringify(window.filterSystem.savedFilters));
  updateUI();
}

function updateUI() {
  updateActiveFilterDisplay();
  updateSavedFiltersDisplay();
}

function escapeHtml(unsafe) {
  return String(unsafe)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function updateActiveFilterDisplay() {
  const display = document.getElementById("activeFilterDisplay");
  if (!display) return;
  const { searchTerm, exactMatch, combinedFilters } = window.filterSystem.currentFilter;

  let html = "";
  if (searchTerm) {
    html += `<div style="margin-bottom:5px">
      <strong>Primary:</strong>
      <span style="color:var(--accent-deep)">${escapeHtml(searchTerm)}</span>
      <span class="badge ${exactMatch ? "bg-primary" : "bg-secondary"}">${exactMatch ? "exact" : "contains"}</span>
    </div>`;
  }

  if (combinedFilters.length > 0) {
    html += `<div><strong>Combined:</strong></div>`;
    combinedFilters.forEach((filter, index) => {
      html += `<div style="margin:3px 0 3px 10px">
        ${index + 1}. ${escapeHtml(filter.term)}
        <span class="badge ${filter.exact ? "bg-primary" : "bg-secondary"}">${filter.exact ? "exact" : "contains"}</span>
        <a href="#" onclick="removeCombinedFilter(${index}); return false;" style="color:var(--danger); margin-left:5px">×</a>
      </div>`;
    });
    html += `<a href="#" onclick="clearCombinedFilters(); return false;" style="font-size:0.8em">Remove all</a>`;
  }

  display.innerHTML = html || "<em>No active filter</em>";
}

window.clearCombinedFilters = clearCombinedFilters;

function updateSavedFiltersDisplay() {
  const container = document.getElementById("savedFiltersContainer");
  if (!container) return;
  container.innerHTML = "";

  const names = Object.keys(window.filterSystem.savedFilters);
  if (!names.length) {
    container.innerHTML = '<div style="color:var(--ink-faint)">No saved filters yet</div>';
    return;
  }

  names.forEach((name) => {
    const filter = window.filterSystem.savedFilters[name];
    const filterItem = document.createElement("div");
    filterItem.className = "saved-filter-item";

    const nameSpan = document.createElement("span");
    nameSpan.textContent = name;
    nameSpan.onclick = () => loadSavedFilter(name);

    const badge = document.createElement("span");
    badge.className = "badge " + (filter.exactMatch ? "bg-primary" : "bg-secondary");
    badge.textContent = filter.exactMatch ? "exact" : "contains";

    const deleteBtn = document.createElement("span");
    deleteBtn.innerHTML = "&times;";
    deleteBtn.style.cssText = "color:var(--danger); cursor:pointer; font-weight:bold;";
    deleteBtn.onclick = (e) => {
      e.stopPropagation();
      deleteSavedFilter(name);
    };

    filterItem.append(nameSpan, badge, deleteBtn);
    container.append(filterItem);
  });
}

function loadSavedFilter(name) {
  const filter = window.filterSystem.savedFilters[name];
  if (!filter) return;
  window.filterSystem.currentFilter = {
    searchTerm: filter.searchTerm || "",
    exactMatch: !!filter.exactMatch,
    combinedFilters: Array.isArray(filter.combinedFilters) ? [...filter.combinedFilters] : [],
  };
  document.getElementById("filterSystemInput").value = filter.searchTerm || "";
  document.getElementById("exactMatchCheckbox").checked = !!filter.exactMatch;
  applyCurrentFilter();
}

function deleteSavedFilter(name) {
  if (!confirm(`Delete filter "${name}"?`)) return;
  delete window.filterSystem.savedFilters[name];
  localStorage.setItem("savedFilters", JSON.stringify(window.filterSystem.savedFilters));
  updateUI();
}

function setupTableObserver() {
  const root = document.getElementById("table-container");
  if (!root) return;
  const observer = new MutationObserver(() => {
    applyColumnVisibility();
    bindCellClickEvents();
  });
  observer.observe(root, { childList: true, subtree: true });
}

function bindCellClickEvents() {
  document.querySelectorAll(".clickable-cell").forEach((cell) => {
    cell.onclick = function () {
      const columnIndex = cell.cellIndex;
      const columnKey = window.filterSystem.columnKeys[columnIndex];
      let cellValue = cell.textContent.trim();

      if (columnKey === "EVENT_TIMESTAMP") {
        cellValue = cellValue.substring(0, 13);
      } else if (columnKey === "RETURN_CODE") {
        cellValue = cellValue.replace(/^ORA-/i, "");
      }

      window.filterSystem.currentFilter = {
        searchTerm: cellValue,
        exactMatch: columnKey !== "EVENT_TIMESTAMP" && columnKey !== "RETURN_CODE",
        combinedFilters: [],
      };

      document.getElementById("filterSystemInput").value = cellValue;
      document.getElementById("exactMatchCheckbox").checked =
        window.filterSystem.currentFilter.exactMatch;
      applyCurrentFilter();
    };
  });
}
window.bindCellClickEvents = bindCellClickEvents;

window.setFilter = function (cell) {
  bindCellClickEvents();
  cell.click();
};

window.setFilterByChart = function (filterValue) {
  window.filterSystem.currentFilter = {
    searchTerm: filterValue,
    exactMatch: false,
    combinedFilters: [],
  };
  document.getElementById("filterSystemInput").value = filterValue;
  document.getElementById("exactMatchCheckbox").checked = false;
  applyCurrentFilter();
};

window.toggleColumn = function (columnKey, visible) {
  window.filterSystem.columnVisibility[columnKey] = visible;
  localStorage.setItem("columnVisibility", JSON.stringify(window.filterSystem.columnVisibility));
  applyColumnVisibility();
};
