<?php
/**
 * PharmaDrop Pro - XAMPP PHP Authentication & Recovery API
 * Connects directly to XAMPP MySQL (`pharmadrop_db.pharmacists`).
 */

header('Content-Type: application/json; charset=UTF-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if (session_status() === PHP_SESSION_NONE) {
    session_start();
}

require_once __DIR__ . '/db_connect.php';

function respond(array $payload, int $statusCode = 200): void
{
    http_response_code($statusCode);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

function normalizeAnswer(string $answer): string
{
    return strtolower(trim($answer));
}

function normalizeEmail(string $email): string
{
    return strtolower(trim($email));
}

function verifySecret(string $plainInput, string $storedHash, bool $normalizeInput = false): bool
{
    $candidate = $normalizeInput ? normalizeAnswer($plainInput) : $plainInput;

    if (password_verify($candidate, $storedHash)) {
        return true;
    }
    if (hash('sha256', $candidate) === $storedHash) {
        return true;
    }
    if ($candidate === $storedHash) {
        return true;
    }
    return false;
}

$rawBody = file_get_contents('php://input');
$jsonInput = json_decode($rawBody, true);
$input = is_array($jsonInput) ? $jsonInput : $_POST;
$action = $_GET['action'] ?? ($input['action'] ?? '');

if ($action === 'logout') {
    $_SESSION = [];
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_destroy();
    }
    respond(['success' => true, 'message' => 'Signed out successfully.']);
}

try {
    $pdo = getPharmaPdo();
} catch (PDOException $e) {
    respond([
        'success' => false,
        'code' => 'DB_CONNECTION_ERROR',
        'message' => 'XAMPP MySQL connection failed: ' . $e->getMessage(),
    ], 500);
}

switch ($action) {
    case 'status':
        $stmt = $pdo->query('SELECT `pharmacist_id`, `email`, `role`, `security_q1`, `security_q2` FROM `pharmacists` ORDER BY `pharmacist_id` ASC LIMIT 1');
        $row = $stmt->fetch();
        if ($row) {
            $row['pharmacist_id'] = (int) $row['pharmacist_id'];
            $row['role'] = 'Pharmacist';
        }

        respond([
            'success' => true,
            'hasPharmacist' => (bool) $row,
            'pharmacist' => $row ?: null,
        ]);
        break;

    case 'check_email':
        $email = normalizeEmail((string) ($_GET['email'] ?? ($input['email'] ?? '')));
        if ($email === '') {
            respond(['success' => false, 'exists' => false, 'message' => 'Email is required.'], 400);
        }

        $stmt = $pdo->prepare('SELECT `pharmacist_id`, `email`, `role` FROM `pharmacists` WHERE `email` = :email LIMIT 1');
        $stmt->execute([':email' => $email]);
        $row = $stmt->fetch();

        respond([
            'success' => true,
            'exists' => (bool) $row,
            'pharmacist' => $row ?: null,
        ]);
        break;

    case 'register':
        $existingCount = (int) $pdo->query('SELECT COUNT(*) FROM `pharmacists`')->fetchColumn();
        if ($existingCount >= 1) {
            respond([
                'success' => false,
                'code' => 'ALREADY_REGISTERED',
                'message' => 'Pharmacist account is already registered. Please sign in or recover your password.',
            ], 403);
        }

        $email = normalizeEmail((string) ($input['email'] ?? ''));
        $password = (string) ($input['password'] ?? '');
        $q1 = trim((string) ($input['q1'] ?? ($input['security_q1'] ?? '')));
        $a1 = normalizeAnswer((string) ($input['a1'] ?? ($input['security_a1'] ?? '')));
        $q2 = trim((string) ($input['q2'] ?? ($input['security_q2'] ?? '')));
        $a2 = normalizeAnswer((string) ($input['a2'] ?? ($input['security_a2'] ?? '')));
        $role = 'Pharmacist';

        if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            respond(['success' => false, 'code' => 'INVALID_EMAIL', 'message' => 'Enter a valid email address.'], 400);
        }
        if (strlen($password) < 8) {
            respond(['success' => false, 'code' => 'WEAK_PASSWORD', 'message' => 'Use at least 8 characters.'], 400);
        }
        if ($q1 === '' || $a1 === '' || $q2 === '' || $a2 === '') {
            respond(['success' => false, 'code' => 'MISSING_RECOVERY', 'message' => 'Both security questions and answers are required.'], 400);
        }

        $checkStmt = $pdo->prepare('SELECT `pharmacist_id` FROM `pharmacists` WHERE `email` = :email LIMIT 1');
        $checkStmt->execute([':email' => $email]);
        if ($checkStmt->fetch()) {
            respond(['success' => false, 'code' => 'EMAIL_EXISTS', 'message' => 'This email is already registered. Sign in instead.'], 409);
        }

        $passwordHash = password_hash($password, PASSWORD_DEFAULT);
        $a1Hash = password_hash($a1, PASSWORD_DEFAULT);
        $a2Hash = password_hash($a2, PASSWORD_DEFAULT);

        $insertStmt = $pdo->prepare('
            INSERT INTO `pharmacists` (
                `email`, `password_hash`, `security_q1`, `security_a1_hash`, `security_q2`, `security_a2_hash`, `role`
            ) VALUES (
                :email, :password_hash, :q1, :a1, :q2, :a2, :role
            )
        ');
        $insertStmt->execute([
            ':email' => $email,
            ':password_hash' => $passwordHash,
            ':q1' => $q1,
            ':a1' => $a1Hash,
            ':q2' => $q2,
            ':a2' => $a2Hash,
            ':role' => substr($role, 0, 30),
        ]);

        $pharmacistId = (int) $pdo->lastInsertId();
        $token = bin2hex(random_bytes(16));
        $sessionData = [
            'pharmacist_id' => $pharmacistId,
            'email' => $email,
            'role' => substr($role, 0, 30),
            'loginTime' => gmdate('c'),
            'token' => $token,
        ];

        respond([
            'success' => true,
            'pharmacist' => [
                'pharmacist_id' => $pharmacistId,
                'email' => $email,
                'security_q1' => $q1,
                'security_q2' => $q2,
                'role' => substr($role, 0, 30),
            ],
            'session' => $sessionData,
        ], 201);
        break;

    case 'login':
        $email = normalizeEmail((string) ($input['email'] ?? ''));
        $password = (string) ($input['password'] ?? '');

        if ($email === '' || $password === '') {
            respond(['success' => false, 'code' => 'MISSING_CREDENTIALS', 'message' => 'Email and password are required.'], 400);
        }

        $stmt = $pdo->prepare('SELECT * FROM `pharmacists` WHERE `email` = :email LIMIT 1');
        $stmt->execute([':email' => $email]);
        $pharmacist = $stmt->fetch();

        if (!$pharmacist) {
            respond([
                'success' => false,
                'code' => 'USER_NOT_FOUND',
                'message' => 'No pharmacist account found for this email.',
            ], 404);
        }

        if (!verifySecret($password, (string) $pharmacist['password_hash'], false)) {
            respond([
                'success' => false,
                'code' => 'INVALID_PASSWORD',
                'message' => 'Incorrect password. Check your entry or reset via recovery.',
            ], 401);
        }

        $updStmt = $pdo->prepare('UPDATE `pharmacists` SET `last_login` = CURRENT_TIMESTAMP WHERE `pharmacist_id` = :id');
        $updStmt->execute([':id' => $pharmacist['pharmacist_id']]);

        $token = bin2hex(random_bytes(16));
        $sessionData = [
            'pharmacist_id' => (int) $pharmacist['pharmacist_id'],
            'email' => $pharmacist['email'],
            'role' => 'Pharmacist',
            'loginTime' => gmdate('c'),
            'token' => $token,
        ];
        $_SESSION['pharma_session'] = $sessionData;

        respond([
            'success' => true,
            'pharmacist' => [
                'pharmacist_id' => (int) $pharmacist['pharmacist_id'],
                'email' => $pharmacist['email'],
                'role' => 'Pharmacist',
                'security_q1' => $pharmacist['security_q1'],
                'security_q2' => $pharmacist['security_q2'],
            ],
            'session' => $sessionData,
        ]);
        break;

    case 'get_questions':
        $email = normalizeEmail((string) ($_GET['email'] ?? ($input['email'] ?? '')));
        if ($email === '') {
            respond(['success' => false, 'code' => 'MISSING_EMAIL', 'message' => 'Email is required.'], 400);
        }

        $stmt = $pdo->prepare('SELECT `email`, `security_q1`, `security_q2` FROM `pharmacists` WHERE `email` = :email LIMIT 1');
        $stmt->execute([':email' => $email]);
        $row = $stmt->fetch();

        if (!$row) {
            respond(['success' => false, 'code' => 'USER_NOT_FOUND', 'message' => 'No account found for this email.'], 404);
        }

        respond([
            'success' => true,
            'email' => $row['email'],
            'q1' => $row['security_q1'],
            'q2' => $row['security_q2'],
        ]);
        break;

    case 'verify_questions':
        $email = normalizeEmail((string) ($input['email'] ?? ''));
        $a1 = (string) ($input['a1'] ?? '');
        $a2 = (string) ($input['a2'] ?? '');

        if ($email === '' || trim($a1) === '' || trim($a2) === '') {
            respond(['success' => false, 'code' => 'MISSING_ANSWERS', 'message' => 'Email and both security answers are required.'], 400);
        }

        $stmt = $pdo->prepare('SELECT `security_a1_hash`, `security_a2_hash` FROM `pharmacists` WHERE `email` = :email LIMIT 1');
        $stmt->execute([':email' => $email]);
        $row = $stmt->fetch();

        if (!$row) {
            respond(['success' => false, 'code' => 'USER_NOT_FOUND', 'message' => 'No account found for this email.'], 404);
        }

        $ok1 = verifySecret($a1, (string) $row['security_a1_hash'], true);
        $ok2 = verifySecret($a2, (string) $row['security_a2_hash'], true);

        if (!$ok1 || !$ok2) {
            respond(['success' => false, 'code' => 'INVALID_ANSWERS', 'message' => 'One or both security answers do not match.'], 401);
        }

        respond(['success' => true, 'message' => 'Recovery keys verified.']);
        break;

    case 'reset_password':
        $email = normalizeEmail((string) ($input['email'] ?? ''));
        $newPassword = (string) ($input['newPassword'] ?? ($input['password'] ?? ''));
        $a1 = $input['a1'] ?? null;
        $a2 = $input['a2'] ?? null;

        if ($email === '' || strlen($newPassword) < 8) {
            respond(['success' => false, 'code' => 'WEAK_PASSWORD', 'message' => 'Valid email and password (at least 8 characters) are required.'], 400);
        }

        $stmt = $pdo->prepare('SELECT `pharmacist_id`, `security_a1_hash`, `security_a2_hash` FROM `pharmacists` WHERE `email` = :email LIMIT 1');
        $stmt->execute([':email' => $email]);
        $row = $stmt->fetch();

        if (!$row) {
            respond(['success' => false, 'code' => 'USER_NOT_FOUND', 'message' => 'No account found for this email.'], 404);
        }

        if ($a1 !== null && $a2 !== null) {
            $ok1 = verifySecret((string) $a1, (string) $row['security_a1_hash'], true);
            $ok2 = verifySecret((string) $a2, (string) $row['security_a2_hash'], true);
            if (!$ok1 || !$ok2) {
                respond(['success' => false, 'code' => 'INVALID_ANSWERS', 'message' => 'One or both security answers do not match.'], 401);
            }
        }

        $newHash = password_hash($newPassword, PASSWORD_DEFAULT);
        $updStmt = $pdo->prepare('UPDATE `pharmacists` SET `password_hash` = :pw WHERE `email` = :email');
        $updStmt->execute([
            ':pw' => $newHash,
            ':email' => $email,
        ]);

        respond(['success' => true, 'message' => 'Password reset successfully.']);
        break;

    default:
        respond(['success' => false, 'code' => 'UNKNOWN_ACTION', 'message' => 'Unknown or missing action parameter.'], 400);
}
