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

    // Copy into a local map and bind by reference to those values.
    // (Binding foreach $value directly is a classic OCI bug.)
    $binds = [];
    foreach ($params as $name => $value) {
        $bindName = is_string($name) && isset($name[0]) && $name[0] === ':'
            ? $name
            : ':' . $name;
        $binds[$bindName] = $value;
    }

    foreach ($binds as $bindName => &$bindValue) {
        // Bind numbers as strings — Oracle coerces safely for date arithmetic.
        if (is_int($bindValue) || is_float($bindValue)) {
            $bindValue = (string)$bindValue;
        }
        if (!oci_bind_by_name($stmt, $bindName, $bindValue)) {
            $error = oci_error($stmt);
            throw new RuntimeException('Bind error on ' . $bindName . ': ' . ($error['message'] ?? 'unknown'));
        }
    }
    unset($bindValue);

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
    $flags = JSON_UNESCAPED_UNICODE;
    if (defined('JSON_INVALID_UTF8_SUBSTITUTE')) {
        $flags |= JSON_INVALID_UTF8_SUBSTITUTE;
    }
    $json = json_encode($payload, $flags);
    if ($json === false) {
        http_response_code(500);
        echo '{"status":"error","message":"JSON encode failed"}';
        exit;
    }
    echo $json;
    exit;
}

/**
 * Emit a JSON error and exit.
 */
function uad_json_error(string $message, int $status = 500): void
{
    uad_json(['status' => 'error', 'message' => $message], $status);
}
