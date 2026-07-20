<?php
/**
 * Paginated / filtered audit entries JSON API.
 *
 * Query params:
 *   page, per_page, q, exact, filters (JSON array of {term, exact})
 */

declare(strict_types=1);

require_once __DIR__ . '/lib/AuditRepository.php';

try {
    $connection = uad_connect();
    $repo = new AuditRepository($connection);

    $filter = AuditRepository::parseFilter($_GET);
    $page = max(1, (int)($_GET['page'] ?? 1));
    $perPage = (int)($_GET['per_page'] ?? 25);

    $result = $repo->getEntries($filter, $page, $perPage);
    oci_close($connection);

    uad_json([
        'status' => 'success',
        'data' => $result,
    ]);
} catch (Throwable $e) {
    error_log('UAD entries API: ' . $e->getMessage());
    // Surface Oracle/PHP detail so dashboard debugging is possible.
    uad_json_error('Failed to load audit entries: ' . $e->getMessage(), 500);
}
