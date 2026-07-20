<?php
/**
 * Unified Audit Dashboard
 *
 * (c) 2025 Dennis Kolpatzki (github.com/k0lp4tzki)
 *
 * Licensed under the MIT License.
 */

declare(strict_types=1);

session_start();

header('Cache-Control: no-store');

require_once __DIR__ . '/lib/AuditRepository.php';

$startTime = microtime(true);
$bootstrap = null;
$dbError = null;

try {
    $connection = uad_connect();
    $repo = new AuditRepository($connection);
    $bootstrap = $repo->getDashboardBootstrap();
    oci_close($connection);
    error_log('UAD bootstrap loaded in ' . round(microtime(true) - $startTime, 3) . 's');
} catch (Throwable $e) {
    error_log('UAD index error: ' . $e->getMessage());
    $dbError = 'Database connection or query failed. Check Oracle connectivity and config/db.php.';
}

// Legacy ajax query param → new entries API
if (isset($_GET['ajax'])) {
    header('Location: fetch_entries.php?' . http_build_query([
        'page' => $_GET['page'] ?? 1,
        'per_page' => $_GET['per_page'] ?? 25,
        'q' => $_GET['q'] ?? '',
    ]));
    exit;
}

include __DIR__ . '/index.html';
