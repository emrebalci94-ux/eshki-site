<?php
// PayTR Bildirim URL'si: ödeme sonucu buraya POST edilir. Yanıt yalnızca düz metin "OK" olmalıdır.
// PayTR mağaza paneline yazılacak adres: https://eshki.com.tr/api/paytr-bildirim.php
declare(strict_types=1);

ini_set('display_errors', '0');
header('Content-Type: text/plain; charset=utf-8');
require __DIR__ . '/_lib.php';
header('Content-Type: text/plain; charset=utf-8');

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    http_response_code(405);
    exit;
}

$oid = (string) ($_POST['merchant_oid'] ?? '');
$status = (string) ($_POST['status'] ?? '');
$totalAmount = (string) ($_POST['total_amount'] ?? '');
$hash = (string) ($_POST['hash'] ?? '');

$cfg = paytr_config();
if (!$cfg['ready'] || $oid === '' || $hash === '') {
    http_response_code(400);
    echo 'PAYTR notification failed: bad request';
    exit;
}

$expected = base64_encode(hash_hmac('sha256', $oid . $cfg['merchant_salt'] . $status . $totalAmount, $cfg['merchant_key'], true));
if (!hash_equals($expected, $hash)) {
    error_log('eshki paytr bildirim: hash uyusmadi (' . $oid . ')');
    http_response_code(400);
    echo 'PAYTR notification failed: bad hash';
    exit;
}

/** Teklif ödemesinin sonucunu işler (aynı bildirim birden fazla gelebilir). */
function handle_quote_notification(PDO $pdo, array $payment, string $status, string $totalAmount): void
{
    if ($payment['status'] !== 'bekliyor') {
        return;
    }
    $isTest = (string) ($_POST['test_mode'] ?? '0') === '1' ? 1 : 0;
    $quoteId = (int) $payment['quote_id'];
    if ($status === 'success') {
        $amount = (int) ($_POST['payment_amount'] ?? 0);
        if ($amount !== (int) $payment['total_kurus']) {
            $pdo->prepare("UPDATE quote_payments SET status = 'tutar_hatasi' WHERE merchant_oid = ?")->execute([$payment['merchant_oid']]);
            $pdo->prepare("UPDATE quotes SET payment_status = 'basarisiz', failed_reason = ? WHERE id = ?")
                ->execute(['Tutar uyuşmuyor: ' . $amount . ' / ' . $payment['total_kurus'], $quoteId]);
            return;
        }
        $pdo->prepare("UPDATE quote_payments SET status = 'odendi' WHERE merchant_oid = ?")->execute([$payment['merchant_oid']]);
        $pdo->prepare("UPDATE quotes SET status = 'odendi', payment_status = 'odendi', paid_kurus = ?, paid_at = datetime('now'), test_payment = ?, failed_reason = NULL, updated_at = datetime('now') WHERE id = ?")
            ->execute([(int) $totalAmount, $isTest, $quoteId]);
        try {
            send_quote_notice($quoteId, 'kart');
            send_quote_paid_mail($quoteId);
        } catch (Throwable $e) {
            error_log('eshki teklif odeme e-postasi: ' . $e->getMessage());
        }
        return;
    }
    $reason = trim((string) ($_POST['failed_reason_code'] ?? '') . ' ' . (string) ($_POST['failed_reason_msg'] ?? ''));
    $pdo->prepare("UPDATE quote_payments SET status = 'basarisiz' WHERE merchant_oid = ?")->execute([$payment['merchant_oid']]);
    $pdo->prepare("UPDATE quotes SET payment_status = 'basarisiz', failed_reason = ?, test_payment = ? WHERE id = ? AND payment_status <> 'odendi'")
        ->execute([mb_substr($reason, 0, 300, 'UTF-8'), $isTest, $quoteId]);
}

try {
    $pdo = db();
    $stmt = $pdo->prepare('SELECT code, payment_status, total_kurus FROM orders WHERE merchant_oid = ?');
    $stmt->execute([$oid]);
    $order = $stmt->fetch();

    if (!$order) {
        // Kurumsal teklif ödemesi mi?
        $qp = $pdo->prepare('SELECT * FROM quote_payments WHERE merchant_oid = ?');
        $qp->execute([$oid]);
        $payment = $qp->fetch();
        if ($payment) {
            handle_quote_notification($pdo, $payment, $status, $totalAmount);
            echo 'OK';
            exit;
        }
        // Tanımadığımız sipariş: PayTR tekrar denemesin diye yine OK dönülür, kayda geçer.
        error_log('eshki paytr bildirim: bilinmeyen siparis ' . $oid);
        echo 'OK';
        exit;
    }

    // Aynı bildirim birden fazla gelebilir: yalnızca ilkini işle.
    if ($order['payment_status'] !== 'bekliyor') {
        echo 'OK';
        exit;
    }

    $isTest = (string) ($_POST['test_mode'] ?? '0') === '1' ? 1 : 0;
    $paymentType = substr((string) ($_POST['payment_type'] ?? ''), 0, 20);

    if ($status === 'success') {
        $paymentAmount = (int) ($_POST['payment_amount'] ?? 0); // taksit farkı hariç sipariş tutarı (kuruş)
        $installment = (int) ($_POST['installment_count'] ?? 0);
        if ($paymentAmount !== (int) $order['total_kurus']) {
            // Tutar tutmuyorsa siparişi onaylama, panelde işaretle.
            $pdo->prepare("UPDATE orders SET payment_status = 'tutar_hatasi', status = 'odeme_basarisiz', paid_kurus = ?, failed_reason = ?, payment_type = ?, test_payment = ? WHERE merchant_oid = ?")
                ->execute([(int) $totalAmount, 'Tutar uyuşmuyor: ' . $paymentAmount . ' / ' . $order['total_kurus'], $paymentType, $isTest, $oid]);
        } else {
            $pdo->prepare("UPDATE orders SET payment_status = 'odendi', status = 'yeni', paid_kurus = ?, installment = ?, payment_type = ?, test_payment = ?, paid_at = datetime('now') WHERE merchant_oid = ?")
                ->execute([(int) $totalAmount, $installment > 0 ? $installment : null, $paymentType, $isTest, $oid]);
            try {
                send_order_mail($oid);
            } catch (Throwable $e) {
                error_log('eshki siparis e-postasi: ' . $e->getMessage());
            }
            try {
                send_new_order_notice($oid);
            } catch (Throwable $e) {
                error_log('eshki yeni siparis bildirimi: ' . $e->getMessage());
            }
        }
    } else {
        $reason = trim((string) ($_POST['failed_reason_code'] ?? '') . ' ' . (string) ($_POST['failed_reason_msg'] ?? ''));
        $pdo->prepare("UPDATE orders SET payment_status = 'basarisiz', status = 'odeme_basarisiz', failed_reason = ?, payment_type = ?, test_payment = ? WHERE merchant_oid = ?")
            ->execute([mb_substr($reason, 0, 300, 'UTF-8'), $paymentType, $isTest, $oid]);
    }
} catch (Throwable $e) {
    // Veritabanına yazılamadıysa OK dönme: PayTR bir dakika sonra tekrar dener.
    error_log('eshki paytr bildirim hata: ' . $e->getMessage());
    http_response_code(500);
    echo 'ERROR';
    exit;
}

echo 'OK';
