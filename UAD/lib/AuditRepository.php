<?php
/**
 * Audit data access — server-side paging, filtering, and aggregates.
 * Keeps large result sets out of PHP memory and out of the browser.
 */

declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';

final class AuditRepository
{
    public const COLUMN_KEYS = [
        'EVENT_TIMESTAMP',
        'OS_USERNAME',
        'USERHOST',
        'DBUSERNAME',
        'ACTION_NAME',
        'RETURN_CODE',
        'CLIENT_PROGRAM_NAME',
        'OS_PROCESS',
        'SYSTEM_PRIVILEGE_USED',
        'CURRENT_USER',
        'UNIFIED_AUDIT_POLICIES',
        'SOURCE_DATABASE',
    ];

    /**
     * Shared lookback for table + line chart (days before today, inclusive of today).
     * Must stay aligned so chart clicks always resolve in the table.
     */
    public const WINDOW_DAYS = 7;

    /** @var resource */
    private $connection;

    /** Lookback window for the live table / timeline (days). */
    private int $entryDays;

    public function __construct($connection, int $entryDays = self::WINDOW_DAYS)
    {
        $this->connection = $connection;
        $this->entryDays = max(1, $entryDays);
    }

    /**
     * Parse filter payload from request (GET/JSON).
     *
     * @param array<string, mixed> $input
     * @return array{searchTerm: string, exactMatch: bool, combinedFilters: array<int, array{term: string, exact: bool}>}
     */
    public static function parseFilter(array $input): array
    {
        $searchTerm = trim((string)($input['q'] ?? $input['searchTerm'] ?? ''));
        $exactMatch = filter_var($input['exact'] ?? $input['exactMatch'] ?? false, FILTER_VALIDATE_BOOLEAN);

        $combined = [];
        $rawCombined = $input['filters'] ?? $input['combinedFilters'] ?? [];

        if (is_string($rawCombined) && $rawCombined !== '') {
            $decoded = json_decode($rawCombined, true);
            if (is_array($decoded)) {
                $rawCombined = $decoded;
            }
        }

        if (is_array($rawCombined)) {
            foreach ($rawCombined as $item) {
                if (is_string($item)) {
                    $term = trim($item);
                    if ($term !== '') {
                        $combined[] = ['term' => $term, 'exact' => false];
                    }
                    continue;
                }
                if (!is_array($item)) {
                    continue;
                }
                $term = trim((string)($item['term'] ?? ''));
                if ($term === '') {
                    continue;
                }
                $combined[] = [
                    'term' => $term,
                    'exact' => filter_var($item['exact'] ?? false, FILTER_VALIDATE_BOOLEAN),
                ];
            }
        }

        return [
            'searchTerm' => $searchTerm,
            'exactMatch' => $exactMatch,
            'combinedFilters' => $combined,
        ];
    }

    /**
     * Dashboard bootstrap payload: counts + chart aggregates only (no table dump).
     *
     * @return array<string, mixed>
     */
    public function getDashboardBootstrap(): array
    {
        return [
            'counts' => [
                'today' => $this->countTodayFailures(),
                'total' => $this->countAll(),
            ],
            'eventsByHour' => $this->getEventsByHour($this->entryDays),
            'pie' => [
                'actions' => $this->getTopCounts('action_name', 'ACTION_NAME', 'ACTION_COUNT', 2, 5),
                'users' => $this->getTopCounts('dbusername', 'DBUSERNAME', 'USER_COUNT', 2, 5),
                'databases' => $this->getTopCounts('source_database', 'SOURCE_DATABASE', 'SOURCE_COUNT', 2, 5),
                'hosts' => $this->getTopCounts('userhost', 'USERHOST', 'USERHOST_COUNT', 3, 5),
            ],
            'columns' => self::COLUMN_KEYS,
            'windowDays' => $this->entryDays,
        ];
    }

    /**
     * Paginated, filtered audit entries.
     *
     * @param array{searchTerm: string, exactMatch: bool, combinedFilters: array} $filter
     * @return array{entries: array, page: int, perPage: int, total: int, pages: int}
     */
    public function getEntries(array $filter, int $page = 1, int $perPage = 25): array
    {
        $page = max(1, $page);
        $perPage = min(100, max(10, $perPage));
        $offset = ($page - 1) * $perPage;
        // ROWNUM upper bound is exclusive end index (offset + page size).
        $rowMax = $offset + $perPage;

        [$whereSql, $params] = $this->buildEntryWhere($filter);

        $countSql = "SELECT COUNT(*) AS TOTAL_COUNT FROM DASHBOARD WHERE {$whereSql}";
        $countStmt = uad_execute($this->connection, $countSql, $params);
        $countRow = oci_fetch_assoc($countStmt);
        $total = (int)($countRow['TOTAL_COUNT'] ?? 0);
        oci_free_statement($countStmt);

        // Classic ROWNUM paging — widely compatible (avoids OFFSET quirks / older clients).
        $dataSql = "
            SELECT *
            FROM (
                SELECT
                    inner_q.*,
                    ROWNUM AS rnum
                FROM (
                    SELECT
                        os_username,
                        userhost,
                        dbusername,
                        action_name,
                        return_code,
                        client_program_name,
                        os_process,
                        system_privilege_used,
                        \"CURRENT_USER\" AS current_user_value,
                        unified_audit_policies,
                        TO_CHAR(event_timestamp, 'YYYY-MM-DD HH24:MI:SS') AS event_timestamp_value,
                        source_database
                    FROM DASHBOARD
                    WHERE {$whereSql}
                    ORDER BY event_timestamp DESC
                ) inner_q
                WHERE ROWNUM <= {$rowMax}
            )
            WHERE rnum > {$offset}
        ";

        $stmt = uad_execute($this->connection, $dataSql, $params);
        $entries = [];
        while ($row = oci_fetch_assoc($stmt)) {
            $entries[] = $this->normalizeEntry($row);
        }
        oci_free_statement($stmt);

        return [
            'entries' => $entries,
            'page' => $page,
            'perPage' => $perPage,
            'total' => $total,
            'pages' => $total > 0 ? (int)ceil($total / $perPage) : 0,
        ];
    }

    /**
     * Daily event counts for the line chart, respecting the active filter.
     *
     * @param array{searchTerm: string, exactMatch: bool, combinedFilters: array} $filter
     * @return array{labels: string[], values: int[], mode: string}
     */
    public function getTimeline(array $filter, int $days = 7): array
    {
        [$whereSql, $params] = $this->buildEntryWhere($filter, $days);

        $sql = "
            SELECT TO_CHAR(event_timestamp, 'YYYY-MM-DD') AS event_date,
                   COUNT(*) AS event_count
            FROM DASHBOARD
            WHERE {$whereSql}
            GROUP BY TO_CHAR(event_timestamp, 'YYYY-MM-DD')
            ORDER BY event_date
        ";

        $stmt = uad_execute($this->connection, $sql, $params);
        $byDay = [];
        while ($row = oci_fetch_assoc($stmt)) {
            $byDay[$row['EVENT_DATE']] = (int)$row['EVENT_COUNT'];
        }
        oci_free_statement($stmt);

        $labels = [];
        $values = [];
        $start = new DateTimeImmutable('today');
        for ($i = $days; $i >= 0; $i--) {
            $label = $start->modify("-{$i} days")->format('Y-m-d');
            $labels[] = $label;
            $values[] = $byDay[$label] ?? 0;
        }

        return [
            'labels' => $labels,
            'values' => $values,
            'mode' => 'day',
        ];
    }

    /**
     * Hourly buckets for a single day (drill-down), optionally filtered.
     *
     * @param array{searchTerm: string, exactMatch: bool, combinedFilters: array} $filter
     * @return array{labels: string[], values: int[], mode: string, day: string}
     */
    public function getHourlyTimeline(string $day, array $filter): array
    {
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $day)) {
            throw new InvalidArgumentException('Invalid day format, expected YYYY-MM-DD');
        }

        [$filterSql, $params] = $this->buildFilterClauses($filter);
        $params['day_start'] = $day . ' 00:00:00';
        $params['day_end'] = $day . ' 23:59:59';

        $base = "return_code <> 0
            AND event_timestamp >= TO_TIMESTAMP(:day_start, 'YYYY-MM-DD HH24:MI:SS')
            AND event_timestamp <= TO_TIMESTAMP(:day_end, 'YYYY-MM-DD HH24:MI:SS')";
        if ($filterSql !== '') {
            $base .= ' AND ' . $filterSql;
        }

        $sql = "
            SELECT TO_CHAR(event_timestamp, 'HH24') AS event_hour,
                   COUNT(*) AS event_count
            FROM DASHBOARD
            WHERE {$base}
            GROUP BY TO_CHAR(event_timestamp, 'HH24')
            ORDER BY event_hour
        ";

        $stmt = uad_execute($this->connection, $sql, $params);
        $byHour = [];
        while ($row = oci_fetch_assoc($stmt)) {
            $byHour[$row['EVENT_HOUR']] = (int)$row['EVENT_COUNT'];
        }
        oci_free_statement($stmt);

        $labels = [];
        $values = [];
        for ($h = 0; $h < 24; $h++) {
            $key = str_pad((string)$h, 2, '0', STR_PAD_LEFT);
            $labels[] = $key . ':00';
            $values[] = $byHour[$key] ?? 0;
        }

        return [
            'labels' => $labels,
            'values' => $values,
            'mode' => 'hour',
            'day' => $day,
        ];
    }

    /**
     * Hourly series for the last N days (bootstrap line chart).
     *
     * @return array<string, int>
     */
    public function getEventsByHour(int $days = 7): array
    {
        $params = ['lookback_days' => $days];
        $sql = "
            SELECT TO_CHAR(event_timestamp, 'YYYY-MM-DD HH24') AS event_hour,
                   COUNT(*) AS event_count
            FROM DASHBOARD
            WHERE return_code <> 0
              AND event_timestamp >= TRUNC(SYSDATE) - :lookback_days
              AND event_timestamp < TRUNC(SYSDATE) + 1
            GROUP BY TO_CHAR(event_timestamp, 'YYYY-MM-DD HH24')
            ORDER BY MIN(event_timestamp)
        ";

        $stmt = uad_execute($this->connection, $sql, $params);
        $filled = [];
        $start = (new DateTimeImmutable('today'))->modify("-{$days} days");
        for ($i = 0; $i < ($days + 1) * 24; $i++) {
            $label = $start->modify("+{$i} hours")->format('Y-m-d H');
            $filled[$label] = 0;
        }

        while ($row = oci_fetch_assoc($stmt)) {
            $hour = $row['EVENT_HOUR'];
            if (array_key_exists($hour, $filled)) {
                $filled[$hour] = (int)$row['EVENT_COUNT'];
            }
        }
        oci_free_statement($stmt);

        return $filled;
    }

    public function countAll(): int
    {
        $stmt = uad_execute($this->connection, 'SELECT COUNT(*) AS AUDIT_COUNT FROM DASHBOARD');
        $row = oci_fetch_assoc($stmt);
        oci_free_statement($stmt);
        return (int)($row['AUDIT_COUNT'] ?? 0);
    }

    public function countTodayFailures(): int
    {
        $sql = "
            SELECT COUNT(*) AS TODAY_COUNT
            FROM DASHBOARD
            WHERE return_code <> 0
              AND event_timestamp >= TRUNC(SYSDATE)
        ";
        $stmt = uad_execute($this->connection, $sql);
        $row = oci_fetch_assoc($stmt);
        oci_free_statement($stmt);
        return (int)($row['TODAY_COUNT'] ?? 0);
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    private function getTopCounts(string $column, string $labelKey, string $countKey, int $days, int $limit): array
    {
        $allowed = [
            'action_name', 'dbusername', 'source_database', 'userhost',
        ];
        if (!in_array($column, $allowed, true)) {
            throw new InvalidArgumentException('Invalid group column');
        }

        $params = [
            'lookback_days' => $days,
        ];
        $limit = (int)$limit;

        $sql = "
            SELECT {$column} AS {$labelKey}, COUNT(*) AS {$countKey}
            FROM DASHBOARD
            WHERE return_code <> 0
              AND event_timestamp >= TRUNC(SYSDATE) - :lookback_days
            GROUP BY {$column}
            ORDER BY COUNT(*) DESC
            FETCH FIRST {$limit} ROWS ONLY
        ";

        $stmt = uad_execute($this->connection, $sql, $params);
        $rows = uad_fetch_all($stmt);
        oci_free_statement($stmt);
        return $rows;
    }

    /**
     * Build WHERE for entry listing / timeline within the dashboard window.
     *
     * @param array{searchTerm: string, exactMatch: bool, combinedFilters: array} $filter
     * @return array{0: string, 1: array<string, mixed>}
     */
    private function buildEntryWhere(array $filter, ?int $days = null): array
    {
        $days = $this->resolveLookbackDays($filter, $days);
        $params = ['lookback_days' => $days];
        $parts = [
            'return_code <> 0',
            'event_timestamp >= TRUNC(SYSDATE) - :lookback_days',
        ];

        [$filterSql, $filterParams] = $this->buildFilterClauses($filter);
        $params = array_merge($params, $filterParams);
        if ($filterSql !== '') {
            $parts[] = $filterSql;
        }

        return [implode(' AND ', $parts), $params];
    }

    /**
     * Ensure date filters from the line chart (e.g. 2026-07-14) are inside the SQL window.
     *
     * @param array{searchTerm: string, exactMatch: bool, combinedFilters: array} $filter
     */
    private function resolveLookbackDays(array $filter, ?int $days = null): int
    {
        $days = $days ?? $this->entryDays;
        $candidates = [];

        if (($filter['searchTerm'] ?? '') !== '') {
            $candidates[] = $filter['searchTerm'];
        }
        foreach ($filter['combinedFilters'] ?? [] as $extra) {
            if (($extra['term'] ?? '') !== '') {
                $candidates[] = $extra['term'];
            }
        }

        $today = new DateTimeImmutable('today');
        foreach ($candidates as $term) {
            if (!preg_match('/\b(\d{4}-\d{2}-\d{2})\b/', $term, $match)) {
                continue;
            }
            try {
                $target = new DateTimeImmutable($match[1]);
            } catch (Exception $e) {
                continue;
            }
            if ($target > $today) {
                continue;
            }
            $diff = (int)$today->diff($target)->days;
            $days = max($days, $diff);
        }

        // Hard cap so a bad filter cannot scan unbounded history.
        return max(1, min(90, $days));
    }

    /**
     * Cross-column text filter clauses (AND between combined filters).
     *
     * @param array{searchTerm: string, exactMatch: bool, combinedFilters: array} $filter
     * @return array{0: string, 1: array<string, mixed>}
     */
    private function buildFilterClauses(array $filter): array
    {
        $clauses = [];
        $params = [];
        $index = 0;

        $terms = [];
        if (($filter['searchTerm'] ?? '') !== '') {
            $terms[] = [
                'term' => $filter['searchTerm'],
                'exact' => (bool)($filter['exactMatch'] ?? false),
            ];
        }
        foreach ($filter['combinedFilters'] ?? [] as $extra) {
            if (($extra['term'] ?? '') !== '') {
                $terms[] = [
                    'term' => $extra['term'],
                    'exact' => (bool)($extra['exact'] ?? false),
                ];
            }
        }

        foreach ($terms as $termDef) {
            $raw = $termDef['term'];
            // Allow filtering ORA-xxxxx the same way the UI displays return codes.
            $normalized = preg_replace('/^ORA-/i', '', $raw) ?? $raw;
            $param = 'f' . $index;
            $index++;

            $lower = function_exists('mb_strtolower')
                ? mb_strtolower($normalized)
                : strtolower($normalized);

            if ($termDef['exact']) {
                $params[$param] = $lower;
                $clauses[] = "(
                    LOWER(os_username) = :{$param}
                    OR LOWER(userhost) = :{$param}
                    OR LOWER(dbusername) = :{$param}
                    OR LOWER(action_name) = :{$param}
                    OR LOWER(TO_CHAR(return_code)) = :{$param}
                    OR LOWER(client_program_name) = :{$param}
                    OR LOWER(os_process) = :{$param}
                    OR LOWER(NVL(system_privilege_used, '')) = :{$param}
                    OR LOWER(\"CURRENT_USER\") = :{$param}
                    OR LOWER(NVL(unified_audit_policies, '')) = :{$param}
                    OR LOWER(source_database) = :{$param}
                    OR TO_CHAR(event_timestamp, 'YYYY-MM-DD HH24') = :{$param}
                    OR TO_CHAR(event_timestamp, 'YYYY-MM-DD') = :{$param}
                )";
            } else {
                $params[$param] = '%' . $lower . '%';
                $clauses[] = "(
                    LOWER(os_username) LIKE :{$param}
                    OR LOWER(userhost) LIKE :{$param}
                    OR LOWER(dbusername) LIKE :{$param}
                    OR LOWER(action_name) LIKE :{$param}
                    OR LOWER(TO_CHAR(return_code)) LIKE :{$param}
                    OR LOWER(client_program_name) LIKE :{$param}
                    OR LOWER(os_process) LIKE :{$param}
                    OR LOWER(NVL(system_privilege_used, '')) LIKE :{$param}
                    OR LOWER(\"CURRENT_USER\") LIKE :{$param}
                    OR LOWER(NVL(unified_audit_policies, '')) LIKE :{$param}
                    OR LOWER(source_database) LIKE :{$param}
                    OR TO_CHAR(event_timestamp, 'YYYY-MM-DD HH24:MI:SS') LIKE :{$param}
                )";
            }
        }

        if ($clauses === []) {
            return ['', []];
        }

        return [implode(' AND ', $clauses), $params];
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function normalizeEntry(array $row): array
    {
        // OCI returns uppercase keys; support both original and aliased names.
        return [
            'EVENT_TIMESTAMP' => $row['EVENT_TIMESTAMP_VALUE'] ?? $row['EVENT_TIMESTAMP'] ?? '',
            'OS_USERNAME' => $row['OS_USERNAME'] ?? '',
            'USERHOST' => $row['USERHOST'] ?? '',
            'DBUSERNAME' => $row['DBUSERNAME'] ?? '',
            'ACTION_NAME' => $row['ACTION_NAME'] ?? '',
            'RETURN_CODE' => $row['RETURN_CODE'] ?? '',
            'CLIENT_PROGRAM_NAME' => $row['CLIENT_PROGRAM_NAME'] ?? '',
            'OS_PROCESS' => $row['OS_PROCESS'] ?? '',
            'SYSTEM_PRIVILEGE_USED' => $row['SYSTEM_PRIVILEGE_USED'] ?? '',
            'CURRENT_USER' => $row['CURRENT_USER_VALUE'] ?? $row['CURRENT_USER'] ?? '',
            'UNIFIED_AUDIT_POLICIES' => $row['UNIFIED_AUDIT_POLICIES'] ?? '',
            'SOURCE_DATABASE' => $row['SOURCE_DATABASE'] ?? '',
        ];
    }

}
