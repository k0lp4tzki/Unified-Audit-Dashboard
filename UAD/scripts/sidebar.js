document.addEventListener("DOMContentLoaded", function () {
  const sidebar = document.getElementById("sidebar");
  const toggleButton = document.getElementById("toggleSidebar");
  if (!sidebar || !toggleButton) return;

  function applySidebarState(isCollapsed) {
    sidebar.classList.toggle("collapsed", isCollapsed);
    document.body.classList.toggle("sidebar-collapsed", isCollapsed);
    toggleButton.textContent = isCollapsed ? "»" : "«";
    toggleButton.setAttribute("aria-expanded", isCollapsed ? "false" : "true");
  }

  function toggleSidebar() {
    const isCollapsed = !sidebar.classList.contains("collapsed");
    localStorage.setItem("sidebarCollapsed", isCollapsed ? "1" : "0");
    fetch("save_session.php", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "sidebar_collapsed=" + (isCollapsed ? "1" : "0"),
    }).catch(() => {});
    applySidebarState(isCollapsed);
  }

  toggleButton.addEventListener("click", toggleSidebar);

  const storedState = localStorage.getItem("sidebarCollapsed");
  if (storedState !== null) {
    applySidebarState(storedState === "1");
    return;
  }

  fetch("fetch_session.php?sidebar")
    .then((response) => response.text())
    .then((state) => {
      const isCollapsed = state.trim() === "true" || state.trim() === "1";
      localStorage.setItem("sidebarCollapsed", isCollapsed ? "1" : "0");
      applySidebarState(isCollapsed);
    })
    .catch(() => applySidebarState(false));
});
