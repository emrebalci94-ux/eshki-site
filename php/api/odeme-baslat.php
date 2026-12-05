<?php
// Sepetten ödeme başlatır: siparişi "ödeme bekliyor" olarak kaydeder, PayTR'den iFrame anahtarı alır.
// POST JSON: {customer:{...}, items:[{sku,qty}], contract:true, website:""}
declare(strict_types=1);
require __DIR__ . '/_lib.php';

require_post();
$data = json_body();

$customer = $data['customer'] ?? null;
$items = $data['items'] ?? null;
if (!is_array($customer) || !is_array($items) || count($items) < 1 || count($items) > 12) {
    fail('INVALID');
}
// Bal tuzağı: botlar gizli alanı doldurur.
if (isset($data['website']) && $data['website'] !== '') {
    fail('INVALID');
}
if (($data['contract'] ?? false) !== true) {
    fail('CONTRACT_REQUIRED');
}

$name = str_field($customer, 'name', 3, 60);
$phone = str_field($customer, 'phone', 10, 20);
$email = str_field($customer, 'email', 5, 100);
$city = str_field($customer, 'city', 2, 60);
$address = str_field($customer, 'address', 10, 380);
$note = str_field($customer, 'note', 0, 600);
$gift = ($customer['gift'] ?? false) === true;
$lang = in_array($data['lang'] ?? 'tr', ['tr', 'en', 'ar', 'it', 'fr'], true) ? (string) $data['lang'] : 'tr';
$giftNote = $gift ? str_field($customer, 'giftNote', 0, 300) : '';
if (!valid_phone($phone)) {
    fail('INVALID_PHONE');
}
// PayTR e-postada Türkçe karakter kabul etmez.
if (!filter_var($email, FILTER_VALIDATE_EMAIL) || preg_match('/[^\x20-\x7E]/', $email)) {
    fail('INVALID_EMAIL');
}

$cfg = paytr_config();
if (!$cfg['ready']) {
    fail('PAYMENT_NOT_CONFIGURED', 503);
}

// Fiyatlar tarayıcıdan değil, sunucudaki katalogdan hesaplanır.
$merged = [];
foreach ($items as $item) {
    if (!is_array($item) || !is_string($item['sku'] ?? null) || !is_int($item['qty'] ?? null)) {
        fail('INVALID');
    }
    $sku = $item['sku'];
    $qty = $item['qty'];
    if ($qty < 1 || $qty > 20 || strlen($sku) > 20) {
        fail('INVALID');
    }
    $merged[$sku] = min(20, ($merged[$sku] ?? 0) + $qty);
}

try {
    $catalog = catalog();
} catch (Throwable $e) {
    error_log('eshki katalog: ' . $e->getMessage());
    fail('ORDER_STORE_UNAVAILABLE', 503);
}
$lines = [];
$basket = [];
$subtotalKurus = 0;
$itemCount = 0;
foreach ($merged as $sku => $qty) {
    if (!isset($catalog[$sku])) {
        fail('UNKNOWN_ITEM');
    }
    $v = $catalog[$sku];
    if (!$v['active']) {
        json_out(['ok' => false, 'error' => 'SOLD_OUT', 'reason' => $v['name']], 409);
    }
    $unitKurus = $v['price_kurus'];
    $lines[] = [
        'sku' => $v['sku'],
        'name' => $v['name'],
        'grams' => (int) $v['grams'],
        'qty' => $qty,
        'unit' => $unitKurus / 100,
        'total' => ($unitKurus * $qty) / 100,
        'kdv' => $v['kdv'],
    ];
    $basket[] = [$v['name'], number_format($unitKurus / 100, 2, '.', ''), $qty];
    $subtotalKurus += $unitKurus * $qty;
    $itemCount += $qty;
}
$shippingKurus = shipping_kurus();
if ($shippingKurus > 0) {
    $basket[] = ['Kargo', number_format($shippingKurus / 100, 2, '.', ''), 1];
}
$totalKurus = $subtotalKurus + $shippingKurus;

$ip = client_ip();
$statusToken = bin2hex(random_bytes(16));
$testMode = $cfg['test_mode'] ? '1' : '0';

// Siparişi kaydet. merchant_oid PayTR için yalnızca harf ve rakam içerir.
$pdo = db();
$code = '';
$oid = '';
try {
    $stmt = $pdo->prepare("INSERT INTO orders (code, status, name, phone, email, city, address, note, gift, gift_note, items_json, subtotal_kurus, item_count,
        merchant_oid, status_token, payment_status, shipping_kurus, total_kurus, test_payment, contract_accepted_at, customer_ip, shipping_kdv_rate, lang)
        VALUES (?, 'odeme_bekliyor', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'bekliyor', ?, ?, ?, datetime('now'), ?, ?, ?)");
    for ($attempt = 0; $attempt < 3; $attempt++) {
        $code = make_code('ESH');
        $oid = str_replace('-', '', $code);
        try {
            $stmt->execute([
                $code, $name, $phone, $email, $city, $address, $note,
                $gift ? 1 : 0, $giftNote,
                json_encode($lines, JSON_UNESCAPED_UNICODE),
                $subtotalKurus, $itemCount,
                $oid, $statusToken, $shippingKurus, $totalKurus, (int) $testMode, $ip, shipping_kdv_rate(), $lang,
            ]);
            break;
        } catch (PDOException $e) {
            if ($attempt === 2 || stripos($e->getMessage(), 'UNIQUE') === false) {
                throw $e;
            }
        }
    }
} catch (Throwable $e) {
    error_log('eshki odeme kayit: ' . $e->getMessage());
    fail('ORDER_STORE_UNAVAILABLE', 503);
}

// PayTR iFrame anahtarı iste.
$userBasket = base64_encode((string) json_encode($basket, JSON_UNESCAPED_UNICODE));
$noInstallment = '0'; // taksit seçenekleri PayTR mağaza ayarlarına göre
$maxInstallment = '0';
$currency = 'TL';
$hashStr = $cfg['merchant_id'] . $ip . $oid . $email . $totalKurus . $userBasket . $noInstallment . $maxInstallment . $currency . $testMode;
$paytrToken = base64_encode(hash_hmac('sha256', $hashStr . $cfg['merchant_salt'], $cfg['merchant_key'], true));
$site = 'https://eshki.com.tr';

$post = [
    'merchant_id' => $cfg['merchant_id'],
    'user_ip' => $ip,
    'merchant_oid' => $oid,
    'email' => $email,
    'payment_amount' => $totalKurus,
    'paytr_token' => $paytrToken,
    'user_basket' => $userBasket,
    'debug_on' => $testMode,
    'no_installment' => $noInstallment,
    'max_installment' => $maxInstallment,
    'user_name' => $name,
    'user_address' => mb_substr($address . ', ' . $city, 0, 400, 'UTF-8'),
    'user_phone' => $phone,
    'merchant_ok_url' => $site . '/odeme/sonuc/?d=ok',
    'merchant_fail_url' => $site . '/odeme/sonuc/?d=hata',
    'timeout_limit' => '30',
    'currency' => $currency,
    'test_mode' => $testMode,
    'lang' => $lang === 'tr' ? 'tr' : 'en',
];

$ch = curl_init(getenv('ESHKI_PAYTR_TOKEN_URL') ?: 'https://www.paytr.com/odeme/api/get-token');
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_POST => true,
    CURLOPT_POSTFIELDS => $post,
    CURLOPT_FRESH_CONNECT => true,
    CURLOPT_TIMEOUT => 20,
]);
$raw = curl_exec($ch);
$curlErr = curl_error($ch);
curl_close($ch);

$result = is_string($raw) ? json_decode($raw, true) : null;
if (!is_array($result) || ($result['status'] ?? '') !== 'success' || !is_string($result['token'] ?? null)) {
    $reason = is_array($result) ? (string) ($result['reason'] ?? 'bilinmiyor') : ('baglanti: ' . $curlErr);
    error_log('eshki paytr token: ' . $reason);
    $pdo->prepare("UPDATE orders SET status = 'odeme_basarisiz', payment_status = 'basarisiz', failed_reason = ? WHERE code = ?")
        ->execute(['Ödeme başlatılamadı: ' . mb_substr($reason, 0, 200, 'UTF-8'), $code]);
    json_out([
        'ok' => false,
        'error' => 'PAYMENT_START_FAILED',
        // Test modunda hata nedenini göster (kurulum sırasında işe yarar).
        'reason' => $cfg['test_mode'] ? $reason : null,
    ], 502);
}

json_out([
    'ok' => true,
    'code' => $code,
    'statusToken' => $statusToken,
    'iframeToken' => $result['token'],
    'total' => $totalKurus / 100,
    'testMode' => $cfg['test_mode'],
]);
