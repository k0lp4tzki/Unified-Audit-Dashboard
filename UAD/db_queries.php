<?php
/**
 * Legacy shim — heavy full-table loads were removed.
 * Prefer lib/AuditRepository.php and the /api/* endpoints.
 *
 * Kept so older includes do not fatally break; it no longer dumps
 * all recent entries into memory.
 */

declare(strict_types=1);

require_once __DIR__ . '/lib/AuditRepository.php';

if (!isset($connection) || !$connection) {
    throw new RuntimeException('Database connection not properly initialized');
}

$repo = new AuditRepository($connection);
$bootstrap = $repo->getDashboardBootstrap();

// Back-compat variables used by older templates
$auditResults = ['AUDIT_COUNT' => $bootstrap['counts']['total']];
$todayEntries = array_fill(0, $bootstrap['counts']['today'], null); // count-compatible only
$recentEntries = []; // intentionally empty — load via fetch_entries.php
$eventsByHour = $bootstrap['eventsByHour'];
$actionCounts = $bootstrap['pie']['actions'];
$dbUserCounts = $bootstrap['pie']['users'];
$sourceDatabaseCounts = $bootstrap['pie']['databases'];
$userhostCounts = $bootstrap['pie']['hosts'];
$columnKeys = AuditRepository::COLUMN_KEYS;
$timelineEntries = [];
