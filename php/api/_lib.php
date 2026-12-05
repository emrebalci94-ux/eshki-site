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
    $pdo->exec("CREATE TABLE IF NOT EXISTS corporate_notes (
        id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')), text TEXT NOT NULL)");
    $pdo->exec('CREATE INDEX IF NOT EXISTS corporate_notes_code_idx ON corporate_notes (code)');
    $pdo->exec("CREATE TABLE IF NOT EXISTS quotes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        quote_no TEXT NOT NULL UNIQUE, request_code TEXT NOT NULL, token TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        sent_at TEXT, viewed_at TEXT, valid_until TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'taslak',
        lines_json TEXT NOT NULL, kdv_rate INTEGER NOT NULL, shipping_kurus INTEGER NOT NULL DEFAULT 0, note TEXT,
        subtotal_kurus INTEGER NOT NULL, kdv_kurus INTEGER NOT NULL, total_kurus INTEGER NOT NULL,
        approved_at TEXT, approver_name TEXT, approver_ip TEXT, billing_json TEXT,
        payment_method TEXT, payment_status TEXT NOT NULL DEFAULT 'yok',
        paid_kurus INTEGER, paid_at TEXT, test_payment INTEGER NOT NULL DEFAULT 0, failed_reason TEXT)");
    $pdo->exec('CREATE INDEX IF NOT EXISTS quotes_request_idx ON quotes (request_code)');
    $qcols = [];
    foreach ($pdo->query('PRAGMA table_info(quotes)')->fetchAll() as $col) {
        $qcols[$col['name']] = true;
    }
    foreach (['shipping_kdv' => 'INTEGER', 'ship_status' => 'TEXT', 'cargo_company' => 'TEXT', 'tracking_no' => 'TEXT', 'shipped_at' => 'TEXT', 'packed_at' => 'TEXT', 'packed_by' => 'TEXT'] as $c => $t) {
        if (!isset($qcols[$c])) {
            $pdo->exec("ALTER TABLE quotes ADD COLUMN $c $t");
        }
    }
    $pdo->exec("CREATE TABLE IF NOT EXISTS quote_payments (
        merchant_oid TEXT PRIMARY KEY, quote_id INTEGER NOT NULL, total_kurus INTEGER NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')), status TEXT NOT NULL DEFAULT 'bekliyor')");
    $pdo->exec("CREATE TABLE IF NOT EXISTS staff_users (
        id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE COLLATE NOCASE, pass_hash TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')), last_login TEXT)");
    $pdo->exec("CREATE TABLE IF NOT EXISTS staff_sessions (
        token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), expires_at TEXT NOT NULL)");
    $pdo->exec("CREATE TABLE IF NOT EXISTS order_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT NOT NULL, at TEXT NOT NULL DEFAULT (datetime('now')),
        actor TEXT NOT NULL, action TEXT NOT NULL, detail TEXT)");
    $pdo->exec('CREATE INDEX IF NOT EXISTS order_events_ref_idx ON order_events (ref)');
    $pdo->exec("CREATE TABLE IF NOT EXISTS login_failures (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL COLLATE NOCASE, ip TEXT, at TEXT NOT NULL DEFAULT (datetime('now')))");
    migrate_orders($pdo);
    $have = [];
    foreach ($pdo->query('PRAGMA table_info(corporate_requests)')->fetchAll() as $col) {
        $have[$col['name']] = true;
    }
    if (!isset($have['follow_up'])) {
        $pdo->exec('ALTER TABLE corporate_requests ADD COLUMN follow_up TEXT');
    }
    if (!isset($have['occasions'])) {
        $pdo->exec('ALTER TABLE corporate_requests ADD COLUMN occasions TEXT');
    }
    if (!isset($have['lang'])) {
        $pdo->exec("ALTER TABLE corporate_requests ADD COLUMN lang TEXT NOT NULL DEFAULT 'tr'");
    }
    $have = [];
    foreach ($pdo->query('PRAGMA table_info(products)')->fetchAll() as $col) {
        $have[$col['name']] = true;
    }
    if (!isset($have['kdv_rate'])) {
        // Nar ekşisi: GTİP 20/21. fasıl → (I) sayılı liste, %1.
        $pdo->exec('ALTER TABLE products ADD COLUMN kdv_rate INTEGER NOT NULL DEFAULT 1');
    }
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
        'shipping_kdv_rate' => 'INTEGER',
        'packed_at' => 'TEXT',
        'packed_by' => 'TEXT',
        'lang' => "TEXT NOT NULL DEFAULT 'tr'",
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

/** Kargo ücretinin KDV oranı (kargo ayrı hizmet olarak, varsayılan %20). */
function shipping_kdv_rate(): int
{
    return max(0, min(30, (int) setting_get('kargo_kdv', '20')));
}

/** KDV dahil tutarın içindeki KDV (kuruş). */
function kdv_in(int $grossKurus, int $rate): int
{
    return $rate > 0 ? $grossKurus - (int) round($grossKurus * 100 / (100 + $rate)) : 0;
}

/**
 * Bir siparişin KDV dökümü: oran => [matrah, kdv] (kuruş). Fiyatlar KDV dahildir.
 * @return array<int,array{0:int,1:int}>
 */
function order_kdv_breakdown(array $o): array
{
    $by = [];
    foreach (json_list((string) $o['items_json']) as $it) {
        $rate = isset($it['kdv']) ? (int) $it['kdv'] : 10; // eski siparişler %10 ile hesaplanmıştı
        $gross = (int) round(((float) $it['total']) * 100);
        $by[$rate] = ($by[$rate] ?? 0) + $gross;
    }
    if ((int) $o['shipping_kurus'] > 0) {
        $rate = $o['shipping_kdv_rate'] !== null ? (int) $o['shipping_kdv_rate'] : 20;
        $by[$rate] = ($by[$rate] ?? 0) + (int) $o['shipping_kurus'];
    }
    ksort($by);
    $out = [];
    foreach ($by as $rate => $gross) {
        $k = kdv_in($gross, $rate);
        $out[$rate] = [$gross - $k, $k];
    }
    return $out;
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

/** @return array<string,array{sku:string,name:string,grams:int,price:float,price_kurus:int,active:bool,kdv:int}> */
function catalog(): array
{
    static $items = null;
    if ($items === null) {
        $items = [];
        foreach (db()->query('SELECT sku, name, grams, price_kurus, active, kdv_rate FROM products ORDER BY sort, sku')->fetchAll() as $r) {
            $items[$r['sku']] = [
                'sku' => (string) $r['sku'],
                'name' => (string) $r['name'],
                'grams' => (int) $r['grams'],
                'price_kurus' => (int) $r['price_kurus'],
                'price' => ((int) $r['price_kurus']) / 100,
                'active' => (int) $r['active'] === 1,
                'kdv' => (int) $r['kdv_rate'],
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
        $lines[] = 'Kargo: ' . tl((int) $o['shipping_kurus']) . ' (KDV dahil)';
    }
    $lines[] = 'Toplam: ' . tl((int) $o['total_kurus']);
    foreach (order_kdv_breakdown($o) as $rate => $mk) {
        $lines[] = '  İçindeki KDV %' . $rate . ': ' . tl($mk[1]) . ' (matrah ' . tl($mk[0]) . ')';
    }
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
    if ((string) ($o['lang'] ?? 'tr') !== 'tr') {
        $lines[] = 'Sipariş dili: ' . strtoupper((string) $o['lang']) . ' (müşteriyle bu dilde iletişim kurun)';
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
    $occasions = json_list((string) ($r['occasions'] ?? ''));
    $files = json_list((string) $r['files_json']);
    $lang = (string) ($r['lang'] ?? 'tr');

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
        if (count($occasions)) {
            $l[] = 'Vesile: ' . implode(', ', $occasions);
        }
        if ($lang !== 'tr') {
            $l[] = 'Form dili: ' . strtoupper($lang) . ' (müşteriyle bu dilde iletişim kurun)';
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


// ── Kurumsal teklifler ─────────────────────────────────────────────────

const QUOTE_STATUSES = ['taslak', 'gonderildi', 'onaylandi', 'odendi', 'iptal'];

function istanbul_today(): string
{
    return gmdate('Y-m-d', time() + 3 * 3600);
}

function kurumsal_kdv_rate(): int
{
    $v = (int) setting_get('kurumsal_kdv', '10');
    return max(0, min(30, $v));
}

/** @return array{bank:string,holder:string,iban:string} */
function bank_info(): array
{
    return [
        'bank' => (string) setting_get('bank_name', ''),
        'holder' => (string) setting_get('bank_holder', ''),
        'iban' => (string) setting_get('bank_iban', ''),
    ];
}

/**
 * Satırları doğrular, toplamları kuruş olarak hesaplar.
 * @return array{lines:array,subtotal:int,kdv:int,total:int}
 */
function quote_totals(array $rawLines, int $kdvRate, int $shippingKurus, int $shippingKdv = 20): array
{
    $lines = [];
    $net = 0;
    $kdvBy = [];
    foreach ($rawLines as $l) {
        if (!is_array($l)) {
            fail('INVALID_LINE');
        }
        $name = trim((string) ($l['name'] ?? ''));
        $qty = $l['qty'] ?? null;
        $unit = $l['unit'] ?? null;
        $rate = $l['kdv'] ?? $kdvRate;
        if ($name === '' || mb_strlen($name, 'UTF-8') > 160 || !is_int($qty) || $qty < 1 || $qty > 100000
            || (!is_int($unit) && !is_float($unit)) || $unit < 0 || $unit > 1000000 || !is_int($rate) || $rate < 0 || $rate > 30) {
            fail('INVALID_LINE');
        }
        $unitKurus = (int) round($unit * 100);
        $lines[] = ['name' => $name, 'qty' => $qty, 'unitKurus' => $unitKurus, 'kdv' => $rate];
        $lineNet = $unitKurus * $qty;
        $net += $lineNet;
        $kdvBy[$rate] = ($kdvBy[$rate] ?? 0) + $lineNet;
    }
    if (count($lines) === 0 || count($lines) > 30) {
        fail('INVALID_LINE');
    }
    if ($shippingKurus > 0) {
        $net += $shippingKurus;
        $kdvBy[$shippingKdv] = ($kdvBy[$shippingKdv] ?? 0) + $shippingKurus;
    }
    $kdv = 0;
    foreach ($kdvBy as $rate => $base) {
        $kdv += (int) round($base * $rate / 100);
    }
    return ['lines' => $lines, 'subtotal' => $net, 'kdv' => $kdv, 'total' => $net + $kdv];
}

/** Teklif KDV dökümü: [{rate, base, kdv}] (TL). */
function quote_kdv_breakdown(array $q): array
{
    $by = [];
    foreach (json_list((string) $q['lines_json']) as $l) {
        $rate = (int) ($l['kdv'] ?? $q['kdv_rate']);
        $by[$rate] = ($by[$rate] ?? 0) + (int) $l['unitKurus'] * (int) $l['qty'];
    }
    if ((int) $q['shipping_kurus'] > 0) {
        $rate = $q['shipping_kdv'] !== null ? (int) $q['shipping_kdv'] : (int) $q['kdv_rate'];
        $by[$rate] = ($by[$rate] ?? 0) + (int) $q['shipping_kurus'];
    }
    ksort($by);
    $out = [];
    foreach ($by as $rate => $base) {
        $out[] = ['rate' => $rate, 'base' => $base / 100, 'kdv' => ((int) round($base * $rate / 100)) / 100];
    }
    return $out;
}

function quote_url(string $token): string
{
    return 'https://eshki.com.tr/teklif/?t=' . $token;
}

function quote_by_token(string $token): ?array
{
    if (!preg_match('/^[a-f0-9]{32}$/', $token)) {
        return null;
    }
    $stmt = db()->prepare('SELECT * FROM quotes WHERE token = ?');
    $stmt->execute([$token]);
    $q = $stmt->fetch();
    return $q ?: null;
}

function request_by_code(string $code): ?array
{
    $stmt = db()->prepare('SELECT * FROM corporate_requests WHERE code = ?');
    $stmt->execute([$code]);
    $r = $stmt->fetch();
    return $r ?: null;
}

function format_day_tr(string $ymd): string
{
    $months = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
    $p = explode('-', $ymd);
    return count($p) === 3 ? ((int) $p[2]) . ' ' . $months[(int) $p[1] - 1] . ' ' . $p[0] : $ymd;
}

/** Teklif linkini firmaya e-postayla gönderir. */
function send_quote_mail(array $q): bool
{
    $r = request_by_code((string) $q['request_code']);
    if (!$r || !filter_var((string) $r['email'], FILTER_VALIDATE_EMAIL)) {
        return false;
    }
    $seller = (array) (legal_texts()['seller'] ?? []);
    $l = [];
    $l[] = 'Merhaba ' . $r['contact_name'] . ',';
    $l[] = '';
    $l[] = $r['company'] . ' için hazırladığımız Eshki kurumsal hediye teklifimiz hazır.';
    $l[] = '';
    $l[] = 'Teklif no: ' . $q['quote_no'];
    $l[] = 'Toplam (KDV dahil): ' . tl((int) $q['total_kurus']);
    $l[] = 'Geçerlilik: ' . format_day_tr((string) $q['valid_until']) . ' tarihine kadar';
    $l[] = '';
    $l[] = 'Teklifin ayrıntılarını görmek, PDF olarak kaydetmek ve onaylamak için:';
    $l[] = quote_url((string) $q['token']);
    $l[] = '';
    $l[] = 'Onay sayfasında kartla ya da havale/EFT ile ödeme seçebilirsiniz. Sorularınız için bu e-postayı yanıtlayabilir ya da ' . ($seller['telefon'] ?? '') . ' numarasını arayabilirsiniz.';
    $l[] = '';
    $l[] = 'Eshki · eshki.com.tr';
    return send_plain_mail((string) $r['email'], 'Eshki kurumsal teklifiniz: ' . $q['quote_no'], implode("\r\n", $l));
}

/** Teklif onaylanınca ya da ödenince mağazaya bildirim. */
function send_quote_notice(int $quoteId, string $event): void
{
    $stmt = db()->prepare('SELECT * FROM quotes WHERE id = ?');
    $stmt->execute([$quoteId]);
    $q = $stmt->fetch();
    $to = notify_emails();
    if (!$q || count($to) === 0) {
        return;
    }
    $r = request_by_code((string) $q['request_code']);
    $company = $r ? (string) $r['company'] : '';
    $billing = json_list((string) ($q['billing_json'] ?? ''));
    $titles = [
        'havale' => 'Teklif onaylandı, havale bekleniyor',
        'kart' => 'Teklif kartla ödendi',
    ];
    $l = [];
    $l[] = ($titles[$event] ?? 'Teklif güncellendi') . ((int) $q['test_payment'] === 1 ? ' (TEST ÖDEMESİ)' : '') . '.';
    $l[] = '';
    $l[] = 'Teklif: ' . $q['quote_no'] . ' · Talep: ' . $q['request_code'];
    $l[] = 'Firma: ' . $company;
    $l[] = 'Onaylayan: ' . $q['approver_name'];
    $l[] = 'Toplam: ' . tl((int) $q['total_kurus']);
    if ($billing) {
        $l[] = 'Fatura: ' . trim(($billing['unvan'] ?? '') . ' · ' . ($billing['vergiDairesi'] ?? '') . ' / ' . ($billing['vergiNo'] ?? ''));
        $l[] = 'Adres: ' . ($billing['adres'] ?? '');
    }
    if ($event === 'havale') {
        $l[] = '';
        $l[] = 'Havale açıklaması olarak "' . $q['quote_no'] . '" yazmaları istendi. Para gelince panelde "Havale geldi"ye basın.';
    }
    $l[] = '';
    $l[] = 'Panel: https://eshki.com.tr/panel/';
    $subject = ($event === 'kart' ? 'Ödendi: ' : 'Onaylandı: ') . $q['quote_no'] . ' · ' . $company . ' · ' . tl((int) $q['total_kurus']);
    send_plain_mail(implode(', ', $to), $subject, implode("\r\n", $l), $r ? (string) $r['email'] : '');
}

/** Ödeme tamamlanınca firmaya teşekkür e-postası. */
function send_quote_paid_mail(int $quoteId): void
{
    $stmt = db()->prepare('SELECT * FROM quotes WHERE id = ?');
    $stmt->execute([$quoteId]);
    $q = $stmt->fetch();
    $r = $q ? request_by_code((string) $q['request_code']) : null;
    if (!$q || !$r || !filter_var((string) $r['email'], FILTER_VALIDATE_EMAIL)) {
        return;
    }
    $l = [];
    $l[] = 'Merhaba ' . $r['contact_name'] . ',';
    $l[] = '';
    $l[] = $q['quote_no'] . ' numaralı teklifin ödemesi alındı (' . tl((int) $q['total_kurus']) . '). Teşekkür ederiz.';
    $l[] = 'Üretim ve teslim planını sizinle paylaşmak için kısa süre içinde iletişime geçeceğiz.';
    $l[] = '';
    $l[] = 'Teklif ve onay sayfası: ' . quote_url((string) $q['token']);
    $l[] = '';
    $l[] = 'Eshki · eshki.com.tr';
    send_plain_mail((string) $r['email'], 'Ödemeniz alındı: ' . $q['quote_no'], implode("\r\n", $l));
}

/**
 * Günlük takip hatırlatması. Ayrı bir zamanlayıcı gerekmez: site her açıldığında
 * çağrılır, İstanbul saatiyle 08:30'dan sonra günde bir kez gönderir.
 */
function maybe_daily_digest(): void
{
    $now = time() + 3 * 3600;
    if ((int) gmdate('Hi', $now) < 830) {
        return;
    }
    $today = gmdate('Y-m-d', $now);
    $pdo = db();
    // Aynı anda iki istek gelirse yalnızca biri göndersin.
    $stmt = $pdo->prepare("UPDATE settings SET value = ?, updated_at = datetime('now') WHERE key = 'digest_day' AND value <> ?");
    $stmt->execute([$today, $today]);
    if ($stmt->rowCount() === 0) {
        $ins = $pdo->prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('digest_day', ?)");
        $ins->execute([$today]);
        if ($ins->rowCount() === 0) {
            return;
        }
    }
    $due = $pdo->prepare("SELECT code, company, contact_name, phone, follow_up, status FROM corporate_requests
        WHERE follow_up IS NOT NULL AND follow_up <> '' AND follow_up <= ? AND status NOT IN ('anlasildi', 'kapandi') ORDER BY follow_up");
    $due->execute([$today]);
    $followUps = $due->fetchAll();
    $havale = $pdo->query("SELECT quote_no, total_kurus, approved_at FROM quotes WHERE status = 'onaylandi' AND payment_method = 'havale'")->fetchAll();
    $prepare = (int) $pdo->query("SELECT COUNT(*) FROM orders WHERE status IN ('yeni', 'arandi')")->fetchColumn();
    if (count($followUps) === 0 && count($havale) === 0) {
        return;
    }
    $to = notify_emails();
    if (count($to) === 0) {
        return;
    }
    $l = ['Günaydın. Eshki panelinde bugün bakılacaklar:', ''];
    if ($followUps) {
        $l[] = 'Takip zamanı gelen kurumsal talepler:';
        foreach ($followUps as $f) {
            $l[] = '- ' . $f['company'] . ' (' . $f['contact_name'] . ', ' . $f['phone'] . ') · ' . $f['code'] . ' · takip: ' . format_day_tr((string) $f['follow_up']);
        }
        $l[] = '';
    }
    if ($havale) {
        $l[] = 'Havalesi beklenen onaylı teklifler:';
        foreach ($havale as $h) {
            $l[] = '- ' . $h['quote_no'] . ' · ' . tl((int) $h['total_kurus']);
        }
        $l[] = '';
    }
    if ($prepare > 0) {
        $l[] = 'Hazırlanacak site siparişi: ' . $prepare;
        $l[] = '';
    }
    $l[] = 'Panel: https://eshki.com.tr/panel/';
    send_plain_mail(implode(', ', $to), 'Eshki · bugün bakılacaklar (' . format_day_tr($today) . ')', implode("\r\n", $l));
}

/** Sitenin üstündeki duyuru bandı (panelden). */
function banner_info(): ?array
{
    $text = trim((string) setting_get('banner_text', ''));
    $until = (string) setting_get('banner_until', '');
    if ($text === '' || ($until !== '' && $until < istanbul_today())) {
        return null;
    }
    return ['text' => $text, 'until' => $until];
}


// ── Depo ekibi ─────────────────────────────────────────────────────────

/** Sipariş ve teklif geçmişine kayıt (kim, ne zaman, ne yaptı). */
function log_event(string $ref, string $actor, string $action, string $detail = ''): void
{
    db()->prepare('INSERT INTO order_events (ref, actor, action, detail) VALUES (?, ?, ?, ?)')
        ->execute([$ref, mb_substr($actor, 0, 60, 'UTF-8'), $action, mb_substr($detail, 0, 300, 'UTF-8')]);
}

/** @return array<string,array<int,array{at:string,actor:string,action:string,detail:string}>> */
function events_by_ref(array $refs): array
{
    if (count($refs) === 0) {
        return [];
    }
    $out = [];
    $in = implode(',', array_fill(0, count($refs), '?'));
    $stmt = db()->prepare("SELECT ref, at, actor, action, detail FROM order_events WHERE ref IN ($in) ORDER BY id");
    $stmt->execute(array_values($refs));
    foreach ($stmt->fetchAll() as $e) {
        $out[$e['ref']][] = ['at' => $e['at'], 'actor' => $e['actor'], 'action' => $e['action'], 'detail' => (string) ($e['detail'] ?? '')];
    }
    return $out;
}

/** Depo oturumu: geçerliyse kullanıcıyı döndürür. */
function staff_from_token(string $token): ?array
{
    if (!preg_match('/^[a-f0-9]{64}$/', $token)) {
        return null;
    }
    $stmt = db()->prepare("SELECT u.id, u.name FROM staff_sessions s JOIN staff_users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at > datetime('now') AND u.active = 1");
    $stmt->execute([hash('sha256', $token)]);
    $u = $stmt->fetch();
    return $u ?: null;
}

/** Kurumsal teklif kargoya verilince firmaya e-posta. */
function send_quote_shipping_mail(int $quoteId): bool
{
    $stmt = db()->prepare('SELECT * FROM quotes WHERE id = ?');
    $stmt->execute([$quoteId]);
    $q = $stmt->fetch();
    $r = $q ? request_by_code((string) $q['request_code']) : null;
    $billing = $q ? json_list((string) ($q['billing_json'] ?? '')) : [];
    $to = (string) ($billing['email'] ?? ($r['email'] ?? ''));
    if (!$q || !filter_var($to, FILTER_VALIDATE_EMAIL)) {
        return false;
    }
    $l = [];
    $l[] = 'Merhaba ' . ($r['contact_name'] ?? '') . ',';
    $l[] = '';
    $l[] = $q['quote_no'] . ' numaralı Eshki kurumsal siparişiniz kargoya verildi.';
    $l[] = '';
    $l[] = 'Kargo firması: ' . (CARGO_COMPANIES[$q['cargo_company']]['name'] ?? $q['cargo_company']);
    $l[] = 'Takip numarası: ' . $q['tracking_no'];
    $url = tracking_url((string) $q['cargo_company'], (string) $q['tracking_no']);
    if ($url !== '') {
        $l[] = 'Kargonuzu buradan izleyebilirsiniz: ' . $url;
    }
    $l[] = '';
    $l[] = 'Eshki · eshki.com.tr';
    return send_plain_mail($to, 'Eshki kurumsal siparişiniz kargoda: ' . $q['quote_no'], implode("\r\n", $l));
}
