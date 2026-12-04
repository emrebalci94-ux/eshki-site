<?php
// Kurumsal teklif sayfası (eshki.com.tr/teklif/?t=...).
// GET ?t=token            → teklifin görünümü
// POST {t, action:"approve", name, email, billing:{unvan,vergiDairesi,vergiNo,adres}, method:"kart"|"havale", accept:true}
// POST {t, action:"pay"}  → onaylı, kartla ödenecek teklif için yeni ödeme ekranı
declare(strict_types=1);
require __DIR__ . '/_lib.php';

function public_quote(array $q): array
{
    $r = request_by_code((string) $q['request_code']);
    $legal = legal_texts();
    $expired = (string) $q['valid_until'] < istanbul_today();
    $billing = json_list((string) ($q['billing_json'] ?? ''));
    $out = [
        'ok' => true,
        'quoteNo' => $q['quote_no'],
        'status' => $q['status'],
        'expired' => $expired && in_array($q['status'], ['gonderildi'], true),
        'createdAt' => $q['sent_at'] ?: $q['created_at'],
        'validUntil' => $q['valid_until'],
        'company' => $r ? $r['company'] : '',
        'contactName' => $r ? $r['contact_name'] : '',
        'email' => $r ? $r['email'] : '',
        'lines' => array_map(function ($l) use ($q) {
            return ['name' => $l['name'], 'qty' => (int) $l['qty'], 'unit' => ((int) $l['unitKurus']) / 100, 'kdv' => (int) ($l['kdv'] ?? $q['kdv_rate'])];
        }, json_list((string) $q['lines_json'])),
        'kdvBreakdown' => quote_kdv_breakdown($q),
        'shippingKdv' => $q['shipping_kdv'] !== null ? (int) $q['shipping_kdv'] : (int) $q['kdv_rate'],
        'shipping' => ((int) $q['shipping_kurus']) / 100,
        'kdvRate' => (int) $q['kdv_rate'],
        'subtotal' => ((int) $q['subtotal_kurus']) / 100,
        'kdv' => ((int) $q['kdv_kurus']) / 100,
        'total' => ((int) $q['total_kurus']) / 100,
        'note' => (string) ($q['note'] ?? ''),
        'paymentMethod' => (string) ($q['payment_method'] ?? ''),
        'payment' => (string) $q['payment_status'],
        'approvedAt' => (string) ($q['approved_at'] ?? ''),
        'approverName' => (string) ($q['approver_name'] ?? ''),
        'billing' => $billing ?: null,
        'seller' => $legal['seller'] ?? null,
        'cardReady' => paytr_config()['ready'],
        'havaleReady' => bank_info()['iban'] !== '',
    ];
    if ($q['payment_method'] === 'havale' && in_array($q['status'], ['onaylandi', 'odendi'], true)) {
        $out['bank'] = bank_info();
    }
    return $out;
}

/** PayTR ödeme ekranı anahtarı alır; her deneme ayrı merchant_oid kullanır. */
function start_quote_payment(array $q, string $email, string $name, string $address, string $phone): array
{
    $cfg = paytr_config();
    if (!$cfg['ready']) {
        fail('PAYMENT_NOT_CONFIGURED', 503);
    }
    $pdo = db();
    $oid = str_replace('-', '', (string) $q['quote_no']) . 'P' . strtoupper(substr(bin2hex(random_bytes(3)), 0, 4));
    $total = (int) $q['total_kurus'];
    $pdo->prepare('INSERT INTO quote_payments (merchant_oid, quote_id, total_kurus) VALUES (?, ?, ?)')->execute([$oid, (int) $q['id'], $total]);
    $pdo->prepare("UPDATE quotes SET payment_status = 'bekliyor', test_payment = ?, updated_at = datetime('now') WHERE id = ?")
        ->execute([$cfg['test_mode'] ? 1 : 0, (int) $q['id']]);

    $ip = client_ip();
    $basket = base64_encode((string) json_encode([['Eshki kurumsal teklif ' . $q['quote_no'], number_format($total / 100, 2, '.', ''), 1]], JSON_UNESCAPED_UNICODE));
    $testMode = $cfg['test_mode'] ? '1' : '0';
    $hashStr = $cfg['merchant_id'] . $ip . $oid . $email . $total . $basket . '0' . '0' . 'TL' . $testMode;
    $post = [
        'merchant_id' => $cfg['merchant_id'],
        'user_ip' => $ip,
        'merchant_oid' => $oid,
        'email' => $email,
        'payment_amount' => $total,
        'paytr_token' => base64_encode(hash_hmac('sha256', $hashStr . $cfg['merchant_salt'], $cfg['merchant_key'], true)),
        'user_basket' => $basket,
        'debug_on' => $testMode,
        'no_installment' => '0',
        'max_installment' => '0',
        'user_name' => mb_substr($name, 0, 60, 'UTF-8'),
        'user_address' => mb_substr($address, 0, 400, 'UTF-8'),
        'user_phone' => substr($phone, 0, 20),
        'merchant_ok_url' => 'https://eshki.com.tr/odeme/sonuc/?d=ok',
        'merchant_fail_url' => 'https://eshki.com.tr/odeme/sonuc/?d=hata',
        'timeout_limit' => '30',
        'currency' => 'TL',
        'test_mode' => $testMode,
        'lang' => 'tr',
    ];
    $ch = curl_init(getenv('ESHKI_PAYTR_TOKEN_URL') ?: 'https://www.paytr.com/odeme/api/get-token');
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_POST => true, CURLOPT_POSTFIELDS => $post, CURLOPT_FRESH_CONNECT => true, CURLOPT_TIMEOUT => 20]);
    $raw = curl_exec($ch);
    $err = curl_error($ch);
    curl_close($ch);
    $res = is_string($raw) ? json_decode($raw, true) : null;
    if (!is_array($res) || ($res['status'] ?? '') !== 'success' || !is_string($res['token'] ?? null)) {
        $reason = is_array($res) ? (string) ($res['reason'] ?? 'bilinmiyor') : ('baglanti: ' . $err);
        error_log('eshki teklif paytr token: ' . $reason);
        $pdo->prepare("UPDATE quote_payments SET status = 'basarisiz' WHERE merchant_oid = ?")->execute([$oid]);
        $pdo->prepare("UPDATE quotes SET payment_status = 'basarisiz', failed_reason = ? WHERE id = ?")
            ->execute(['Ödeme başlatılamadı: ' . mb_substr($reason, 0, 200, 'UTF-8'), (int) $q['id']]);
        json_out(['ok' => false, 'error' => 'PAYMENT_START_FAILED', 'reason' => $cfg['test_mode'] ? $reason : null], 502);
    }
    return ['iframeToken' => $res['token'], 'testMode' => $cfg['test_mode']];
}

$method = $_SERVER['REQUEST_METHOD'] ?? '';
try {
    if ($method === 'GET') {
        $q = quote_by_token((string) ($_GET['t'] ?? ''));
        if (!$q || $q['status'] === 'taslak' && empty($_GET['onizleme'])) {
            fail('NOT_FOUND', 404);
        }
        if ($q['status'] !== 'taslak' && $q['viewed_at'] === null) {
            db()->prepare("UPDATE quotes SET viewed_at = datetime('now') WHERE id = ?")->execute([(int) $q['id']]);
        }
        json_out(public_quote($q));
    }

    require_post();
    $data = json_body();
    $q = quote_by_token((string) ($data['t'] ?? ''));
    if (!$q || $q['status'] === 'taslak') {
        fail('NOT_FOUND', 404);
    }
    $action = (string) ($data['action'] ?? '');
    $pdo = db();

    if ($action === 'approve') {
        if ($q['status'] !== 'gonderildi') {
            fail('ALREADY_DONE', 409);
        }
        if ((string) $q['valid_until'] < istanbul_today()) {
            fail('EXPIRED', 409);
        }
        if (($data['accept'] ?? false) !== true) {
            fail('ACCEPT_REQUIRED');
        }
        $name = str_field($data, 'name', 3, 80);
        $email = str_field($data, 'email', 5, 120);
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || preg_match('/[^\x20-\x7E]/', $email)) {
            fail('INVALID_EMAIL');
        }
        $b = $data['billing'] ?? null;
        if (!is_array($b)) {
            fail('INVALID');
        }
        $billing = [
            'unvan' => str_field($b, 'unvan', 2, 200),
            'vergiDairesi' => str_field($b, 'vergiDairesi', 2, 80),
            'vergiNo' => str_field($b, 'vergiNo', 10, 11),
            'adres' => str_field($b, 'adres', 10, 400),
        ];
        if (!preg_match('/^\d{10,11}$/', $billing['vergiNo'])) {
            fail('INVALID_TAX_NO');
        }
        $payMethod = (string) ($data['method'] ?? '');
        if (!in_array($payMethod, ['kart', 'havale'], true)) {
            fail('INVALID');
        }
        if ($payMethod === 'havale' && bank_info()['iban'] === '') {
            fail('HAVALE_NOT_CONFIGURED', 503);
        }
        if ($payMethod === 'kart' && !paytr_config()['ready']) {
            fail('PAYMENT_NOT_CONFIGURED', 503);
        }
        $stmt = $pdo->prepare("UPDATE quotes SET status = 'onaylandi', approved_at = datetime('now'), approver_name = ?, approver_ip = ?,
            billing_json = ?, payment_method = ?, updated_at = datetime('now') WHERE id = ? AND status = 'gonderildi'");
        $stmt->execute([$name, client_ip(), json_encode($billing + ['email' => $email], JSON_UNESCAPED_UNICODE), $payMethod, (int) $q['id']]);
        if ($stmt->rowCount() === 0) {
            fail('ALREADY_DONE', 409);
        }
        $pdo->prepare("UPDATE corporate_requests SET status = 'anlasildi' WHERE code = ?")->execute([$q['request_code']]);
        $q = quote_by_token((string) $q['token']);
        if ($payMethod === 'havale') {
            try {
                send_quote_notice((int) $q['id'], 'havale');
            } catch (Throwable $e) {
                error_log('eshki teklif bildirimi: ' . $e->getMessage());
            }
            json_out(public_quote($q));
        }
        $r = request_by_code((string) $q['request_code']);
        $pay = start_quote_payment($q, $email, $name, $billing['adres'], $r ? (string) $r['phone'] : '');
        json_out(public_quote(quote_by_token((string) $q['token'])) + $pay);
    }

    if ($action === 'pay') {
        if ($q['status'] !== 'onaylandi' || $q['payment_method'] !== 'kart' || $q['payment_status'] === 'odendi') {
            fail('ALREADY_DONE', 409);
        }
        $billing = json_list((string) $q['billing_json']);
        $r = request_by_code((string) $q['request_code']);
        $pay = start_quote_payment($q, (string) ($billing['email'] ?? ''), (string) $q['approver_name'], (string) ($billing['adres'] ?? ''), $r ? (string) $r['phone'] : '');
        json_out(public_quote(quote_by_token((string) $q['token'])) + $pay);
    }

    fail('UNKNOWN_ACTION', 404);
} catch (PDOException $e) {
    error_log('eshki teklif: ' . $e->getMessage());
    fail('UNAVAILABLE', 503);
}
