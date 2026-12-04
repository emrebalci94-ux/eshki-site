<?php
// Sipariş paneli. POST JSON: {action, key, ...}
declare(strict_types=1);
require __DIR__ . '/_lib.php';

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
            cargo_company, tracking_no, shipped_at FROM orders ORDER BY id DESC LIMIT 500')->fetchAll();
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
        json_out(['ok' => true, 'mailed' => $mailed, 'trackingUrl' => tracking_url($company, $trackingNo)]);

    case 'listProducts':
        if (check_key($key) !== 'ok') {
            json_out(['ok' => false, 'products' => []]);
        }
        $out = [];
        foreach ($pdo->query('SELECT sku, name, grams, price_kurus, active, updated_at FROM products ORDER BY sort, sku')->fetchAll() as $r) {
            $out[] = [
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
        $stmt = $pdo->prepare("UPDATE products SET price_kurus = ?, active = ?, updated_at = datetime('now') WHERE sku = ?");
        $pdo->beginTransaction();
        foreach ($list as $p) {
            $price = $p['price'] ?? null;
            if (!is_array($p) || !is_string($p['sku'] ?? null) || (!is_int($price) && !is_float($price)) || $price < 1 || $price > 100000) {
                $pdo->rollBack();
                fail('INVALID_PRICE');
            }
            $stmt->execute([(int) round($price * 100), !empty($p['active']) ? 1 : 0, $p['sku']]);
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
        json_out(['ok' => true]);

    case 'listRequests':
        $state = check_key($key);
        if ($state !== 'ok') {
            json_out(['state' => $state, 'requests' => []]);
        }
        $rows = $pdo->query('SELECT code, created_at, status, company, contact_name, role, phone, email, city, quantity, products, customizations, deadline, message, files_json FROM corporate_requests ORDER BY id DESC LIMIT 300')->fetchAll();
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
                'deadline' => (string) ($r['deadline'] ?? ''),
                'message' => (string) ($r['message'] ?? ''),
                'files' => $files,
            ];
        }
        json_out(['state' => 'ok', 'requests' => $requests]);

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

    default:
        fail('UNKNOWN_ACTION', 404);
}
