<?php
// Kurumsal sipariş talebi. POST multipart/form-data (dosya eki olabilir).
declare(strict_types=1);
require __DIR__ . '/_lib.php';

require_post();

const ADET = ["50'den az", '50–100', '100–250', '250–500', "500'den fazla"];
const URUNLER = ['Nar Şişe 145 g', 'Nar Şişe 380 g', 'Nar Şişe 760 g', 'Klasik Şişe 330 g', 'Klasik Şişe 685 g', 'Klasik Şişe 1300 g', 'Henüz karar vermedim'];
const VESILE = ['Yılbaşı', 'Bayram', 'Müşteri hediyesi', 'Çalışan hediyesi', 'Etkinlik / organizasyon', 'Diğer'];
const DILLER = ['tr', 'en', 'ar', 'it', 'fr'];
const KISISEL = ['Logolu kutu', 'Markaya özel kutu tasarımı', 'Kurumsal not kartı', 'Özel etiket'];
const UZANTILAR = ['png', 'jpg', 'jpeg', 'webp', 'pdf', 'svg', 'ai', 'eps'];
const TURLER = [
    'png' => 'image/png', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'webp' => 'image/webp',
    'pdf' => 'application/pdf', 'svg' => 'image/svg+xml', 'ai' => 'application/postscript', 'eps' => 'application/postscript',
];
const MAX_DOSYA = 5;
const MAX_DOSYA_BYTES = 10 * 1024 * 1024;

if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'multipart/form-data') === false) {
    // post_max_size aşılırsa PHP gövdeyi boş bırakır.
    if ((int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 0 && empty($_POST)) {
        fail('TOO_LARGE', 413);
    }
    fail('BAD_REQUEST');
}
if (empty($_POST) && (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 0) {
    fail('TOO_LARGE', 413);
}

// Bal tuzağı
if (($_POST['website'] ?? '') !== '') {
    json_out(['ok' => true, 'code' => make_code('KRM')]);
}

function post_str(string $name): string
{
    $v = $_POST[$name] ?? '';
    return is_string($v) ? trim($v) : '';
}

/** @return string[] */
function post_list(string $name, array $allowed): array
{
    $v = $_POST[$name] ?? [];
    if (is_string($v)) {
        $v = [$v];
    }
    if (!is_array($v) || count($v) > count($allowed)) {
        fail('INVALID');
    }
    $out = [];
    foreach ($v as $item) {
        if (!is_string($item) || !in_array($item, $allowed, true)) {
            fail('INVALID');
        }
        $out[] = $item;
    }
    return $out;
}

function check_len(string $v, int $min, int $max): string
{
    $len = mb_strlen($v, 'UTF-8');
    if ($len < $min || $len > $max) {
        fail('INVALID');
    }
    return $v;
}

function safe_file_name(string $name): string
{
    $map = ['ç' => 'c', 'ğ' => 'g', 'ı' => 'i', 'ö' => 'o', 'ş' => 's', 'ü' => 'u', 'Ç' => 'C', 'Ğ' => 'G', 'İ' => 'I', 'Ö' => 'O', 'Ş' => 'S', 'Ü' => 'U'];
    $ascii = strtr($name, $map);
    $clean = trim((string) preg_replace('/-+/', '-', (string) preg_replace('/[^A-Za-z0-9.\-]+/', '-', $ascii)), '-');
    if ($clean === '') {
        $clean = 'dosya';
    }
    return substr($clean, -80);
}

$company = check_len(post_str('company'), 2, 160);
$contactName = check_len(post_str('contactName'), 3, 120);
$role = check_len(post_str('role'), 0, 120);
$phone = check_len(post_str('phone'), 10, 30);
$email = check_len(post_str('email'), 3, 160);
$city = check_len(post_str('city'), 0, 60);
$quantity = post_str('quantity');
$deadline = check_len(post_str('deadline'), 0, 20);
$message = check_len(post_str('message'), 0, 2000);
if (!filter_var($email, FILTER_VALIDATE_EMAIL) || !in_array($quantity, ADET, true)) {
    fail('INVALID');
}
if (!valid_phone($phone)) {
    fail('INVALID_PHONE');
}
$products = post_list('products', URUNLER);
$customizations = post_list('customizations', KISISEL);
$occasions = post_list('occasions', VESILE);
$lang = in_array(post_str('lang'), DILLER, true) ? post_str('lang') : 'tr';

// Dosyalar: files[] olarak gelir.
$uploads = [];
if (isset($_FILES['files'])) {
    $f = $_FILES['files'];
    $names = is_array($f['name']) ? $f['name'] : [$f['name']];
    $tmps = is_array($f['tmp_name']) ? $f['tmp_name'] : [$f['tmp_name']];
    $sizes = is_array($f['size']) ? $f['size'] : [$f['size']];
    $errs = is_array($f['error']) ? $f['error'] : [$f['error']];
    foreach ($names as $i => $n) {
        if ($errs[$i] === UPLOAD_ERR_NO_FILE || (int) $sizes[$i] === 0) {
            continue;
        }
        if ($errs[$i] === UPLOAD_ERR_INI_SIZE || $errs[$i] === UPLOAD_ERR_FORM_SIZE) {
            fail('FILE_TOO_LARGE', 413);
        }
        if ($errs[$i] !== UPLOAD_ERR_OK || !is_uploaded_file($tmps[$i])) {
            fail('BAD_REQUEST');
        }
        $uploads[] = ['name' => (string) $n, 'tmp' => $tmps[$i], 'size' => (int) $sizes[$i]];
    }
}
if (count($uploads) > MAX_DOSYA) {
    fail('TOO_MANY_FILES');
}
foreach ($uploads as $u) {
    $ext = strtolower(pathinfo($u['name'], PATHINFO_EXTENSION));
    if ($u['size'] > MAX_DOSYA_BYTES) {
        fail('FILE_TOO_LARGE', 413);
    }
    if (!in_array($ext, UZANTILAR, true)) {
        fail('FILE_TYPE');
    }
}

$code = make_code('KRM');
$stored = [];
$movedPaths = [];
try {
    $pdo = db();
    $dir = data_dir() . '/kurumsal/' . $code;
    if ($uploads && !mkdir($dir, 0750, true)) {
        throw new RuntimeException('mkdir failed');
    }
    foreach ($uploads as $i => $u) {
        $ext = strtolower(pathinfo($u['name'], PATHINFO_EXTENSION));
        $key = 'kurumsal/' . $code . '/' . ($i + 1) . '-' . safe_file_name($u['name']);
        $path = data_dir() . '/' . $key;
        if (!move_uploaded_file($u['tmp'], $path)) {
            throw new RuntimeException('move failed');
        }
        $movedPaths[] = $path;
        $stored[] = ['key' => $key, 'name' => mb_substr($u['name'], 0, 160, 'UTF-8'), 'size' => $u['size'], 'type' => TURLER[$ext] ?? 'application/octet-stream'];
    }
    $stmt = $pdo->prepare('INSERT INTO corporate_requests (code, company, contact_name, role, phone, email, city, quantity, products, customizations, deadline, message, files_json, occasions, lang) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    $stmt->execute([
        $code, $company, $contactName, $role, $phone, $email, $city, $quantity,
        json_encode($products, JSON_UNESCAPED_UNICODE),
        json_encode($customizations, JSON_UNESCAPED_UNICODE),
        $deadline, $message,
        json_encode($stored, JSON_UNESCAPED_UNICODE),
        json_encode($occasions, JSON_UNESCAPED_UNICODE),
        $lang,
    ]);
} catch (Throwable $e) {
    error_log('eshki kurumsal failed: ' . $e->getMessage());
    foreach ($movedPaths as $p) {
        @unlink($p);
    }
    fail('UNAVAILABLE', 503);
}

try {
    send_corporate_mails($code);
} catch (Throwable $e) {
    error_log('eshki kurumsal e-posta: ' . $e->getMessage());
}

json_out(['ok' => true, 'code' => $code]);
