<?php
/**
 * Shared bootstrap: config, Oracle connection, JSON helpers.
 */

declare(strict_types=1);

require_once __DIR__ . '/../config/db.php';

/**
 * Open an Oracle connection using config/db.php.
 *
 * @return resource
 */
function uad_connect()
{
    $config = getConfig();
    $connection = @oci_connect(
        $config['user'],
        $config['password'],
        $config['host'] . '/' . $config['dbname'],
        'AL32UTF8'
    );

    if (!$connection) {
        $error = oci_error();
        throw new RuntimeException('Database connection failed: ' . ($error['message'] ?? 'unknown'));
    }

    return $connection;
}

/**
 * Execute a bound Oracle statement and return the statement resource.
 *
 * @param resource $connection
 * @param array<string, mixed> $params
 * @return resource
 */
function uad_execute($connection, string $query, array $params = [])
{
    $stmt = oci_parse($connection, $query);
    if (!$stmt) {
        $error = oci_error($connection);
        throw new RuntimeException('Parse error: ' . ($error['message'] ?? 'unknown'));
    }

    foreach ($params as $name => $value) {
        // Bind by reference to the array element (stable across OCI execute).
        $bindName = is_string($name) && isset($name[0]) && $name[0] === ':'
            ? $name
            : ':' . $name;
        if (is_int($params[$name])) {
            oci_bind_by_name($stmt, $bindName, $params[$name], -1, SQLT_INT);
        } else {
            oci_bind_by_name($stmt, $bindName, $params[$name]);
        }
    }

    if (!oci_execute($stmt)) {
        $error = oci_error($stmt);
        throw new RuntimeException('Execution error: ' . ($error['message'] ?? 'unknown'));
    }

    return $stmt;
}

/**
 * Fetch all associative rows from a statement.
 *
 * @param resource $stmt
 * @return array<int, array<string, mixed>>
 */
function uad_fetch_all($stmt): array
{
    $rows = [];
    while ($row = oci_fetch_assoc($stmt)) {
        $rows[] = $row;
    }
    return $rows;
}

/**
 * Emit a JSON response and exit.
 *
 * @param array<string, mixed> $payload
 */
function uad_json(array $payload, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

/**
 * Emit a JSON error and exit.
 */
function uad_json_error(string $message, int $status = 500): void
{
    uad_json(['status' => 'error', 'message' => $message], $status);
}
