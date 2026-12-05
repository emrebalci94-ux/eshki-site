<?php
// Sipariş paneli. POST JSON: {action, key, ...}
declare(strict_types=1);
require __DIR__ . '/_lib.php';

/** Panelde gösterilen teklif özeti. */
function panel_quote(array $q): array
{
    return [
        'id' => (int) $q['id'],
        'quoteNo' => $q['quote_no'],
        'token' => $q['token'],
        'url' => quote_url((string) $q['token']),
        'status' => $q['status'],
        'createdAt' => $q['created_at'],
        'sentAt' => (string) ($q['sent_at'] ?? ''),
        'viewedAt' => (string) ($q['viewed_at'] ?? ''),
        'validUntil' => $q['valid_until'],
        'lines' => array_map(function ($l) use ($q) {
            return ['name' => $l['name'], 'qty' => (int) $l['qty'], 'unit' => ((int) $l['unitKurus']) / 100, 'kdv' => (int) ($l['kdv'] ?? $q['kdv_rate'])];
        }, json_list((string) $q['lines_json'])),
        'kdvRate' => (int) $q['kdv_rate'],
        'shippingKdv' => $q['shipping_kdv'] !== null ? (int) $q['shipping_kdv'] : (int) $q['kdv_rate'],
        'kdvBreakdown' => quote_kdv_breakdown($q),
        'shipping' => ((int) $q['shipping_kurus']) / 100,
        'note' => (string) ($q['note'] ?? ''),
        'subtotal' => ((int) $q['subtotal_kurus']) / 100,
        'kdv' => ((int) $q['kdv_kurus']) / 100,
        'total' => ((int) $q['total_kurus']) / 100,
        'approvedAt' => (string) ($q['approved_at'] ?? ''),
        'approverName' => (string) ($q['approver_name'] ?? ''),
        'billing' => json_list((string) ($q['billing_json'] ?? '')) ?: null,
        'paymentMethod' => (string) ($q['payment_method'] ?? ''),
        'payment' => (string) $q['payment_status'],
        'paidAt' => (string) ($q['paid_at'] ?? ''),
        'testPayment' => (int) $q['test_payment'] === 1,
        'failedReason' => (string) ($q['failed_reason'] ?? ''),
        'shipStatus' => (string) ($q['ship_status'] ?? ''),
        'cargoCompany' => (string) ($q['cargo_company'] ?? ''),
        'trackingNo' => (string) ($q['tracking_no'] ?? ''),
        'trackingUrl' => tracking_url((string) ($q['cargo_company'] ?? ''), (string) ($q['tracking_no'] ?? '')),
        'shippedAt' => (string) ($q['shipped_at'] ?? ''),
        'packedBy' => (string) ($q['packed_by'] ?? ''),
    ];
}

require_post();
$data = json_body();
$action = is_string($data['action'] ?? null) ? $data['action'] : '';
$key = is_string($data['key'] ?? null) ? substr($data['key'], 0, 200) : '';

const ORDER_STATUSES = ['yeni', 'arandi', 'kargoda', 'teslim', 'iptal'];
// Ödeme sistemi tarafından konan durumlar; panelden elle seçilemez.
const PAYMENT_STATUSES = ['odeme_bekliyor', 'odeme_basarisiz'];
const REQUEST_STATUSES = ['yeni', 'iletisim', 'teklif', 'anlasildi', 'kapandi'];

try {
    $pdo = db();
} catch (Throwable $e) {
    error_log('eshki panel db: ' . $e->getMessage());
    if ($action === 'setup') {
        json_out(['ok' => false, 'reason' => 'nodb']);
    }
    json_out(['state' => 'nodb', 'orders' => [], 'requests' => [], 'ok' => false]);
}

switch ($action) {
    case 'setup':
        $password = is_string($data['password'] ?? null) ? $data['password'] : '';
        $len = mb_strlen($password, 'UTF-8');
        if ($len < 8 || $len > 200) {
            fail('INVALID');
        }
        if (stored_panel_hash() !== null) {
            json_out(['ok' => false, 'reason' => 'exists']);
        }
        $stmt = $pdo->prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('panel_password', ?)");
        $stmt->execute([hash_panel_password($password)]);
        json_out(['ok' => true, 'reason' => 'created']);

    case 'listOrders':
        $state = check_key($key);
        if ($state !== 'ok') {
            json_out(['state' => $state, 'orders' => []]);
        }
        $rows = $pdo->query('SELECT code, created_at, status, name, phone, email, city, address, note, gift, gift_note, items_json, subtotal_kurus, item_count,
            payment_status, shipping_kurus, total_kurus, paid_kurus, payment_type, installment, failed_reason, test_payment, paid_at,
            cargo_company, tracking_no, shipped_at, shipping_kdv_rate, packed_at, packed_by, lang FROM orders ORDER BY id DESC LIMIT 500')->fetchAll();
        $events = events_by_ref(array_column($rows, 'code'));
        $orders = [];
        foreach ($rows as $r) {
            $orders[] = [
                'code' => $r['code'],
                'createdAt' => $r['created_at'],
                'status' => in_array($r['status'], ORDER_STATUSES, true) || in_array($r['status'], PAYMENT_STATUSES, true) ? $r['status'] : 'yeni',
                'name' => $r['name'],
                'phone' => $r['phone'],
                'email' => (string) ($r['email'] ?? ''),
                'city' => $r['city'],
                'address' => $r['address'],
                'note' => (string) ($r['note'] ?? ''),
                'gift' => (int) $r['gift'] === 1,
                'giftNote' => (string) ($r['gift_note'] ?? ''),
                'items' => json_list($r['items_json']),
                'subtotal' => ((int) $r['subtotal_kurus']) / 100,
                'itemCount' => (int) $r['item_count'],
                'payment' => (string) $r['payment_status'],
                'shipping' => ((int) $r['shipping_kurus']) / 100,
                'total' => $r['total_kurus'] !== null ? ((int) $r['total_kurus']) / 100 : ((int) $r['subtotal_kurus']) / 100,
                'paid' => $r['paid_kurus'] !== null ? ((int) $r['paid_kurus']) / 100 : null,
                'paymentType' => (string) ($r['payment_type'] ?? ''),
                'installment' => $r['installment'] !== null ? (int) $r['installment'] : null,
                'failedReason' => (string) ($r['failed_reason'] ?? ''),
                'testPayment' => (int) $r['test_payment'] === 1,
                'paidAt' => (string) ($r['paid_at'] ?? ''),
                'cargoCompany' => (string) ($r['cargo_company'] ?? ''),
                'trackingNo' => (string) ($r['tracking_no'] ?? ''),
                'trackingUrl' => tracking_url((string) ($r['cargo_company'] ?? ''), (string) ($r['tracking_no'] ?? '')),
                'shippedAt' => (string) ($r['shipped_at'] ?? ''),
                'packedAt' => (string) ($r['packed_at'] ?? ''),
                'packedBy' => (string) ($r['packed_by'] ?? ''),
                'lang' => (string) ($r['lang'] ?? 'tr'),
                'events' => $events[$r['code']] ?? [],
                'kdv' => array_map(function ($rate, $mk) {
                    return ['rate' => $rate, 'base' => $mk[0] / 100, 'kdv' => $mk[1] / 100];
                }, array_keys($b = order_kdv_breakdown($r)), array_values($b)),
            ];
        }
        json_out(['state' => 'ok', 'orders' => $orders]);

    case 'getSettings':
        if (check_key($key) !== 'ok') {
            json_out(['ok' => false]);
        }
        $cfg = paytr_config();
        json_out([
            'ok' => true,
            'merchantId' => $cfg['merchant_id'],
            'hasKey' => $cfg['merchant_key'] !== '',
            'hasSalt' => $cfg['merchant_salt'] !== '',
            'testMode' => $cfg['test_mode'],
            'shipping' => shipping_kurus() / 100,
            'callbackUrl' => 'https://eshki.com.tr/api/paytr-bildirim.php',
            'notifyEmails' => implode(', ', notify_emails()),
            'bank' => bank_info(),
            'kurumsalKdv' => kurumsal_kdv_rate(),
            'kargoKdv' => shipping_kdv_rate(),
            'bannerText' => (string) setting_get('banner_text', ''),
            'bannerUntil' => (string) setting_get('banner_until', ''),
        ]);

    case 'setSettings':
        if (check_key($key) !== 'ok') {
            json_out(['ok' => false]);
        }
        $merchantId = trim((string) ($data['merchantId'] ?? ''));
        if ($merchantId !== '' && !preg_match('/^\d{1,20}$/', $merchantId)) {
            fail('INVALID_MERCHANT_ID');
        }
        setting_set('paytr_merchant_id', $merchantId);
        // Anahtar ve gizli anahtar yalnızca yeni değer yazıldığında değişir; panele geri gönderilmez.
        foreach (['merchantKey' => 'paytr_merchant_key', 'merchantSalt' => 'paytr_merchant_salt'] as $field => $settingKey) {
            $value = trim((string) ($data[$field] ?? ''));
            if ($value !== '') {
                if (strlen($value) > 100 || !preg_match('/^[A-Za-z0-9]+$/', $value)) {
                    fail('INVALID_' . strtoupper($field));
                }
                setting_set($settingKey, $value);
            }
        }
        setting_set('paytr_test_mode', !empty($data['testMode']) ? '1' : '0');
        $shipping = $data['shipping'] ?? 0;
        if (!is_int($shipping) && !is_float($shipping)) {
            fail('INVALID_SHIPPING');
        }
        if ($shipping < 0 || $shipping > 10000) {
            fail('INVALID_SHIPPING');
        }
        setting_set('shipping_kurus', (string) (int) round($shipping * 100));
        if (isset($data['notifyEmails'])) {
            $raw = trim((string) $data['notifyEmails']);
            $list = [];
            foreach (preg_split('/[\s,;]+/', $raw) as $e) {
                if ($e === '') {
                    continue;
                }
                if (!filter_var($e, FILTER_VALIDATE_EMAIL) || count($list) >= 5) {
                    fail('INVALID_NOTIFY');
                }
                $list[] = $e;
            }
            setting_set('notify_emails', implode(', ', $list));
        }
        if (isset($data['bank']) && is_array($data['bank'])) {
            $iban = strtoupper((string) preg_replace('/\s+/', '', (string) ($data['bank']['iban'] ?? '')));
            if ($iban !== '' && !preg_match('/^TR\d{24}$/', $iban)) {
                fail('INVALID_IBAN');
            }
            setting_set('bank_name', mb_substr(trim((string) ($data['bank']['bank'] ?? '')), 0, 80, 'UTF-8'));
            setting_set('bank_holder', mb_substr(trim((string) ($data['bank']['holder'] ?? '')), 0, 160, 'UTF-8'));
            setting_set('bank_iban', $iban);
        }
        if (isset($data['kurumsalKdv'])) {
            $k = $data['kurumsalKdv'];
            if (!is_int($k) || $k < 0 || $k > 30) {
                fail('INVALID_KDV');
            }
            setting_set('kurumsal_kdv', (string) $k);
        }
        if (isset($data['kargoKdv'])) {
            $k = $data['kargoKdv'];
            if (!is_int($k) || $k < 0 || $k > 30) {
                fail('INVALID_KDV');
            }
            setting_set('kargo_kdv', (string) $k);
        }
        if (isset($data['bannerText'])) {
            $until = (string) ($data['bannerUntil'] ?? '');
            if ($until !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $until)) {
                fail('INVALID_BANNER');
            }
            setting_set('banner_text', mb_substr(trim((string) $data['bannerText']), 0, 160, 'UTF-8'));
            setting_set('banner_until', $until);
        }
        json_out(['ok' => true]);

    case 'shipOrder':
        if (check_key($key) !== 'ok') {
            json_out(['ok' => false]);
        }
        $code = is_string($data['code'] ?? null) ? substr($data['code'], 0, 40) : '';
        $company = (string) ($data['company'] ?? '');
        $trackingNo = trim((string) ($data['trackingNo'] ?? ''));
        if (!isset(CARGO_COMPANIES[$company]) || !preg_match('/^[A-Za-z0-9\-]{4,40}$/', $trackingNo)) {
            fail('INVALID');
        }
        $stmt = $pdo->prepare("UPDATE orders SET status = 'kargoda', cargo_company = ?, tracking_no = ?, shipped_at = datetime('now')
            WHERE code = ? AND status NOT IN ('odeme_bekliyor', 'odeme_basarisiz')");
        $stmt->execute([$company, $trackingNo, $code]);
        if ($stmt->rowCount() === 0) {
            fail('NOT_FOUND', 404);
        }
        $mailed = false;
        if (!empty($data['notify'])) {
            try {
                $mailed = send_shipping_mail($code);
            } catch (Throwable $e) {
                error_log('eshki kargo e-postasi: ' . $e->getMessage());
            }
        }
        log_event($code, 'Yönetici', 'kargo', CARGO_COMPANIES[$company]['name'] . ' · ' . $trackingNo . ($mailed ? ' · müşteriye e-posta gitti' : ''));
        json_out(['ok' => true, 'mailed' => $mailed, 'trackingUrl' => tracking_url($company, $trackingNo)]);

    case 'listProducts':
        if (check_key($key) !== 'ok') {
            json_out(['ok' => false, 'products' => []]);
        }
        $out = [];
        foreach ($pdo->query('SELECT sku, name, grams, price_kurus, active, kdv_rate, updated_at FROM products ORDER BY sort, sku')->fetchAll() as $r) {
            $out[] = [
                'kdv' => (int) $r['kdv_rate'],
                'sku' => $r['sku'],
                'name' => $r['name'],
                'grams' => (int) $r['grams'],
                'price' => ((int) $r['price_kurus']) / 100,
                'active' => (int) $r['active'] === 1,
                'updatedAt' => $r['updated_at'],
            ];
        }
        json_out(['ok' => true, 'products' => $out]);

    case 'saveProducts':
        if (check_key($key) !== 'ok') {
            json_out(['ok' => false]);
        }
        $list = $data['products'] ?? null;
        if (!is_array($list) || count($list) < 1 || count($list) > 50) {
            fail('INVALID');
        }
        $stmt = $pdo->prepare("UPDATE products SET price_kurus = ?, active = ?, kdv_rate = ?, updated_at = datetime('now') WHERE sku = ?");
        $pdo->beginTransaction();
        foreach ($list as $p) {
            $price = $p['price'] ?? null;
            if (!is_array($p) || !is_string($p['sku'] ?? null) || (!is_int($price) && !is_float($price)) || $price < 1 || $price > 100000) {
                $pdo->rollBack();
                fail('INVALID_PRICE');
            }
            $kdv = $p['kdv'] ?? 1;
            if (!is_int($kdv) || !in_array($kdv, [0, 1, 10, 20], true)) {
                $pdo->rollBack();
                fail('INVALID_KDV');
            }
            $stmt->execute([(int) round($price * 100), !empty($p['active']) ? 1 : 0, $kdv, $p['sku']]);
        }
        $pdo->commit();
        json_out(['ok' => true]);

    case 'setStatus':
        if (check_key($key) !== 'ok') {
            json_out(['ok' => false]);
        }
        $status = $data['status'] ?? '';
        $code = is_string($data['code'] ?? null) ? substr($data['code'], 0, 40) : '';
        if (!in_array($status, ORDER_STATUSES, true)) {
            fail('INVALID');
        }
        $pdo->prepare('UPDATE orders SET status = ? WHERE code = ?')->execute([$status, $code]);
        log_event($code, 'Yönetici', 'durum', 'Durumu değiştirdi: ' . $status);
        json_out(['ok' => true]);

    case 'listRequests':
        $state = check_key($key);
        if ($state !== 'ok') {
            json_out(['state' => $state, 'requests' => []]);
        }
        $rows = $pdo->query('SELECT code, created_at, status, company, contact_name, role, phone, email, city, quantity, products, customizations, deadline, message, files_json, follow_up, occasions, lang FROM corporate_requests ORDER BY id DESC LIMIT 300')->fetchAll();
        $notes = [];
        foreach ($pdo->query('SELECT id, code, created_at, text FROM corporate_notes ORDER BY id')->fetchAll() as $n) {
            $notes[$n['code']][] = ['id' => (int) $n['id'], 'at' => $n['created_at'], 'text' => $n['text']];
        }
        $quotes = [];
        foreach ($pdo->query('SELECT * FROM quotes ORDER BY id')->fetchAll() as $q) {
            $quotes[$q['request_code']][] = panel_quote($q);
        }
        $requests = [];
        foreach ($rows as $r) {
            $files = [];
            foreach (json_list($r['files_json']) as $f) {
                $files[] = ['name' => $f['name'] ?? '', 'size' => (int) ($f['size'] ?? 0), 'type' => $f['type'] ?? ''];
            }
            $requests[] = [
                'code' => $r['code'],
                'createdAt' => $r['created_at'],
                'status' => in_array($r['status'], REQUEST_STATUSES, true) ? $r['status'] : 'yeni',
                'company' => $r['company'],
                'contactName' => $r['contact_name'],
                'role' => (string) ($r['role'] ?? ''),
                'phone' => $r['phone'],
                'email' => $r['email'],
                'city' => (string) ($r['city'] ?? ''),
                'quantity' => $r['quantity'],
                'products' => json_list($r['products']),
                'customizations' => json_list($r['customizations']),
                'occasions' => json_list((string) ($r['occasions'] ?? '')),
                'lang' => (string) ($r['lang'] ?? 'tr'),
                'deadline' => (string) ($r['deadline'] ?? ''),
                'message' => (string) ($r['message'] ?? ''),
                'files' => $files,
                'followUp' => (string) ($r['follow_up'] ?? ''),
                'notes' => $notes[$r['code']] ?? [],
                'quotes' => $quotes[$r['code']] ?? [],
            ];
        }
        json_out(['state' => 'ok', 'requests' => $requests, 'today' => istanbul_today()]);

    case 'addNote':
        if (check_key($key) !== 'ok') {
            json_out(['ok' => false]);
        }
        $code = is_string($data['code'] ?? null) ? substr($data['code'], 0, 40) : '';
        $text = str_field($data, 'text', 1, 2000);
        if (!request_by_code($code)) {
            fail('NOT_FOUND', 404);
        }
        $pdo->prepare('INSERT INTO corporate_notes (code, text) VALUES (?, ?)')->execute([$code, $text]);
        json_out(['ok' => true, 'id' => (int) $pdo->lastInsertId()]);

    case 'deleteNote':
        if (check_key($key) !== 'ok') {
            json_out(['ok' => false]);
        }
        $pdo->prepare('DELETE FROM corporate_notes WHERE id = ?')->execute([(int) ($data['id'] ?? 0)]);
        json_out(['ok' => true]);

    case 'setFollowUp':
        if (check_key($key) !== 'ok') {
            json_out(['ok' => false]);
        }
        $code = is_string($data['code'] ?? null) ? substr($data['code'], 0, 40) : '';
        $date = (string) ($data['date'] ?? '');
        if ($date !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
            fail('INVALID');
        }
        $pdo->prepare('UPDATE corporate_requests SET follow_up = ? WHERE code = ?')->execute([$date === '' ? null : $date, $code]);
        json_out(['ok' => true]);

    case 'saveQuote':
        if (check_key($key) !== 'ok') {
            json_out(['ok' => false]);
        }
        $code = is_string($data['code'] ?? null) ? substr($data['code'], 0, 40) : '';
        if (!request_by_code($code)) {
            fail('NOT_FOUND', 404);
        }
        $kdvRate = $data['kdvRate'] ?? 20;
        $shippingKdv = $data['shippingKdv'] ?? shipping_kdv_rate();
        $shipping = $data['shipping'] ?? 0;
        $validUntil = (string) ($data['validUntil'] ?? '');
        if (!is_int($kdvRate) || $kdvRate < 0 || $kdvRate > 30 || !is_int($shippingKdv) || $shippingKdv < 0 || $shippingKdv > 30 || (!is_int($shipping) && !is_float($shipping)) || $shipping < 0 || $shipping > 100000
            || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $validUntil)) {
            fail('INVALID');
        }
        $note = str_field($data, 'note', 0, 2000);
        $t = quote_totals((array) ($data['lines'] ?? []), $kdvRate, (int) round($shipping * 100), $shippingKdv);
        $id = (int) ($data['id'] ?? 0);
        if ($id > 0) {
            $stmt = $pdo->prepare("UPDATE quotes SET lines_json = ?, kdv_rate = ?, shipping_kurus = ?, shipping_kdv = ?, note = ?, valid_until = ?, subtotal_kurus = ?, kdv_kurus = ?, total_kurus = ?, updated_at = datetime('now')
                WHERE id = ? AND request_code = ? AND status IN ('taslak', 'gonderildi')");
            $stmt->execute([json_encode($t['lines'], JSON_UNESCAPED_UNICODE), $kdvRate, (int) round($shipping * 100), $shippingKdv, $note, $validUntil, $t['subtotal'], $t['kdv'], $t['total'], $id, $code]);
            if ($stmt->rowCount() === 0) {
                fail('LOCKED', 409);
            }
        } else {
            $stmt = $pdo->prepare('INSERT INTO quotes (quote_no, request_code, token, valid_until, lines_json, kdv_rate, shipping_kurus, shipping_kdv, note, subtotal_kurus, kdv_kurus, total_kurus) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            for ($i = 0; $i < 3; $i++) {
                try {
                    $stmt->execute([make_code('TKL'), $code, bin2hex(random_bytes(16)), $validUntil, json_encode($t['lines'], JSON_UNESCAPED_UNICODE), $kdvRate, (int) round($shipping * 100), $shippingKdv, $note, $t['subtotal'], $t['kdv'], $t['total']]);
                    break;
                } catch (PDOException $e) {
                    if ($i === 2) {
                        throw $e;
                    }
                }
            }
            $id = (int) $pdo->lastInsertId();
        }
        $q = $pdo->prepare('SELECT * FROM quotes WHERE id = ?');
        $q->execute([$id]);
        json_out(['ok' => true, 'quote' => panel_quote($q->fetch())]);

    case 'sendQuote':
        if (check_key($key) !== 'ok') {
            json_out(['ok' => false]);
        }
        $stmt = $pdo->prepare("SELECT * FROM quotes WHERE id = ? AND status IN ('taslak', 'gonderildi')");
        $stmt->execute([(int) ($data['id'] ?? 0)]);
        $q = $stmt->fetch();
        if (!$q) {
            fail('LOCKED', 409);
        }
        $mailed = false;
        try {
            $mailed = send_quote_mail($q);
        } catch (Throwable $e) {
            error_log('eshki teklif e-postasi: ' . $e->getMessage());
        }
        $pdo->prepare("UPDATE quotes SET status = 'gonderildi', sent_at = datetime('now'), updated_at = datetime('now') WHERE id = ?")->execute([(int) $q['id']]);
        $pdo->prepare("UPDATE corporate_requests SET status = 'teklif' WHERE code = ? AND status IN ('yeni', 'iletisim')")->execute([$q['request_code']]);
        $stmt->execute([(int) $q['id']]);
        json_out(['ok' => true, 'mailed' => $mailed, 'quote' => panel_quote($stmt->fetch())]);

    case 'quoteAction':
        if (check_key($key) !== 'ok') {
            json_out(['ok' => false]);
        }
        $id = (int) ($data['id'] ?? 0);
        $op = (string) ($data['op'] ?? '');
        if ($op === 'havale_geldi') {
            $stmt = $pdo->prepare("UPDATE quotes SET status = 'odendi', payment_status = 'odendi', paid_kurus = total_kurus, paid_at = datetime('now'), updated_at = datetime('now')
                WHERE id = ? AND status = 'onaylandi' AND payment_method = 'havale'");
            $stmt->execute([$id]);
            if ($stmt->rowCount() === 0) {
                fail('LOCKED', 409);
            }
            try {
                send_quote_paid_mail($id);
            } catch (Throwable $e) {
                error_log('eshki teklif odeme e-postasi: ' . $e->getMessage());
            }
        } elseif ($op === 'iptal') {
            $pdo->prepare("UPDATE quotes SET status = 'iptal', updated_at = datetime('now') WHERE id = ? AND status <> 'odendi'")->execute([$id]);
        } elseif ($op === 'sil') {
            $pdo->prepare("DELETE FROM quotes WHERE id = ? AND status = 'taslak'")->execute([$id]);
        } else {
            fail('INVALID');
        }
        json_out(['ok' => true]);

    case 'setRequestStatus':
        if (check_key($key) !== 'ok') {
            json_out(['ok' => false]);
        }
        $status = $data['status'] ?? '';
        $code = is_string($data['code'] ?? null) ? substr($data['code'], 0, 40) : '';
        if (!in_array($status, REQUEST_STATUSES, true)) {
            fail('INVALID');
        }
        $pdo->prepare('UPDATE corporate_requests SET status = ? WHERE code = ?')->execute([$status, $code]);
        json_out(['ok' => true]);

    case 'getRequestFile':
        if (check_key($key) !== 'ok') {
            json_out(['ok' => false]);
        }
        $code = is_string($data['code'] ?? null) ? substr($data['code'], 0, 40) : '';
        $index = $data['index'] ?? -1;
        if (!is_int($index) || $index < 0 || $index > 9) {
            fail('INVALID');
        }
        $stmt = $pdo->prepare('SELECT files_json FROM corporate_requests WHERE code = ?');
        $stmt->execute([$code]);
        $row = $stmt->fetch();
        $files = $row ? json_list($row['files_json']) : [];
        $file = $files[$index] ?? null;
        if (!is_array($file) || !is_string($file['key'] ?? null) || strpos($file['key'], '..') !== false) {
            json_out(['ok' => false]);
        }
        $path = data_dir() . '/' . $file['key'];
        if (!is_file($path)) {
            json_out(['ok' => false]);
        }
        json_out([
            'ok' => true,
            'name' => $file['name'],
            'type' => $file['type'],
            'data' => base64_encode((string) file_get_contents($path)),
        ]);

    case 'listStaff':
        if (check_key($key) !== 'ok') {
            json_out(['ok' => false, 'staff' => []]);
        }
        $staff = [];
        foreach ($pdo->query('SELECT id, name, active, created_at, last_login FROM staff_users ORDER BY name')->fetchAll() as $u) {
            $staff[] = ['id' => (int) $u['id'], 'name' => $u['name'], 'active' => (int) $u['active'] === 1, 'createdAt' => $u['created_at'], 'lastLogin' => (string) ($u['last_login'] ?? '')];
        }
        json_out(['ok' => true, 'staff' => $staff]);

    case 'addStaff':
        if (check_key($key) !== 'ok') {
            json_out(['ok' => false]);
        }
        $name = str_field($data, 'name', 2, 40);
        $pw = (string) ($data['password'] ?? '');
        if (mb_strlen($pw, 'UTF-8') < 6 || mb_strlen($pw, 'UTF-8') > 100) {
            fail('WEAK_PASSWORD');
        }
        try {
            $pdo->prepare('INSERT INTO staff_users (name, pass_hash) VALUES (?, ?)')->execute([$name, hash_panel_password($pw)]);
        } catch (PDOException $e) {
            fail('NAME_TAKEN', 409);
        }
        json_out(['ok' => true]);

    case 'updateStaff':
        if (check_key($key) !== 'ok') {
            json_out(['ok' => false]);
        }
        $id = (int) ($data['id'] ?? 0);
        if (isset($data['active'])) {
            $pdo->prepare('UPDATE staff_users SET active = ? WHERE id = ?')->execute([!empty($data['active']) ? 1 : 0, $id]);
            if (empty($data['active'])) {
                $pdo->prepare('DELETE FROM staff_sessions WHERE user_id = ?')->execute([$id]);
            }
        }
        if (isset($data['password'])) {
            $pw = (string) $data['password'];
            if (mb_strlen($pw, 'UTF-8') < 6 || mb_strlen($pw, 'UTF-8') > 100) {
                fail('WEAK_PASSWORD');
            }
            $pdo->prepare('UPDATE staff_users SET pass_hash = ? WHERE id = ?')->execute([hash_panel_password($pw), $id]);
            $pdo->prepare('DELETE FROM staff_sessions WHERE user_id = ?')->execute([$id]);
        }
        json_out(['ok' => true]);

    default:
        fail('UNKNOWN_ACTION', 404);
}
