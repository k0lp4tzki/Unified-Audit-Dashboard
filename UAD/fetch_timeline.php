<?php
/**
 * Timeline / line-chart data JSON API.
 *
 * Query params:
 *   q, exact, filters — same as entries API
 *   day=YYYY-MM-DD — optional hourly drill-down for one day
 *   days=7 — lookback for daily mode
 */

declare(strict_types=1);

require_once __DIR__ . '/lib/AuditRepository.php';

try {
    $connection = uad_connect();
    $repo = new AuditRepository($connection);
    $filter = AuditRepository::parseFilter($_GET);

    $day = isset($_GET['day']) ? trim((string)$_GET['day']) : '';
    if ($day !== '') {
        $result = $repo->getHourlyTimeline($day, $filter);
    } else {
        $days = max(1, min(90, (int)($_GET['days'] ?? AuditRepository::WINDOW_DAYS)));
        $result = $repo->getTimeline($filter, $days);
    }

    oci_close($connection);

    uad_json([
        'status' => 'success',
        'data' => $result,
    ]);
} catch (InvalidArgumentException $e) {
    uad_json_error($e->getMessage(), 400);
} catch (Throwable $e) {
    error_log('UAD timeline API: ' . $e->getMessage());
    uad_json_error('Failed to load timeline: ' . $e->getMessage(), 500);
}
