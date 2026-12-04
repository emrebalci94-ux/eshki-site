<?php
// Herkese açık ürün listesi: güncel fiyat (KDV dahil) ve stok durumu. Site bunu açılışta okur.
declare(strict_types=1);
require __DIR__ . '/_lib.php';

try {
    $out = [];
    foreach (catalog() as $v) {
        $out[] = ['sku' => $v['sku'], 'price' => $v['price'], 'active' => $v['active'], 'kdv' => $v['kdv']];
    }
    try {
        maybe_daily_digest();
    } catch (Throwable $e) {
        error_log('eshki gunluk ozet: ' . $e->getMessage());
    }
    json_out(['ok' => true, 'products' => $out]);
} catch (Throwable $e) {
    error_log('eshki urunler: ' . $e->getMessage());
    json_out(['ok' => false, 'products' => []], 503);
}
