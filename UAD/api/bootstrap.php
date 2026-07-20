<?php
/**
 * Lightweight dashboard bootstrap: counts + chart aggregates (no table dump).
 */

declare(strict_types=1);

require_once __DIR__ . '/../lib/AuditRepository.php';

try {
    $connection = uad_connect();
    $repo = new AuditRepository($connection);
    $data = $repo->getDashboardBootstrap();
    oci_close($connection);

    uad_json([
        'status' => 'success',
        'data' => $data,
    ]);
} catch (Throwable $e) {
    error_log('UAD bootstrap API: ' . $e->getMessage());
    uad_json_error('Failed to load dashboard bootstrap', 500);
}
