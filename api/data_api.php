<?php
/**
 * PharmaDrop Pro - Live XAMPP MySQL CRUD API (`pharmadrop_db`)
 * Syncs medicines, riders, orders, order_items, and reviews between
 * Live Server / Apache HTML UI and XAMPP MySQL.
 */

header('Content-Type: application/json; charset=UTF-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

require_once __DIR__ . '/db_connect.php';

function respondJson(array $payload, int $statusCode = 200): void
{
    http_response_code($statusCode);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

$rawBody = file_get_contents('php://input');
$jsonInput = json_decode($rawBody, true);
$input = is_array($jsonInput) ? $jsonInput : $_POST;
$action = $_GET['action'] ?? ($input['action'] ?? 'bootstrap');

try {
    $pdo = getPharmaPdo();
} catch (PDOException $e) {
    respondJson([
        'success' => false,
        'code' => 'DB_CONNECTION_ERROR',
        'message' => 'XAMPP MySQL connection failed: ' . $e->getMessage(),
    ], 500);
}

/**
 * Helper: Fetch all 4 storefront/dashboard collections formatted for PharmaDB JS
 */
function fetchAllData(PDO $pdo): array
{
    // 1. Medicines
    $medRows = $pdo->query('SELECT * FROM `medicines` ORDER BY `medicine_id` DESC')->fetchAll();
    $medicines = array_map(static function (array $r): array {
        return [
            'dbId' => (int) $r['medicine_id'],
            'id' => $r['med_code'],
            'code' => $r['med_code'],
            'name' => $r['name'],
            'genericName' => $r['generic_name'],
            'category' => $r['category'],
            'unit' => $r['unit'],
            'unitPrice' => (float) $r['unit_price'],
            'stockQuantity' => (int) $r['stock_quantity'],
            'reorderLevel' => (int) $r['reorder_level'],
            'expiryDate' => $r['expiry_date'],
            'shelfLocation' => $r['shelf_location'] ?? '',
            'description' => $r['description'] ?? '',
        ];
    }, $medRows);

    // 2. Riders
    $riderRows = $pdo->query('SELECT * FROM `riders` ORDER BY `rider_id` DESC')->fetchAll();
    $riderCodeById = [];
    $riders = array_map(static function (array $r) use (&$riderCodeById): array {
        $riderCodeById[(int) $r['rider_id']] = $r['rider_code'];
        return [
            'dbId' => (int) $r['rider_id'],
            'id' => $r['rider_code'],
            'code' => $r['rider_code'],
            'name' => $r['full_name'],
            'phone' => $r['phone'],
            'vehicle' => $r['vehicle_no'],
            'area' => $r['area'],
            'status' => $r['status'],
            'activeOrders' => (int) $r['active_orders'],
            'totalDelivered' => (int) $r['total_delivered'],
            'rating' => (float) $r['rating'],
        ];
    }, $riderRows);

    // 3. Order Items grouped by order_id
    $itemRows = $pdo->query('
        SELECT oi.*, m.med_code
        FROM `order_items` oi
        LEFT JOIN `medicines` m ON m.medicine_id = oi.medicine_id
        ORDER BY oi.item_id ASC
    ')->fetchAll();

    $itemsByOrderId = [];
    foreach ($itemRows as $ir) {
        $oid = (int) $ir['order_id'];
        if (!isset($itemsByOrderId[$oid])) {
            $itemsByOrderId[$oid] = [];
        }
        $itemsByOrderId[$oid][] = [
            'medicineId' => $ir['med_code'] ?: ('MED-' . $ir['medicine_id']),
            'name' => $ir['medicine_name'],
            'qty' => (int) $ir['qty'],
            'unitPrice' => (float) $ir['unit_price'],
        ];
    }

    // 4. Orders
    $orderRows = $pdo->query('SELECT * FROM `orders` ORDER BY `order_id` DESC')->fetchAll();
    $orders = array_map(static function (array $o) use ($itemsByOrderId, $riderCodeById): array {
        $oid = (int) $o['order_id'];
        $ridInt = $o['rider_id'] !== null ? (int) $o['rider_id'] : null;
        return [
            'dbId' => $oid,
            'id' => $o['order_code'],
            'code' => $o['order_code'],
            'customerId' => $o['customer_id'],
            'customerName' => $o['customer_name'],
            'customerPhone' => $o['customer_phone'],
            'customerAddress' => $o['customer_address'],
            'riderId' => ($ridInt !== null && isset($riderCodeById[$ridInt])) ? $riderCodeById[$ridInt] : null,
            'riderName' => $o['rider_name'] ?: 'Unassigned',
            'subTotal' => (float) $o['sub_total'],
            'deliveryFee' => (float) $o['delivery_fee'],
            'totalBill' => (float) $o['total_bill'],
            'orderStatus' => $o['order_status'],
            'paymentStatus' => $o['payment_status'],
            'notes' => $o['notes'] ?? '',
            'orderDate' => $o['order_date'],
            'deliveredAt' => $o['delivered_at'],
            'items' => $itemsByOrderId[$oid] ?? [],
        ];
    }, $orderRows);

    // 5. Reviews
    $revRows = $pdo->query('SELECT * FROM `reviews` ORDER BY `review_id` DESC')->fetchAll();
    $reviews = array_map(static function (array $rv): array {
        return [
            'dbId' => (int) $rv['review_id'],
            'id' => 'REV-' . $rv['review_id'],
            'orderCode' => $rv['order_code'],
            'customerName' => $rv['customer_name'],
            'riderName' => $rv['rider_name'],
            'pharmacyRating' => (int) $rv['pharmacy_rating'],
            'riderRating' => (int) $rv['rider_rating'],
            'comment' => $rv['comment'] ?? '',
            'date' => $rv['created_at'],
        ];
    }, $revRows);

    return [
        'medicines' => $medicines,
        'riders' => $riders,
        'orders' => $orders,
        'reviews' => $reviews,
    ];
}

try {
    switch ($action) {
        case 'bootstrap':
            respondJson([
                'success' => true,
                'data' => fetchAllData($pdo),
            ]);
            break;

        // ==========================================
        // MEDICINES CRUD
        // ==========================================
        case 'save_medicine':
            $code = trim((string) ($input['code'] ?? ($input['id'] ?? '')));
            if ($code === '') {
                $nextNum = 101 + (int) $pdo->query('SELECT COUNT(*) FROM `medicines`')->fetchColumn();
                $code = 'MED-' . $nextNum;
            }
            $name = trim((string) ($input['name'] ?? ''));
            $generic = trim((string) ($input['genericName'] ?? ''));
            $category = trim((string) ($input['category'] ?? 'Pain Relief'));
            $unit = trim((string) ($input['unit'] ?? 'Standard Pack'));
            $price = (float) ($input['unitPrice'] ?? 0);
            $stock = max(0, (int) ($input['stockQuantity'] ?? 0));
            $reorder = max(1, (int) ($input['reorderLevel'] ?? 15));
            $expiry = trim((string) ($input['expiryDate'] ?? ''));
            if ($expiry === '') {
                $expiry = date('Y-m-d', strtotime('+1 year'));
            }
            $shelf = trim((string) ($input['shelfLocation'] ?? ''));
            $desc = trim((string) ($input['description'] ?? ''));

            if ($name === '') {
                respondJson(['success' => false, 'message' => 'Medicine name is required.'], 400);
            }

            $stmt = $pdo->prepare('
                INSERT INTO `medicines` (
                    `med_code`, `name`, `generic_name`, `category`, `unit`,
                    `unit_price`, `stock_quantity`, `reorder_level`, `expiry_date`, `shelf_location`, `description`
                ) VALUES (
                    :code, :name, :generic, :category, :unit,
                    :price, :stock, :reorder, :expiry, :shelf, :desc
                )
                ON DUPLICATE KEY UPDATE
                    `name` = VALUES(`name`),
                    `generic_name` = VALUES(`generic_name`),
                    `category` = VALUES(`category`),
                    `unit` = VALUES(`unit`),
                    `unit_price` = VALUES(`unit_price`),
                    `stock_quantity` = VALUES(`stock_quantity`),
                    `reorder_level` = VALUES(`reorder_level`),
                    `expiry_date` = VALUES(`expiry_date`),
                    `shelf_location` = VALUES(`shelf_location`),
                    `description` = VALUES(`description`)
            ');
            $stmt->execute([
                ':code' => $code,
                ':name' => $name,
                ':generic' => $generic !== '' ? $generic : $name,
                ':category' => $category,
                ':unit' => $unit,
                ':price' => $price,
                ':stock' => $stock,
                ':reorder' => $reorder,
                ':expiry' => $expiry,
                ':shelf' => $shelf,
                ':desc' => $desc,
            ]);

            respondJson(['success' => true, 'code' => $code, 'data' => fetchAllData($pdo)]);
            break;

        case 'delete_medicine':
            $code = trim((string) ($input['id'] ?? ($input['code'] ?? '')));
            $stmt = $pdo->prepare('DELETE FROM `medicines` WHERE `med_code` = :code OR CAST(`medicine_id` AS CHAR) = :code2');
            $stmt->execute([':code' => $code, ':code2' => $code]);
            respondJson(['success' => true, 'data' => fetchAllData($pdo)]);
            break;

        case 'update_medicine_stock':
            $code = trim((string) ($input['id'] ?? ($input['code'] ?? '')));
            $change = (int) ($input['change'] ?? 0);
            $stmt = $pdo->prepare('
                UPDATE `medicines`
                SET `stock_quantity` = GREATEST(0, `stock_quantity` + :delta)
                WHERE `med_code` = :code OR CAST(`medicine_id` AS CHAR) = :code2
            ');
            $stmt->execute([':delta' => $change, ':code' => $code, ':code2' => $code]);
            respondJson(['success' => true, 'data' => fetchAllData($pdo)]);
            break;

        // ==========================================
        // RIDERS CRUD
        // ==========================================
        case 'save_rider':
            $code = trim((string) ($input['code'] ?? ($input['id'] ?? '')));
            if ($code === '') {
                $nextNum = 101 + (int) $pdo->query('SELECT COUNT(*) FROM `riders`')->fetchColumn();
                $code = 'R-' . $nextNum;
            }
            $name = trim((string) ($input['name'] ?? ''));
            $phone = trim((string) ($input['phone'] ?? ''));
            $vehicle = trim((string) ($input['vehicle'] ?? ''));
            $area = trim((string) ($input['area'] ?? 'Kandy Central'));
            $status = trim((string) ($input['status'] ?? 'Available'));
            if (!in_array($status, ['Available', 'Busy', 'Off-Duty'], true)) {
                $status = 'Available';
            }
            $activeOrders = max(0, (int) ($input['activeOrders'] ?? 0));
            $totalDelivered = max(0, (int) ($input['totalDelivered'] ?? 0));
            $rating = (float) ($input['rating'] ?? 5.00);

            if ($name === '') {
                respondJson(['success' => false, 'message' => 'Rider full name is required.'], 400);
            }

            $stmt = $pdo->prepare('
                INSERT INTO `riders` (
                    `rider_code`, `full_name`, `phone`, `vehicle_no`, `area`, `status`, `active_orders`, `total_delivered`, `rating`
                ) VALUES (
                    :code, :name, :phone, :vehicle, :area, :status, :active, :delivered, :rating
                )
                ON DUPLICATE KEY UPDATE
                    `full_name` = VALUES(`full_name`),
                    `phone` = VALUES(`phone`),
                    `vehicle_no` = VALUES(`vehicle_no`),
                    `area` = VALUES(`area`),
                    `status` = VALUES(`status`)
            ');
            $stmt->execute([
                ':code' => $code,
                ':name' => $name,
                ':phone' => $phone,
                ':vehicle' => $vehicle,
                ':area' => $area,
                ':status' => $status,
                ':active' => $activeOrders,
                ':delivered' => $totalDelivered,
                ':rating' => $rating,
            ]);

            respondJson(['success' => true, 'code' => $code, 'data' => fetchAllData($pdo)]);
            break;

        case 'delete_rider':
            $code = trim((string) ($input['id'] ?? ($input['code'] ?? '')));
            $stmt = $pdo->prepare('DELETE FROM `riders` WHERE `rider_code` = :code OR CAST(`rider_id` AS CHAR) = :code2');
            $stmt->execute([':code' => $code, ':code2' => $code]);
            respondJson(['success' => true, 'data' => fetchAllData($pdo)]);
            break;

        case 'update_rider_status':
            $code = trim((string) ($input['riderId'] ?? ($input['id'] ?? '')));
            $status = trim((string) ($input['status'] ?? 'Available'));
            if (!in_array($status, ['Available', 'Busy', 'Off-Duty'], true)) {
                $status = 'Available';
            }
            $activeDelta = (int) ($input['activeOrdersChange'] ?? 0);
            $stmt = $pdo->prepare('
                UPDATE `riders`
                SET `status` = :status,
                    `active_orders` = GREATEST(0, `active_orders` + :delta)
                WHERE `rider_code` = :code OR CAST(`rider_id` AS CHAR) = :code2
            ');
            $stmt->execute([
                ':status' => $status,
                ':delta' => $activeDelta,
                ':code' => $code,
                ':code2' => $code,
            ]);
            respondJson(['success' => true, 'data' => fetchAllData($pdo)]);
            break;

        // ==========================================
        // ORDERS & ORDER ITEMS
        // ==========================================
        case 'save_order':
            $pdo->beginTransaction();

            $orderCode = trim((string) ($input['code'] ?? ($input['id'] ?? '')));
            if ($orderCode === '') {
                $nextNum = 1001 + (int) $pdo->query('SELECT COUNT(*) FROM `orders`')->fetchColumn();
                $orderCode = 'ORD-' . $nextNum;
            }

            $customerId = trim((string) ($input['customerId'] ?? ('CUST-' . rand(1000, 9999))));
            $customerName = trim((string) ($input['customerName'] ?? 'Walk-in Customer'));
            $customerPhone = trim((string) ($input['customerPhone'] ?? ''));
            $customerAddress = trim((string) ($input['customerAddress'] ?? ''));
            $riderCodeInput = trim((string) ($input['riderId'] ?? ''));
            $riderName = trim((string) ($input['riderName'] ?? 'Unassigned'));
            $subTotal = (float) ($input['subTotal'] ?? 0);
            $deliveryFee = (float) ($input['deliveryFee'] ?? 250);
            $totalBill = (float) ($input['totalBill'] ?? ($subTotal + $deliveryFee));

            $rawStatus = trim((string) ($input['orderStatus'] ?? 'Pending Review'));
            if ($rawStatus === 'Pending') {
                $rawStatus = 'Pending Review';
            }
            if (!in_array($rawStatus, ['Pending Review', 'Out for Delivery', 'Delivered', 'Cancelled'], true)) {
                $rawStatus = 'Pending Review';
            }

            $paymentStatus = trim((string) ($input['paymentStatus'] ?? 'Unpaid (COD)'));
            $notes = trim((string) ($input['notes'] ?? ''));

            $riderDbId = null;
            if ($riderCodeInput !== '' && $riderCodeInput !== 'Unassigned') {
                $rStmt = $pdo->prepare('SELECT `rider_id`, `full_name` FROM `riders` WHERE `rider_code` = :c OR CAST(`rider_id` AS CHAR) = :c2 LIMIT 1');
                $rStmt->execute([':c' => $riderCodeInput, ':c2' => $riderCodeInput]);
                $rRow = $rStmt->fetch();
                if ($rRow) {
                    $riderDbId = (int) $rRow['rider_id'];
                    $riderName = $rRow['full_name'];
                }
            }

            $oStmt = $pdo->prepare('
                INSERT INTO `orders` (
                    `order_code`, `customer_id`, `customer_name`, `customer_phone`, `customer_address`,
                    `rider_id`, `rider_name`, `sub_total`, `delivery_fee`, `total_bill`,
                    `order_status`, `payment_status`, `notes`
                ) VALUES (
                    :code, :cid, :cname, :cphone, :caddr,
                    :rid, :rname, :sub, :fee, :total,
                    :status, :pay, :notes
                )
                ON DUPLICATE KEY UPDATE
                    `customer_name` = VALUES(`customer_name`),
                    `customer_phone` = VALUES(`customer_phone`),
                    `customer_address` = VALUES(`customer_address`),
                    `rider_id` = VALUES(`rider_id`),
                    `rider_name` = VALUES(`rider_name`),
                    `sub_total` = VALUES(`sub_total`),
                    `delivery_fee` = VALUES(`delivery_fee`),
                    `total_bill` = VALUES(`total_bill`),
                    `order_status` = VALUES(`order_status`),
                    `payment_status` = VALUES(`payment_status`),
                    `notes` = VALUES(`notes`)
            ');
            $oStmt->execute([
                ':code' => $orderCode,
                ':cid' => substr($customerId, 0, 20),
                ':cname' => $customerName,
                ':cphone' => $customerPhone,
                ':caddr' => $customerAddress,
                ':rid' => $riderDbId,
                ':rname' => $riderName ?: 'Unassigned',
                ':sub' => $subTotal,
                ':fee' => $deliveryFee,
                ':total' => $totalBill,
                ':status' => $rawStatus,
                ':pay' => $paymentStatus,
                ':notes' => $notes,
            ]);

            $idStmt = $pdo->prepare('SELECT `order_id` FROM `orders` WHERE `order_code` = :code LIMIT 1');
            $idStmt->execute([':code' => $orderCode]);
            $orderDbId = (int) $idStmt->fetchColumn();

            $items = is_array($input['items'] ?? null) ? $input['items'] : [];
            if ($orderDbId > 0 && count($items) > 0) {
                $pdo->prepare('DELETE FROM `order_items` WHERE `order_id` = :oid')->execute([':oid' => $orderDbId]);

                $findMedStmt = $pdo->prepare('SELECT `medicine_id`, `name` FROM `medicines` WHERE `med_code` = :mc OR CAST(`medicine_id` AS CHAR) = :mc2 OR `name` = :mname LIMIT 1');
                $insItemStmt = $pdo->prepare('
                    INSERT INTO `order_items` (`order_id`, `medicine_id`, `medicine_name`, `qty`, `unit_price`, `line_total`)
                    VALUES (:oid, :mid, :mname, :qty, :uprice, :ltotal)
                ');

                foreach ($items as $it) {
                    $mCode = trim((string) ($it['medicineId'] ?? ($it['id'] ?? '')));
                    $mName = trim((string) ($it['name'] ?? 'Medicine'));
                    $qty = max(1, (int) ($it['qty'] ?? 1));
                    $uPrice = (float) ($it['unitPrice'] ?? 0);

                    $findMedStmt->execute([':mc' => $mCode, ':mc2' => $mCode, ':mname' => $mName]);
                    $mRow = $findMedStmt->fetch();
                    if ($mRow) {
                        $insItemStmt->execute([
                            ':oid' => $orderDbId,
                            ':mid' => (int) $mRow['medicine_id'],
                            ':mname' => $mName !== '' ? $mName : $mRow['name'],
                            ':qty' => $qty,
                            ':uprice' => $uPrice,
                            ':ltotal' => $qty * $uPrice,
                        ]);
                    }
                }
            }

            $pdo->commit();
            respondJson(['success' => true, 'code' => $orderCode, 'data' => fetchAllData($pdo)]);
            break;

        case 'update_order_status':
            $pdo->beginTransaction();

            $orderCode = trim((string) ($input['orderId'] ?? ($input['id'] ?? '')));
            $newStatus = trim((string) ($input['newStatus'] ?? 'Pending Review'));
            if ($newStatus === 'Pending') {
                $newStatus = 'Pending Review';
            }
            $riderCodeInput = trim((string) ($input['riderId'] ?? ''));
            $paymentStatus = isset($input['paymentStatus']) && $input['paymentStatus'] !== ''
                ? trim((string) $input['paymentStatus'])
                : null;

            $curStmt = $pdo->prepare('SELECT * FROM `orders` WHERE `order_code` = :code OR CAST(`order_id` AS CHAR) = :code2 LIMIT 1');
            $curStmt->execute([':code' => $orderCode, ':code2' => $orderCode]);
            $curOrder = $curStmt->fetch();

            if (!$curOrder) {
                $pdo->rollBack();
                respondJson(['success' => false, 'message' => 'Order not found.'], 404);
            }

            $prevStatus = $curOrder['order_status'];
            $prevRiderId = $curOrder['rider_id'] !== null ? (int) $curOrder['rider_id'] : null;

            $newRiderDbId = $prevRiderId;
            $newRiderName = $curOrder['rider_name'] ?: 'Unassigned';

            if ($riderCodeInput !== '') {
                $rStmt = $pdo->prepare('SELECT `rider_id`, `full_name` FROM `riders` WHERE `rider_code` = :c OR CAST(`rider_id` AS CHAR) = :c2 LIMIT 1');
                $rStmt->execute([':c' => $riderCodeInput, ':c2' => $riderCodeInput]);
                $rRow = $rStmt->fetch();
                if ($rRow) {
                    $newRiderDbId = (int) $rRow['rider_id'];
                    $newRiderName = $rRow['full_name'];
                    $pdo->prepare("UPDATE `riders` SET `status` = 'Busy', `active_orders` = `active_orders` + 1 WHERE `rider_id` = :rid")
                        ->execute([':rid' => $newRiderDbId]);
                }
            }

            $finalPayStatus = $paymentStatus ?: $curOrder['payment_status'];
            $deliveredAtSql = $curOrder['delivered_at'];

            if (($newStatus === 'Delivered' || $newStatus === 'Cancelled') && $prevStatus === 'Out for Delivery' && $prevRiderId !== null) {
                if ($newStatus === 'Delivered') {
                    $finalPayStatus = 'Paid (Cash)';
                    $deliveredAtSql = date('Y-m-d H:i:s');
                    $pdo->prepare("
                        UPDATE `riders`
                        SET `status` = 'Available',
                            `active_orders` = GREATEST(0, `active_orders` - 1),
                            `total_delivered` = `total_delivered` + 1
                        WHERE `rider_id` = :rid
                    ")->execute([':rid' => $prevRiderId]);
                } else {
                    $pdo->prepare("
                        UPDATE `riders`
                        SET `status` = 'Available',
                            `active_orders` = GREATEST(0, `active_orders` - 1)
                        WHERE `rider_id` = :rid
                    ")->execute([':rid' => $prevRiderId]);
                }
            }

            $uStmt = $pdo->prepare('
                UPDATE `orders`
                SET `order_status` = :status,
                    `payment_status` = :pay,
                    `rider_id` = :rid,
                    `rider_name` = :rname,
                    `delivered_at` = :deliv
                WHERE `order_id` = :oid
            ');
            $uStmt->execute([
                ':status' => $newStatus,
                ':pay' => $finalPayStatus,
                ':rid' => $newRiderDbId,
                ':rname' => $newRiderName,
                ':deliv' => $deliveredAtSql,
                ':oid' => (int) $curOrder['order_id'],
            ]);

            $pdo->commit();
            respondJson(['success' => true, 'data' => fetchAllData($pdo)]);
            break;

        // ==========================================
        // REVIEWS
        // ==========================================
        case 'add_review':
            $orderCode = trim((string) ($input['orderCode'] ?? 'COD-ORDER'));
            $customerName = trim((string) ($input['customerName'] ?? 'Verified Customer'));
            $riderName = trim((string) ($input['riderName'] ?? 'PharmaDrop Rider'));
            $pRating = min(5, max(1, (int) ($input['pharmacyRating'] ?? 5)));
            $rRating = min(5, max(1, (int) ($input['riderRating'] ?? 5)));
            $comment = trim((string) ($input['comment'] ?? ''));

            $stmt = $pdo->prepare('
                INSERT INTO `reviews` (`order_code`, `customer_name`, `rider_name`, `pharmacy_rating`, `rider_rating`, `comment`)
                VALUES (:ocode, :cname, :rname, :pr, :rr, :comment)
            ');
            $stmt->execute([
                ':ocode' => substr($orderCode, 0, 20),
                ':cname' => $customerName,
                ':rname' => $riderName,
                ':pr' => $pRating,
                ':rr' => $rRating,
                ':comment' => $comment,
            ]);

            respondJson(['success' => true, 'data' => fetchAllData($pdo)]);
            break;

        case 'clear_all':
            $keepPharmacist = (bool) ($input['keepCurrentPharmacist'] ?? true);
            $pdo->exec('SET FOREIGN_KEY_CHECKS = 0');
            $pdo->exec('TRUNCATE TABLE `reviews`');
            $pdo->exec('TRUNCATE TABLE `order_items`');
            $pdo->exec('TRUNCATE TABLE `orders`');
            $pdo->exec('TRUNCATE TABLE `medicines`');
            $pdo->exec('TRUNCATE TABLE `riders`');
            if (!$keepPharmacist) {
                $pdo->exec('TRUNCATE TABLE `pharmacists`');
            }
            $pdo->exec('SET FOREIGN_KEY_CHECKS = 1');
            respondJson(['success' => true, 'data' => fetchAllData($pdo)]);
            break;

        default:
            respondJson(['success' => false, 'message' => 'Unknown action: ' . $action], 400);
    }
} catch (Throwable $err) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    respondJson([
        'success' => false,
        'code' => 'DB_QUERY_ERROR',
        'message' => $err->getMessage(),
    ], 500);
}
