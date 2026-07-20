# Unified Audit Dashboard

Web interface to view and filter Oracle Unified Auditing data.

> Hobby project under the MIT License — no warranty or official support.  
> Originally built with early ChatGPT assistance; this branch is a structural rewrite focused on performance and a cleaner UI.

---

## What’s new on `cursor/uad-rewrite-b3ee`

### Performance
The previous version loaded **all** recent failed-audit rows into PHP arrays, embedded them as a giant JSON blob in the page, and filtered in the browser. Large trails could exhaust PHP memory or freeze the tab.

The rewrite:
- loads only **aggregates** (counts, pie charts, hourly series) on first paint
- fetches table rows via **`api/entries.php`** with **server-side paging + filtering**
- refreshes the line chart via **`api/timeline.php`** using the same filter

### Kept features
- Failed-audit table with click-to-filter cells
- Combined / saved filters, exact match, column visibility
- Collapsible pie-chart sidebar
- Line chart with day → hour drill-down
- Monthly report
- LDAP login (optional), ORA-code / OEM / ITSM link helpers

### Design
Ops-console look: IBM Plex Sans/Mono, slate + teal palette, light grid background — not a generic “AI dashboard” theme.

---

## Project structure

| Path | Purpose |
|:---|:---|
| `UAD/lib/AuditRepository.php` | Oracle queries (paging, filters, aggregates) |
| `UAD/lib/bootstrap.php` | Connection + JSON helpers |
| `UAD/api/entries.php` | Paginated / filtered events |
| `UAD/api/timeline.php` | Line-chart series (daily / hourly) |
| `UAD/api/bootstrap.php` | Optional JSON bootstrap for counts/charts |
| `UAD/scripts/filterTable.js` | Filter UI (combine, save, columns) |
| `UAD/scripts/main.js` | Table rendering + API paging |
| `UAD/scripts/linechart.js` | Timeline chart |
| `UAD/scripts/piecharts.js` | Sidebar pies |
| `UAD/scripts/sidebar.js` | Sidebar collapse state |
| `UAD/db_queries.php` | Legacy shim (no full-table dump) |
| `UAD/SQL/` | Dashboard table / sync procedures |

See [install.md](install.md) for Apache / PHP OCI8 / Oracle setup.

---

## License

MIT License — see [LICENSE](LICENSE).

## Support

☕ [Buy me a coffee](https://buymeacoffee.com/denniskolpatzki)  
💸 [Donate via PayPal](https://paypal.me/MindFck)

---

(c) 2025 [Dennis Kolpatzki](https://github.com/k0lp4tzki)
