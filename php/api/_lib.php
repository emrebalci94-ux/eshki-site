<?php
// Eshki API ortak yardımcıları (PHP 7.4+). Bu dosya doğrudan açılmaz.
declare(strict_types=1);

if (basename($_SERVER['SCRIPT_FILENAME'] ?? '') === '_lib.php') {
    http_response_code(404);
    exit;
}

ini_set('display_errors', '0');
error_reporting(E_ALL);
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

/** Veri klasörü: web kökünün (public_html) bir üstünde, dışarıdan erişilemez. */
function data_dir(): string
{
    $dir = dirname(__DIR__, 2) . '/eshki-data';
    if (!is_dir($dir)) {
        @mkdir($dir, 0750, true);
    }
    if (!is_dir($dir) || !is_writable($dir)) {
        throw new RuntimeException('DATA_DIR_UNAVAILABLE');
    }
    if (!file_exists($dir . '/.htaccess')) {
        @file_put_contents($dir . '/.htaccess', "Require all denied\n");
    }
    return $dir;
}

function db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }
    $pdo = new PDO('sqlite:' . data_dir() . '/eshki.sqlite');
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    $pdo->exec('PRAGMA busy_timeout = 5000');
    $pdo->exec('PRAGMA journal_mode = WAL');
    $pdo->exec("CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        status TEXT NOT NULL DEFAULT 'yeni',
        name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT,
        city TEXT NOT NULL, address TEXT NOT NULL, note TEXT,
        gift INTEGER NOT NULL DEFAULT 0, gift_note TEXT,
        items_json TEXT NOT NULL, subtotal_kurus INTEGER NOT NULL, item_count INTEGER NOT NULL)");
    $pdo->exec('CREATE INDEX IF NOT EXISTS orders_status_idx ON orders (status)');
    $pdo->exec("CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY, value TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')))");
    $pdo->exec("CREATE TABLE IF NOT EXISTS corporate_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        status TEXT NOT NULL DEFAULT 'yeni',
        company TEXT NOT NULL, contact_name TEXT NOT NULL, role TEXT,
        phone TEXT NOT NULL, email TEXT NOT NULL, city TEXT,
        quantity TEXT NOT NULL, products TEXT, customizations TEXT,
        deadline TEXT, message TEXT, files_json TEXT NOT NULL DEFAULT '[]')");
    $pdo->exec('CREATE INDEX IF NOT EXISTS corporate_requests_status_idx ON corporate_requests (status)');
    $pdo->exec("CREATE TABLE IF NOT EXISTS products (
        sku TEXT PRIMARY KEY, name TEXT NOT NULL, grams INTEGER NOT NULL,
        price_kurus INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')))");
    migrate_orders($pdo);
    seed_products($pdo);
    return $pdo;
}

/** Ödeme alanlarını orders tablosuna ekler (yalnızca eksikse; mevcut veri korunur). */
function migrate_orders(PDO $pdo): void
{
    $have = [];
    foreach ($pdo->query('PRAGMA table_info(orders)')->fetchAll() as $col) {
        $have[$col['name']] = true;
    }
    $add = [
        'merchant_oid' => 'TEXT',
        'status_token' => 'TEXT',
        'payment_status' => "TEXT NOT NULL DEFAULT 'yok'",
        'shipping_kurus' => 'INTEGER NOT NULL DEFAULT 0',
        'total_kurus' => 'INTEGER',
        'paid_kurus' => 'INTEGER',
        'payment_type' => 'TEXT',
        'installment' => 'INTEGER',
        'failed_reason' => 'TEXT',
        'test_payment' => 'INTEGER NOT NULL DEFAULT 0',
        'paid_at' => 'TEXT',
        'contract_accepted_at' => 'TEXT',
        'customer_ip' => 'TEXT',
        'cargo_company' => 'TEXT',
        'tracking_no' => 'TEXT',
        'shipped_at' => 'TEXT',
    ];
    foreach ($add as $name => $type) {
        if (!isset($have[$name])) {
            $pdo->exec("ALTER TABLE orders ADD COLUMN $name $type");
        }
    }
    $pdo->exec('CREATE UNIQUE INDEX IF NOT EXISTS orders_oid_idx ON orders (merchant_oid)');
}

// ── Site ayarları (settings tablosu) ───────────────────────────────────

function setting_get(string $key, ?string $default = null): ?string
{
    $stmt = db()->prepare('SELECT value FROM settings WHERE key = ?');
    $stmt->execute([$key]);
    $row = $stmt->fetch();
    return $row ? (string) $row['value'] : $default;
}

function setting_set(string $key, string $value): void
{
    // INSERT OR REPLACE: eski SQLite sürümlerinde de çalışır (ON CONFLICT gerekmez).
    db()->prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))")
        ->execute([$key, $value]);
}

/** @return array{merchant_id:string,merchant_key:string,merchant_salt:string,test_mode:bool,ready:bool} */
function paytr_config(): array
{
    $id = (string) setting_get('paytr_merchant_id', '');
    $key = (string) setting_get('paytr_merchant_key', '');
    $salt = (string) setting_get('paytr_merchant_salt', '');
    return [
        'merchant_id' => $id,
        'merchant_key' => $key,
        'merchant_salt' => $salt,
        'test_mode' => setting_get('paytr_test_mode', '1') === '1',
        'ready' => $id !== '' && $key !== '' && $salt !== '',
    ];
}

/** Kargo ücreti, kuruş cinsinden (panelden girilir; varsayılan 0). */
function shipping_kurus(): int
{
    return max(0, (int) setting_get('shipping_kurus', '0'));
}

/** Ziyaretçinin gerçek IP adresi (Plesk'te nginx önde, Apache arkada çalışır). */
function client_ip(): string
{
    $ip = (string) ($_SERVER['REMOTE_ADDR'] ?? '');
    if ($ip === '' || $ip === '127.0.0.1' || $ip === '::1') {
        $fwd = (string) ($_SERVER['HTTP_X_FORWARDED_FOR'] ?? $_SERVER['HTTP_X_REAL_IP'] ?? '');
        $first = trim(explode(',', $fwd)[0]);
        if (filter_var($first, FILTER_VALIDATE_IP)) {
            $ip = $first;
        }
    }
    return substr($ip, 0, 39);
}

function json_out($body, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function fail(string $error, int $status = 400): void
{
    json_out(['ok' => false, 'error' => $error], $status);
}

function require_post(): void
{
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
        fail('METHOD_NOT_ALLOWED', 405);
    }
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin !== '') {
        $host = $_SERVER['HTTP_HOST'] ?? '';
        $originHost = parse_url($origin, PHP_URL_HOST);
        if (!is_string($originHost) || strcasecmp($originHost, preg_replace('/:\d+$/', '', $host)) !== 0) {
            fail('FORBIDDEN', 403);
        }
    }
}

/** @return array<string,mixed> */
function json_body(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || strlen($raw) > 200000) {
        fail('BAD_REQUEST');
    }
    $data = json_decode((string) $raw, true);
    if (!is_array($data)) {
        fail('BAD_REQUEST');
    }
    return $data;
}

function str_field(array $src, string $key, int $min, int $max): string
{
    $v = $src[$key] ?? '';
    if (!is_string($v)) {
        fail('INVALID');
    }
    $v = trim($v);
    $len = mb_strlen($v, 'UTF-8');
    if ($len < $min || $len > $max) {
        fail('INVALID');
    }
    return $v;
}

function valid_phone(string $phone): bool
{
    $digits = preg_replace('/\D/', '', $phone);
    $n = strlen((string) $digits);
    return $n >= 10 && $n <= 13;
}

function make_code(string $prefix): string
{
    $rand = strtoupper(substr(base_convert(bin2hex(random_bytes(5)), 16, 36), 0, 5));
    return $prefix . '-' . gmdate('ymd') . '-' . str_pad($rand, 5, '0', STR_PAD_LEFT);
}

/**
 * Ürünler veritabanında tutulur (fiyat ve stok panelden değişir). İlk kurulumda ve
 * _catalog.json'a yeni bir ürün eklendiğinde eksik satırlar oradan eklenir; mevcut
 * fiyatlara dokunulmaz.
 */
function seed_products(PDO $pdo): void
{
    $list = json_decode((string) @file_get_contents(__DIR__ . '/_catalog.json'), true);
    if (!is_array($list)) {
        return;
    }
    $stmt = $pdo->prepare('INSERT OR IGNORE INTO products (sku, name, grams, price_kurus, active, sort) VALUES (?, ?, ?, ?, 1, ?)');
    foreach (array_values($list) as $i => $v) {
        $stmt->execute([(string) $v['sku'], (string) $v['name'], (int) $v['grams'], (int) round(((float) $v['price']) * 100), $i]);
    }
}

/** @return array<string,array{sku:string,name:string,grams:int,price:float,price_kurus:int,active:bool}> */
function catalog(): array
{
    static $items = null;
    if ($items === null) {
        $items = [];
        foreach (db()->query('SELECT sku, name, grams, price_kurus, active FROM products ORDER BY sort, sku')->fetchAll() as $r) {
            $items[$r['sku']] = [
                'sku' => (string) $r['sku'],
                'name' => (string) $r['name'],
                'grams' => (int) $r['grams'],
                'price_kurus' => (int) $r['price_kurus'],
                'price' => ((int) $r['price_kurus']) / 100,
                'active' => (int) $r['active'] === 1,
            ];
        }
    }
    return $items;
}

// ── Panel şifresi (PBKDF2-SHA256; eski sistemle aynı biçim) ─────────────

const PBKDF2_ITERATIONS = 100000;

function hash_panel_password(string $password): string
{
    $salt = random_bytes(16);
    $hash = hash_pbkdf2('sha256', $password, $salt, PBKDF2_ITERATIONS, 32, true);
    return 'pbkdf2$' . PBKDF2_ITERATIONS . '$' . base64_encode($salt) . '$' . base64_encode($hash);
}

function verify_panel_password(string $password, string $stored): bool
{
    $parts = explode('$', $stored);
    if (count($parts) !== 4 || $parts[0] !== 'pbkdf2') {
        return false;
    }
    $salt = base64_decode($parts[2], true);
    if ($salt === false) {
        return false;
    }
    $candidate = base64_encode(hash_pbkdf2('sha256', $password, $salt, (int) $parts[1], 32, true));
    return hash_equals($parts[3], $candidate);
}

function stored_panel_hash(): ?string
{
    $row = db()->query("SELECT value FROM settings WHERE key = 'panel_password'")->fetch();
    return $row ? (string) $row['value'] : null;
}

/** "ok" | "unset" | "denied" */
function check_key(string $key): string
{
    $stored = stored_panel_hash();
    if ($stored === null) {
        return 'unset';
    }
    if ($key === '') {
        return 'denied';
    }
    // Kaba kuvvet denemelerini yavaşlat.
    $ok = verify_panel_password($key, $stored);
    if (!$ok) {
        usleep(400000);
    }
    return $ok ? 'ok' : 'denied';
}

function json_list(?string $value): array
{
    if ($value === null || $value === '') {
        return [];
    }
    $parsed = json_decode($value, true);
    return is_array($parsed) ? $parsed : [];
}

// ── Sipariş onayı e-postası ────────────────────────────────────────────
// Mesafeli Sözleşmeler Yönetmeliği gereği sözleşme metni, ödeme onayından sonra
// kalıcı veri saklayıcısıyla (e-posta) alıcıya iletilir. Mağazaya ayrıca kısa bir "yeni sipariş" bildirimi gider.

function legal_texts(): array
{
    $raw = @file_get_contents(__DIR__ . '/_legal.json');
    $data = is_string($raw) ? json_decode($raw, true) : null;
    return is_array($data) ? $data : [];
}

function fill_seller(string $text, array $seller): string
{
    return (string) preg_replace_callback('/\{(\w+)\}/', function ($m) use ($seller) {
        return isset($seller[$m[1]]) ? (string) $seller[$m[1]] : $m[0];
    }, $text);
}

function tl(int $kurus): string
{
    return number_format($kurus / 100, 2, ',', '.') . ' TL';
}

function send_order_mail(string $oid): void
{
    $stmt = db()->prepare('SELECT * FROM orders WHERE merchant_oid = ?');
    $stmt->execute([$oid]);
    $o = $stmt->fetch();
    if (!$o || !filter_var((string) $o['email'], FILTER_VALIDATE_EMAIL)) {
        return;
    }
    $legal = legal_texts();
    $seller = (array) ($legal['seller'] ?? []);
    $shop = (string) ($seller['eposta'] ?? 'info@eshki.com.tr');

    $lines = [];
    $lines[] = 'Merhaba ' . $o['name'] . ',';
    $lines[] = '';
    $lines[] = 'Eshki siparişiniz için teşekkür ederiz. Ödemeniz alındı ve siparişiniz hazırlanmaya başladı.';
    $lines[] = '';
    $lines[] = 'Sipariş numarası: ' . $o['code'];
    $lines[] = 'Sipariş tarihi: ' . $o['created_at'] . ' (UTC)';
    $lines[] = '';
    foreach (json_list((string) $o['items_json']) as $it) {
        $lines[] = sprintf('%d x %s  -  %s', (int) $it['qty'], (string) $it['name'], tl((int) round(((float) $it['total']) * 100)));
    }
    $lines[] = 'Ara toplam: ' . tl((int) $o['subtotal_kurus']) . ' (KDV dahil)';
    if ((int) $o['shipping_kurus'] > 0) {
        $lines[] = 'Kargo: ' . tl((int) $o['shipping_kurus']);
    }
    $lines[] = 'Toplam: ' . tl((int) $o['total_kurus']);
    if ($o['paid_kurus'] !== null && (int) $o['paid_kurus'] !== (int) $o['total_kurus']) {
        $lines[] = 'Kartınızdan çekilen (taksit farkı dahil): ' . tl((int) $o['paid_kurus']);
    }
    $lines[] = '';
    $lines[] = 'Teslimat: ' . $o['name'] . ', ' . $o['address'] . ', ' . $o['city'] . ' · ' . $o['phone'];
    $lines[] = '';
    $lines[] = 'Sorularınız için: ' . ($seller['telefon'] ?? '') . ' · ' . $shop;
    $lines[] = '';
    foreach (['on-bilgilendirme', 'mesafeli-satis-sozlesmesi'] as $slug) {
        $doc = $legal['docs'][$slug] ?? null;
        if (!is_array($doc)) {
            continue;
        }
        $lines[] = str_repeat('=', 60);
        $lines[] = mb_strtoupper((string) $doc['title'], 'UTF-8');
        $lines[] = str_repeat('=', 60);
        $lines[] = fill_seller((string) $doc['intro'], $seller);
        foreach ((array) $doc['sections'] as $section) {
            $lines[] = '';
            $lines[] = (string) $section['h'];
            foreach ((array) $section['p'] as $para) {
                $lines[] = fill_seller((string) $para, $seller);
            }
        }
        $lines[] = '';
    }
    $lines[] = 'Bu sözleşme, ' . $o['contract_accepted_at'] . ' (UTC) tarihinde ' . $o['customer_ip'] . ' IP adresinden elektronik ortamda onaylanmıştır.';

    $body = implode("\r\n", $lines);
    $subject = '=?UTF-8?B?' . base64_encode('Eshki siparişiniz: ' . $o['code']) . '?=';
    $headers = [
        'From: =?UTF-8?B?' . base64_encode('Eshki') . '?= <' . $shop . '>',
        'Reply-To: ' . $shop,
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8',
        'Content-Transfer-Encoding: base64',
    ];
    $ok = @mail((string) $o['email'], $subject, chunk_split(base64_encode($body)), implode("\r\n", $headers), '-f' . $shop);
    if (!$ok) {
        error_log('eshki siparis e-postasi gonderilemedi: ' . $o['code']);
    }
}


/** Düz metin e-posta gönderir (UTF-8, base64). */
function send_plain_mail(string $to, string $subject, string $body, string $replyTo = ''): bool
{
    $legal = legal_texts();
    $shop = (string) (($legal['seller'] ?? [])['eposta'] ?? 'info@eshki.com.tr');
    $headers = [
        'From: =?UTF-8?B?' . base64_encode('Eshki') . '?= <' . $shop . '>',
        'Reply-To: ' . ($replyTo !== '' ? $replyTo : $shop),
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8',
        'Content-Transfer-Encoding: base64',
    ];
    return @mail($to, '=?UTF-8?B?' . base64_encode($subject) . '?=', chunk_split(base64_encode($body)), implode("\r\n", $headers), '-f' . $shop);
}

/** Yeni sipariş bildiriminin gideceği adresler (panel → Ayarlar). */
function notify_emails(): array
{
    $raw = (string) setting_get('notify_emails', 'info@eshki.com.tr');
    $out = [];
    foreach (preg_split('/[\s,;]+/', $raw) as $e) {
        if ($e !== '' && filter_var($e, FILTER_VALIDATE_EMAIL)) {
            $out[] = $e;
        }
    }
    return array_values(array_unique($out));
}

/** Ödeme onaylanınca mağazaya giden kısa bildirim. */
function send_new_order_notice(string $oid): void
{
    $stmt = db()->prepare('SELECT * FROM orders WHERE merchant_oid = ?');
    $stmt->execute([$oid]);
    $o = $stmt->fetch();
    $to = notify_emails();
    if (!$o || count($to) === 0) {
        return;
    }
    $lines = [];
    $lines[] = 'Yeni sipariş geldi' . ((int) $o['test_payment'] === 1 ? ' (TEST ÖDEMESİ)' : '') . '.';
    $lines[] = '';
    $lines[] = 'Sipariş: ' . $o['code'];
    $lines[] = 'Toplam: ' . tl((int) $o['total_kurus']);
    $lines[] = '';
    foreach (json_list((string) $o['items_json']) as $it) {
        $lines[] = sprintf('%d x %s', (int) $it['qty'], (string) $it['name']);
    }
    $lines[] = '';
    $lines[] = 'Müşteri: ' . $o['name'] . ' · ' . $o['phone'] . ' · ' . $o['email'];
    $lines[] = 'Adres: ' . $o['address'] . ', ' . $o['city'];
    if ((int) $o['gift'] === 1) {
        $lines[] = 'HEDİYE PAKETİ' . ((string) $o['gift_note'] !== '' ? ' · Not: ' . $o['gift_note'] : '');
    }
    if ((string) $o['note'] !== '') {
        $lines[] = 'Müşteri notu: ' . $o['note'];
    }
    $lines[] = '';
    $lines[] = 'Panel: https://eshki.com.tr/panel/';
    $subject = 'Yeni sipariş ' . $o['code'] . ' · ' . tl((int) $o['total_kurus']) . ((int) $o['test_payment'] === 1 ? ' (test)' : '');
    $ok = send_plain_mail(implode(', ', $to), $subject, implode("\r\n", $lines), (string) $o['email']);
    if (!$ok) {
        error_log('eshki yeni siparis bildirimi gonderilemedi: ' . $o['code']);
    }
}

/** Kargo firmaları ve takip sayfaları. {no} takip numarasıyla değişir. */
const CARGO_COMPANIES = [
    'yurtici' => ['name' => 'Yurtiçi Kargo', 'url' => 'https://www.yurticikargo.com/tr/online-servisler/gonderi-sorgula?code={no}'],
    'aras' => ['name' => 'Aras Kargo', 'url' => 'https://kargotakip.araskargo.com.tr/mainpage.aspx?code={no}'],
    'mng' => ['name' => 'MNG Kargo (DHL eCommerce)', 'url' => 'https://www.dhlecommerce.com.tr/gonderitakip'],
];

function tracking_url(string $company, string $no): string
{
    $c = CARGO_COMPANIES[$company] ?? null;
    return $c ? str_replace('{no}', rawurlencode($no), $c['url']) : '';
}

/** Sipariş kargoya verilince müşteriye giden e-posta. */
function send_shipping_mail(string $code): bool
{
    $stmt = db()->prepare('SELECT * FROM orders WHERE code = ?');
    $stmt->execute([$code]);
    $o = $stmt->fetch();
    if (!$o || !filter_var((string) $o['email'], FILTER_VALIDATE_EMAIL)) {
        return false;
    }
    $company = (string) $o['cargo_company'];
    $no = (string) $o['tracking_no'];
    $legal = legal_texts();
    $seller = (array) ($legal['seller'] ?? []);
    $lines = [];
    $lines[] = 'Merhaba ' . $o['name'] . ',';
    $lines[] = '';
    $lines[] = $o['code'] . ' numaralı Eshki siparişiniz kargoya verildi.';
    $lines[] = '';
    $lines[] = 'Kargo firması: ' . (CARGO_COMPANIES[$company]['name'] ?? $company);
    $lines[] = 'Takip numarası: ' . $no;
    $url = tracking_url($company, $no);
    if ($url !== '') {
        $lines[] = 'Kargonuzu buradan izleyebilirsiniz: ' . $url;
    }
    $lines[] = '';
    $lines[] = 'Teslimat adresi: ' . $o['address'] . ', ' . $o['city'];
    $lines[] = '';
    $lines[] = 'Paketi teslim alırken lütfen kontrol edin; hasarlı ise kargo görevlisine tutanak tutturun ve bize haber verin.';
    $lines[] = '';
    $lines[] = 'Afiyet olsun,';
    $lines[] = 'Eshki · ' . ($seller['telefon'] ?? '') . ' · ' . ($seller['eposta'] ?? '');
    return send_plain_mail((string) $o['email'], 'Eshki siparişiniz kargoda: ' . $o['code'], implode("\r\n", $lines));
}

/** Kurumsal talep gelince: mağazaya bildirim, talep sahibine alındı e-postası. */
function send_corporate_mails(string $code): void
{
    $stmt = db()->prepare('SELECT * FROM corporate_requests WHERE code = ?');
    $stmt->execute([$code]);
    $r = $stmt->fetch();
    if (!$r) {
        return;
    }
    $products = json_list((string) $r['products']);
    $custom = json_list((string) $r['customizations']);
    $files = json_list((string) $r['files_json']);

    $to = notify_emails();
    if (count($to) > 0) {
        $l = [];
        $l[] = 'Yeni kurumsal talep geldi.';
        $l[] = '';
        $l[] = 'Talep: ' . $r['code'];
        $l[] = 'Şirket: ' . $r['company'];
        $l[] = 'Yetkili: ' . $r['contact_name'] . ((string) $r['role'] !== '' ? ' (' . $r['role'] . ')' : '');
        $l[] = 'Telefon: ' . $r['phone'];
        $l[] = 'E-posta: ' . $r['email'];
        if ((string) $r['city'] !== '') {
            $l[] = 'Şehir: ' . $r['city'];
        }
        $l[] = 'Adet: ' . $r['quantity'];
        $l[] = 'Ürün: ' . (count($products) ? implode(', ', $products) : 'Belirtilmedi');
        if (count($custom)) {
            $l[] = 'Kişiselleştirme: ' . implode(', ', $custom);
        }
        if ((string) $r['deadline'] !== '') {
            $l[] = 'Teslim tarihi: ' . $r['deadline'];
        }
        if ((string) $r['message'] !== '') {
            $l[] = '';
            $l[] = 'Mesaj:';
            $l[] = (string) $r['message'];
        }
        if (count($files)) {
            $l[] = '';
            $l[] = 'Ekler (panelden indirilebilir): ' . implode(', ', array_map(function ($f) {
                return (string) ($f['name'] ?? '');
            }, $files));
        }
        $l[] = '';
        $l[] = 'Panel: https://eshki.com.tr/panel/';
        $subject = 'Yeni kurumsal talep ' . $r['code'] . ' · ' . $r['company'] . ' · ' . $r['quantity'] . ' adet';
        if (!send_plain_mail(implode(', ', $to), $subject, implode("\r\n", $l), (string) $r['email'])) {
            error_log('eshki kurumsal bildirimi gonderilemedi: ' . $code);
        }
    }

    if (filter_var((string) $r['email'], FILTER_VALIDATE_EMAIL)) {
        $seller = (array) (legal_texts()['seller'] ?? []);
        $l = [];
        $l[] = 'Merhaba ' . $r['contact_name'] . ',';
        $l[] = '';
        $l[] = 'Eshki kurumsal hediye talebiniz bize ulaştı. Talep numaranız: ' . $r['code'];
        $l[] = '';
        $l[] = 'Ekibimiz talebinizi inceleyip en kısa sürede sizinle iletişime geçecek ve size özel teklifimizi iletecek.';
        $l[] = '';
        $l[] = 'Talep özeti: ' . $r['quantity'] . ' adet · ' . (count($products) ? implode(', ', $products) : 'ürün seçimi birlikte yapılacak')
            . (count($custom) ? ' · ' . implode(', ', $custom) : '');
        $l[] = '';
        $l[] = 'Sorularınız için bu e-postayı yanıtlayabilir ya da ' . ($seller['telefon'] ?? '') . ' numarasını arayabilirsiniz.';
        $l[] = '';
        $l[] = 'Eshki · eshki.com.tr';
        send_plain_mail((string) $r['email'], 'Eshki kurumsal talebiniz alındı: ' . $r['code'], implode("\r\n", $l));
    }
}
