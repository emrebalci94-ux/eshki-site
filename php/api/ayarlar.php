<?php
// Herkese açık site ayarları (sepet için): kargo ücreti ve ödemenin açık olup olmadığı.
declare(strict_types=1);
require __DIR__ . '/_lib.php';

try {
    $cfg = paytr_config();
    json_out([
        'shipping' => shipping_kurus() / 100,
        'paymentReady' => $cfg['ready'],
        'banner' => banner_info(),
    ]);
} catch (Throwable $e) {
    json_out(['shipping' => 0, 'paymentReady' => false, 'banner' => null]);
}
