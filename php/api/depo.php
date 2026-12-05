<?php
// Depo ekibi ekranı (eshki.com.tr/depo). POST JSON: {action, token, ...}
// Depo yalnızca hazırlanacak/kargolanacak işleri görür; fiyat ve ciro bilgisi gönderilmez.
declare(strict_types=1);
require __DIR__ . '/_lib.php';

require_post();
$data = json_body();
$action = (string) ($data['action'] ?? '');

try {
    $pdo = db();
} catch (Throwable $e) {
    error_log('eshki depo db: ' . $e->getMessage());
    fail('UNAVAILABLE', 503);
}

if ($action === 'login') {
    $name = trim((string) ($data['name'] ?? ''));
    $password = (string) ($data['password'] ?? '');
    // Kaba kuvvet denemelerine karşı: aynı isim ya da IP için 15 dakikada 8 hatalı denemeden sonra kilit.
    $ip = client_ip();
    $recent = $pdo->prepare("SELECT COUNT(*) FROM login_failures WHERE (name = ? OR ip = ?) AND at > datetime('now', '-15 minutes')");
    $recent->execute([$name, $ip]);
    if ((int) $recent->fetchColumn() >= 8) {
        usleep(600000);
        fail('LOCKED', 429);
    }
    $stmt = $pdo->prepare('SELECT id, name, pass_hash FROM staff_users WHERE name = ? AND active = 1');
    $stmt->execute([$name]);
    $u = $stmt->fetch();
    if (!$u || $password === '' || !verify_panel_password($password, (string) $u['pass_hash'])) {
        $pdo->prepare('INSERT INTO login_failures (name, ip) VALUES (?, ?)')->execute([mb_substr($name, 0, 60, 'UTF-8'), $ip]);
        $pdo->exec("DELETE FROM login_failures WHERE at < datetime('now', '-1 day')");
        usleep(600000);
        fail('DENIED', 401);
    }
    $token = bin2hex(random_bytes(32));
    $pdo->prepare("INSERT INTO staff_sessions (token_hash, user_id, expires_at) VALUES (?, ?, datetime('now', '+30 days'))")
        ->execute([hash('sha256', $token), (int) $u['id']]);
    $pdo->prepare("UPDATE staff_users SET last_login = datetime('now') WHERE id = ?")->execute([(int) $u['id']]);
    $pdo->exec("DELETE FROM staff_sessions WHERE expires_at < datetime('now')");
    json_out(['ok' => true, 'token' => $token, 'name' => $u['name']]);
}

$token = (string) ($data['token'] ?? '');
$user = staff_from_token($token);
if (!$user) {
    fail('DENIED', 401);
}
$actor = (string) $user['name'];

/** Depo için sipariş görünümü: fiyat yok. */
function depo_order(array $o, array $events): array
{
    return [
        'kind' => 'siparis',
        'ref' => $o['code'],
        'createdAt' => $o['created_at'],
        'status' => $o['status'],
        'name' => $o['name'],
        'company' => '',
        'phone' => $o['phone'],
        'city' => $o['city'],
        'address' => $o['address'],
        'note' => (string) ($o['note'] ?? ''),
        'gift' => (int) $o['gift'] === 1,
        'giftNote' => (string) ($o['gift_note'] ?? ''),
        'items' => array_map(function ($it) {
            return ['name' => (string) $it['name'], 'qty' => (int) $it['qty']];
        }, json_list((string) $o['items_json'])),
        'packedAt' => (string) ($o['packed_at'] ?? ''),
        'packedBy' => (string) ($o['packed_by'] ?? ''),
        'cargoCompany' => (string) ($o['cargo_company'] ?? ''),
        'trackingNo' => (string) ($o['tracking_no'] ?? ''),
        'shippedAt' => (string) ($o['shipped_at'] ?? ''),
        'testPayment' => (int) $o['test_payment'] === 1,
        'events' => $events[$o['code']] ?? [],
    ];
}

function depo_quote(array $q, array $events): array
{
    $r = request_by_code((string) $q['request_code']);
    $billing = json_list((string) ($q['billing_json'] ?? ''));
    $ship = (string) ($q['ship_status'] ?? '');
    return [
        'kind' => 'kurumsal',
        'ref' => $q['quote_no'],
        'createdAt' => (string) ($q['paid_at'] ?: $q['approved_at']),
        'status' => $ship === 'kargoda' ? 'kargoda' : ($ship === 'hazirlaniyor' ? 'arandi' : 'yeni'),
        'name' => $r ? (string) $r['contact_name'] : (string) $q['approver_name'],
        'company' => (string) ($billing['unvan'] ?? ($r['company'] ?? '')),
        'phone' => $r ? (string) $r['phone'] : '',
        'city' => $r ? (string) ($r['city'] ?? '') : '',
        'address' => (string) ($billing['adres'] ?? ''),
        'note' => (string) ($q['note'] ?? ''),
        'gift' => false,
        'giftNote' => '',
        'items' => array_map(function ($l) {
            return ['name' => (string) $l['name'], 'qty' => (int) $l['qty']];
        }, json_list((string) $q['lines_json'])),
        'packedAt' => (string) ($q['packed_at'] ?? ''),
        'packedBy' => (string) ($q['packed_by'] ?? ''),
        'cargoCompany' => (string) ($q['cargo_company'] ?? ''),
        'trackingNo' => (string) ($q['tracking_no'] ?? ''),
        'shippedAt' => (string) ($q['shipped_at'] ?? ''),
        'testPayment' => (int) $q['test_payment'] === 1,
        'events' => $events[$q['quote_no']] ?? [],
    ];
}

/** @return array{0:string,1:array}|null  [tür, satır] */
function find_job(PDO $pdo, string $ref): ?array
{
    if (strpos($ref, 'TKL-') === 0) {
        $stmt = $pdo->prepare("SELECT * FROM quotes WHERE quote_no = ? AND status = 'odendi'");
        $stmt->execute([$ref]);
        $q = $stmt->fetch();
        return $q ? ['kurumsal', $q] : null;
    }
    $stmt = $pdo->prepare("SELECT * FROM orders WHERE code = ? AND status IN ('yeni', 'arandi', 'kargoda')");
    $stmt->execute([$ref]);
    $o = $stmt->fetch();
    return $o ? ['siparis', $o] : null;
}

$ref = substr((string) ($data['ref'] ?? ''), 0, 40);

switch ($action) {
    case 'list':
        $orders = $pdo->query("SELECT * FROM orders WHERE status IN ('yeni', 'arandi')
            OR (status = 'kargoda' AND shipped_at >= datetime('now', '-2 days')) ORDER BY id")->fetchAll();
        $quotes = $pdo->query("SELECT * FROM quotes WHERE status = 'odendi'
            AND (ship_status IS NULL OR ship_status <> 'kargoda' OR shipped_at >= datetime('now', '-2 days')) ORDER BY id")->fetchAll();
        $refs = array_merge(array_column($orders, 'code'), array_column($quotes, 'quote_no'));
        $events = events_by_ref($refs);
        $jobs = [];
        foreach ($orders as $o) {
            $jobs[] = depo_order($o, $events);
        }
        foreach ($quotes as $q) {
            $jobs[] = depo_quote($q, $events);
        }
        json_out(['ok' => true, 'name' => $actor, 'jobs' => $jobs, 'cargo' => array_map(function ($id, $c) {
            return ['id' => $id, 'label' => $c['name']];
        }, array_keys(CARGO_COMPANIES), array_values(CARGO_COMPANIES))]);

    case 'start':
        $job = find_job($pdo, $ref);
        if (!$job) {
            fail('NOT_FOUND', 404);
        }
        if ($job[0] === 'siparis') {
            $pdo->prepare("UPDATE orders SET status = 'arandi' WHERE code = ? AND status = 'yeni'")->execute([$ref]);
        } else {
            $pdo->prepare("UPDATE quotes SET ship_status = 'hazirlaniyor' WHERE quote_no = ? AND (ship_status IS NULL OR ship_status = '')")->execute([$ref]);
        }
        log_event($ref, $actor, 'hazirlik', 'Hazırlamaya başladı');
        json_out(['ok' => true]);

    case 'pack':
        $job = find_job($pdo, $ref);
        if (!$job) {
            fail('NOT_FOUND', 404);
        }
        $table = $job[0] === 'siparis' ? 'orders' : 'quotes';
        $col = $job[0] === 'siparis' ? 'code' : 'quote_no';
        $pdo->prepare("UPDATE $table SET packed_at = datetime('now'), packed_by = ? WHERE $col = ?")->execute([$actor, $ref]);
        if ($job[0] === 'siparis') {
            $pdo->prepare("UPDATE orders SET status = 'arandi' WHERE code = ? AND status = 'yeni'")->execute([$ref]);
        } else {
            $pdo->prepare("UPDATE quotes SET ship_status = 'hazirlaniyor' WHERE quote_no = ? AND (ship_status IS NULL OR ship_status = '')")->execute([$ref]);
        }
        log_event($ref, $actor, 'paket', 'Tüm ürünleri kontrol edip paketledi');
        json_out(['ok' => true]);

    case 'unpack':
        $job = find_job($pdo, $ref);
        if (!$job) {
            fail('NOT_FOUND', 404);
        }
        $table = $job[0] === 'siparis' ? 'orders' : 'quotes';
        $col = $job[0] === 'siparis' ? 'code' : 'quote_no';
        $pdo->prepare("UPDATE $table SET packed_at = NULL, packed_by = NULL WHERE $col = ?")->execute([$ref]);
        log_event($ref, $actor, 'paket_geri', 'Paketlemeyi geri aldı');
        json_out(['ok' => true]);

    case 'ship':
        $job = find_job($pdo, $ref);
        if (!$job) {
            fail('NOT_FOUND', 404);
        }
        $company = (string) ($data['company'] ?? '');
        $trackingNo = preg_replace('/\s+/', '', (string) ($data['trackingNo'] ?? ''));
        if (!isset(CARGO_COMPANIES[$company]) || !preg_match('/^[A-Za-z0-9\-]{4,40}$/', (string) $trackingNo)) {
            fail('INVALID');
        }
        if ((string) ($job[1]['packed_at'] ?? '') === '') {
            fail('NOT_PACKED', 409);
        }
        $mailed = false;
        if ($job[0] === 'siparis') {
            $pdo->prepare("UPDATE orders SET status = 'kargoda', cargo_company = ?, tracking_no = ?, shipped_at = datetime('now') WHERE code = ?")
                ->execute([$company, $trackingNo, $ref]);
            try {
                $mailed = send_shipping_mail($ref);
            } catch (Throwable $e) {
                error_log('eshki depo kargo e-postasi: ' . $e->getMessage());
            }
        } else {
            $pdo->prepare("UPDATE quotes SET ship_status = 'kargoda', cargo_company = ?, tracking_no = ?, shipped_at = datetime('now') WHERE quote_no = ?")
                ->execute([$company, $trackingNo, $ref]);
            try {
                $mailed = send_quote_shipping_mail((int) $job[1]['id']);
            } catch (Throwable $e) {
                error_log('eshki depo kurumsal kargo e-postasi: ' . $e->getMessage());
            }
        }
        log_event($ref, $actor, 'kargo', CARGO_COMPANIES[$company]['name'] . ' · ' . $trackingNo . ($mailed ? ' · müşteriye e-posta gitti' : ''));
        json_out(['ok' => true, 'mailed' => $mailed]);

    case 'printed':
        $kind = (string) ($data['kind'] ?? '');
        foreach ((array) ($data['refs'] ?? []) as $r) {
            if (is_string($r) && strlen($r) <= 40) {
                log_event($r, $actor, 'yazdir', $kind === 'paket' ? 'Paket fişi yazdırdı' : 'Kargo etiketi yazdırdı');
            }
        }
        json_out(['ok' => true]);

    case 'logout':
        $pdo->prepare('DELETE FROM staff_sessions WHERE token_hash = ?')->execute([hash('sha256', $token)]);
        json_out(['ok' => true]);

    default:
        fail('UNKNOWN_ACTION', 404);
}
