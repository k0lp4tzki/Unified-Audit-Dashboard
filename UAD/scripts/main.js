/**
 * Table + pagination — server-side paging via fetch_entries.php
 */
document.addEventListener("DOMContentLoaded", function () {
  const tableBody = document.getElementById("auditTableBody");
  const paginationContainer = document.querySelector(".pagination");
  const resultMeta = document.getElementById("resultMeta");
  const loadingEl = document.getElementById("tableLoading");

  window.rowsPerPage = 25;
  window.currentPage = 1;
  window.currentPageRecent = 1;
  window.filteredEntries = [];
  window.recentEntries = [];
  window.totalEntries = 0;
  window.totalPages = 0;
  window._entriesRequestId = 0;

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function setLoading(isLoading) {
    if (!loadingEl) return;
    loadingEl.hidden = !isLoading;
    loadingEl.classList.toggle("is-active", !!isLoading);
    tableBody.style.opacity = isLoading ? "0.45" : "1";
  }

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

  window.fetchEntries = async function (page = 1) {
    const requestId = ++window._entriesRequestId;
    const params = buildFilterParams();
    params.set("page", String(page));
    params.set("per_page", String(window.rowsPerPage));

    setLoading(true);
    try {
      const response = await fetch(`${window.UAD.api.entries}?${params.toString()}`, {
        headers: { Accept: "application/json", "X-Requested-With": "XMLHttpRequest" },
      });
      let payload = null;
      try {
        payload = await response.json();
      } catch (_parseErr) {
        throw new Error("HTTP " + response.status + " (non-JSON response)");
      }
      if (requestId !== window._entriesRequestId) return;

      if (!response.ok || payload.status !== "success") {
        throw new Error(payload.message || "HTTP " + response.status);
      }

      const data = payload.data;
      window.recentEntries = data.entries || [];
      window.filteredEntries = window.recentEntries;
      window.currentPage = data.page;
      window.currentPageRecent = data.page;
      window.totalEntries = data.total;
      window.totalPages = data.pages;
      window.rowsPerPage = data.perPage || window.rowsPerPage;

      renderRows(window.recentEntries);
      updatePagination(data.total, data.page, data.pages);
      updateResultMeta(data);

      document.dispatchEvent(new CustomEvent("uad:entries-loaded", { detail: data }));
    } catch (err) {
      console.error("Failed to load entries", err);
      if (requestId !== window._entriesRequestId) return;
      const detail = err && err.message ? err.message : "unknown error";
      tableBody.innerHTML = `<tr><td colspan="12" class="empty-state">Could not load audit events.<br><small>${detail.replace(/[<>&]/g, "")}</small></td></tr>`;
      if (resultMeta) resultMeta.textContent = "Load failed";
    } finally {
      if (requestId === window._entriesRequestId) setLoading(false);
    }
  };

  function renderRows(entries) {
    tableBody.innerHTML = "";

    if (!entries.length) {
      tableBody.innerHTML = `<tr><td colspan="12" class="empty-state">No matching audit events</td></tr>`;
      updatePagination(0, 1, 0);
      return;
    }

    const fragment = document.createDocumentFragment();
    entries.forEach((entry) => {
      const row = document.createElement("tr");
      row.innerHTML = `
        <td class="clickable-cell event-timestamp">${escapeHtml(entry.EVENT_TIMESTAMP)}</td>
        <td class="clickable-cell">${escapeHtml(entry.OS_USERNAME)}</td>
        <td class="clickable-cell">${escapeHtml(entry.USERHOST)}</td>
        <td class="clickable-cell">${escapeHtml(entry.DBUSERNAME)}</td>
        <td class="clickable-cell">${escapeHtml(entry.ACTION_NAME)}</td>
        <td class="return-code">${escapeHtml(entry.RETURN_CODE)}</td>
        <td class="clickable-cell">${escapeHtml(entry.CLIENT_PROGRAM_NAME)}</td>
        <td class="clickable-cell">${escapeHtml(entry.OS_PROCESS)}</td>
        <td class="clickable-cell">${escapeHtml(entry.SYSTEM_PRIVILEGE_USED || "N/A")}</td>
        <td class="clickable-cell username">${escapeHtml(entry.CURRENT_USER)}</td>
        <td class="clickable-cell">${escapeHtml(entry.UNIFIED_AUDIT_POLICIES)}</td>
        <td class="clickable-cell source-database">${escapeHtml(entry.SOURCE_DATABASE)}</td>
      `;
      fragment.appendChild(row);
    });
    tableBody.appendChild(fragment);

    if (typeof bindCellClickEvents === "function") bindCellClickEvents();
    if (typeof applyColumnVisibility === "function") applyColumnVisibility();
    if (typeof linkReturnCodes === "function") linkReturnCodes();
    if (typeof linkUsername === "function") linkUsername();
    if (typeof linkSourceDatabase === "function") linkSourceDatabase();
  }

  function updateResultMeta(data) {
    if (!resultMeta) return;
    const from = data.total === 0 ? 0 : (data.page - 1) * data.perPage + 1;
    const to = Math.min(data.page * data.perPage, data.total);
    resultMeta.textContent = `${from.toLocaleString()}–${to.toLocaleString()} of ${data.total.toLocaleString()}`;
  }

  function createPageLink(page, label, isActive) {
    const link = document.createElement("a");
    link.href = "#";
    link.className = "pagination-link" + (isActive ? " is-active" : "");
    link.dataset.page = String(page);
    link.innerHTML = label ?? String(page);
    if (isActive) link.setAttribute("aria-current", "page");
    return link;
  }

  function createEllipsis() {
    const span = document.createElement("span");
    span.className = "pagination-ellipsis";
    span.textContent = "…";
    return span;
  }

  function updatePagination(totalEntries, currentPage, totalPages) {
    if (!paginationContainer) return;
    paginationContainer.innerHTML = "";
    const pages = totalPages || Math.ceil(totalEntries / window.rowsPerPage);
    if (pages <= 1) return;

    if (currentPage > 1) {
      paginationContainer.appendChild(createPageLink(currentPage - 1, "&laquo;"));
    }

    let startPage = Math.max(1, currentPage - 2);
    let endPage = Math.min(pages, startPage + 4);
    if (endPage - startPage < 4) {
      startPage = Math.max(1, endPage - 4);
    }

    if (startPage > 1) {
      paginationContainer.appendChild(createPageLink(1, "1", currentPage === 1));
      if (startPage > 2) paginationContainer.appendChild(createEllipsis());
    }

    for (let i = startPage; i <= endPage; i++) {
      paginationContainer.appendChild(createPageLink(i, String(i), i === currentPage));
    }

    if (endPage < pages) {
      if (endPage < pages - 1) paginationContainer.appendChild(createEllipsis());
      paginationContainer.appendChild(createPageLink(pages, String(pages), currentPage === pages));
    }

    if (currentPage < pages) {
      paginationContainer.appendChild(createPageLink(currentPage + 1, "&raquo;"));
    }

    paginationContainer.querySelectorAll(".pagination-link").forEach((link) => {
      link.addEventListener("click", function (e) {
        e.preventDefault();
        const page = parseInt(this.dataset.page, 10);
        window.fetchEntries(page);
      });
    });
  }

  // Back-compat for older filter code paths
  window.updateTableData = function (entries, page) {
    if (Array.isArray(entries) && entries === window.recentEntries) {
      renderRows(entries);
      updatePagination(window.totalEntries, page || window.currentPage, window.totalPages);
      return;
    }
    window.fetchEntries(page || 1);
  };

  window.fetchEntries(1);
});
