<?php
// Ödeme sonucunu sepete bildirir. GET ?code=ESH-...&t=<statusToken>
declare(strict_types=1);
require __DIR__ . '/_lib.php';

$code = substr((string) ($_GET['code'] ?? ''), 0, 40);
$token = (string) ($_GET['t'] ?? '');
if ($code === '' || !preg_match('/^[a-f0-9]{32}$/', $token)) {
    fail('INVALID');
}

try {
    $stmt = db()->prepare('SELECT payment_status, status_token, total_kurus, failed_reason FROM orders WHERE code = ?');
    $stmt->execute([$code]);
    $row = $stmt->fetch();
} catch (Throwable $e) {
    fail('UNAVAILABLE', 503);
}

if (!$row || !is_string($row['status_token']) || !hash_equals($row['status_token'], $token)) {
    fail('NOT_FOUND', 404);
}

json_out([
    'ok' => true,
    'payment' => $row['payment_status'], // bekliyor | odendi | basarisiz | tutar_hatasi
    'total' => ((int) $row['total_kurus']) / 100,
]);
