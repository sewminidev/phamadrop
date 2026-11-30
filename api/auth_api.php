<?php
/**
 * PharmaDrop Pro - XAMPP PHP Authentication, Recovery & Session Management API
 * Connects directly to XAMPP MySQL (`pharmadrop_db.pharmacists`).
 * Enforces server-bound sessions that automatically invalidate whenever
 * Apache restarts, MySQL restarts, idle timeout (30 min) elapses, or logout occurs.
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

const SESSION_IDLE_TTL_SECONDS = 1800; // 30 minutes idle timeout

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

/**
 * Returns a deterministic boot identifier for the currently running Apache instance.
 * Changes immediately whenever XAMPP Apache is stopped and started.
 */
function getApacheBootId(): string
{
    $candidates = [
        'C:/xampp/apache/logs/httpd.pid',
        dirname($_SERVER['DOCUMENT_ROOT'] ?? '') . '/apache/logs/httpd.pid',
    ];

    foreach ($candidates as $pidFile) {
        if ($pidFile && @is_file($pidFile)) {
            $pid = trim((string) @file_get_contents($pidFile));
            $mtime = (int) @filemtime($pidFile);
            if ($pid !== '') {
                return 'apache_' . $pid . '_' . $mtime;
            }
        }
    }

    return 'php_sapi_' . PHP_SAPI;
}

/**
 * Returns MySQL server uptime in seconds. If current uptime < session's last recorded
 * uptime, MySQL was restarted since the session was issued/verified.
 */
function getMysqlUptime(PDO $pdo): int
{
    try {
        $stmt = $pdo->query("SHOW GLOBAL STATUS LIKE 'Uptime'");
        $row = $stmt ? $stmt->fetch() : null;
        return isset($row['Value']) ? (int) $row['Value'] : 0;
    } catch (Throwable $e) {
        return 0;
    }
}

function getSessionStorePath(): string
{
    return rtrim(sys_get_temp_dir(), '/\\') . DIRECTORY_SEPARATOR . 'pharmadrop_admin_sessions_v1.json';
}

function loadServerSessions(): array
{
    $path = getSessionStorePath();
    if (!@is_file($path)) {
        return [];
    }
    $fp = @fopen($path, 'rb');
    if (!$fp) {
        return [];
    }
    @flock($fp, LOCK_SH);
    $raw = stream_get_contents($fp);
    @flock($fp, LOCK_UN);
    @fclose($fp);

    $decoded = json_decode((string) $raw, true);
    return is_array($decoded) ? $decoded : [];
}

function saveServerSessions(array $sessions): void
{
    $path = getSessionStorePath();
    $fp = @fopen($path, 'cb');
    if (!$fp) {
        return;
    }
    if (@flock($fp, LOCK_EX)) {
        ftruncate($fp, 0);
        rewind($fp);
        fwrite($fp, json_encode($sessions, JSON_UNESCAPED_UNICODE));
        fflush($fp);
        @flock($fp, LOCK_UN);
    }
    @fclose($fp);
}

function extractBearerToken(array $input): string
{
    $headers = function_exists('getallheaders') ? getallheaders() : [];
    $authHeader = $headers['Authorization'] ?? ($headers['authorization'] ?? ($_SERVER['HTTP_AUTHORIZATION'] ?? ''));
    if (is_string($authHeader) && preg_match('/^Bearer\s+(.+)$/i', trim($authHeader), $m)) {
        return trim($m[1]);
    }
    return trim((string) ($_GET['token'] ?? ($input['token'] ?? '')));
}

$rawBody = file_get_contents('php://input');
$jsonInput = json_decode($rawBody, true);
$input = is_array($jsonInput) ? $jsonInput : $_POST;
$action = $_GET['action'] ?? ($input['action'] ?? '');

if ($action === 'logout') {
    $token = extractBearerToken($input);
    if ($token !== '') {
        $sessions = loadServerSessions();
        if (isset($sessions[$token])) {
            unset($sessions[$token]);
            saveServerSessions($sessions);
        }
    }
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
            'serverBootId' => getApacheBootId(),
        ]);
        break;

    case 'verify_session':
        $token = extractBearerToken($input);
        if ($token === '') {
            respond([
                'success' => false,
                'valid' => false,
                'code' => 'NO_TOKEN',
                'message' => 'Authentication required. Please sign in.',
            ], 401);
        }

        $sessions = loadServerSessions();
        if (!isset($sessions[$token]) || !is_array($sessions[$token])) {
            respond([
                'success' => false,
                'valid' => false,
                'code' => 'INVALID_SESSION',
                'message' => 'Session expired or not found. Please sign in again.',
            ], 401);
        }

        $entry = $sessions[$token];
        $now = time();
        $currentApacheBoot = getApacheBootId();
        $currentMysqlUptime = getMysqlUptime($pdo);

        // 1. Invalidate if XAMPP Apache restarted
        if (($entry['apache_boot_id'] ?? '') !== $currentApacheBoot) {
            unset($sessions[$token]);
            saveServerSessions($sessions);
            respond([
                'success' => false,
                'valid' => false,
                'code' => 'SERVER_RESTARTED',
                'message' => 'Server was restarted. Please sign in again.',
            ], 401);
        }

        // 2. Invalidate if XAMPP MySQL restarted (uptime reset)
        $lastUptime = (int) ($entry['last_mysql_uptime'] ?? 0);
        if ($currentMysqlUptime > 0 && $lastUptime > 0 && $currentMysqlUptime < $lastUptime) {
            unset($sessions[$token]);
            saveServerSessions($sessions);
            respond([
                'success' => false,
                'valid' => false,
                'code' => 'MYSQL_RESTARTED',
                'message' => 'Database server restarted. Please sign in again.',
            ], 401);
        }

        // 3. Invalidate if idle timeout elapsed
        $lastActivity = (int) ($entry['last_activity'] ?? 0);
        $idleTtl = (int) ($entry['idle_ttl'] ?? SESSION_IDLE_TTL_SECONDS);
        if (($now - $lastActivity) > $idleTtl) {
            unset($sessions[$token]);
            saveServerSessions($sessions);
            respond([
                'success' => false,
                'valid' => false,
                'code' => 'SESSION_EXPIRED',
                'message' => 'Session timed out due to inactivity. Please sign in again.',
            ], 401);
        }

        // 4. Verify pharmacist still exists in pharmadrop_db.pharmacists
        $pStmt = $pdo->prepare('SELECT `pharmacist_id`, `email`, `role` FROM `pharmacists` WHERE `pharmacist_id` = :id LIMIT 1');
        $pStmt->execute([':id' => (int) ($entry['pharmacist_id'] ?? 0)]);
        $pharmacistRow = $pStmt->fetch();

        if (!$pharmacistRow) {
            unset($sessions[$token]);
            saveServerSessions($sessions);
            respond([
                'success' => false,
                'valid' => false,
                'code' => 'ACCOUNT_NOT_FOUND',
                'message' => 'Pharmacist account was reset. Please register or sign in.',
            ], 401);
        }

        // Refresh sliding activity window & latest MySQL uptime
        $entry['last_activity'] = $now;
        if ($currentMysqlUptime > 0) {
            $entry['last_mysql_uptime'] = $currentMysqlUptime;
        }
        $sessions[$token] = $entry;
        saveServerSessions($sessions);

        respond([
            'success' => true,
            'valid' => true,
            'session' => [
                'pharmacist_id' => (int) $pharmacistRow['pharmacist_id'],
                'email' => $pharmacistRow['email'],
                'role' => 'Pharmacist',
                'expiresInSeconds' => $idleTtl,
                'serverBootId' => $currentApacheBoot,
            ],
        ]);
        break;

    case 'clear_login_data':
        $pdo->exec('TRUNCATE TABLE `pharmacists`');
        saveServerSessions([]);
        $_SESSION = [];
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_destroy();
        }
        respond([
            'success' => true,
            'message' => 'All pharmacist login credentials and active sessions have been cleared.',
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

        // Clear any stale sessions upon fresh registration; require explicit login
        saveServerSessions([]);

        respond([
            'success' => true,
            'pharmacist' => [
                'pharmacist_id' => $pharmacistId,
                'email' => $email,
                'security_q1' => $q1,
                'security_q2' => $q2,
                'role' => 'Pharmacist',
            ],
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

        $token = bin2hex(random_bytes(24));
        $now = time();
        $apacheBootId = getApacheBootId();
        $mysqlUptime = getMysqlUptime($pdo);

        // Prune expired sessions and register new server-bound session token
        $sessions = loadServerSessions();
        foreach ($sessions as $tk => $sv) {
            if (($sv['apache_boot_id'] ?? '') !== $apacheBootId || ($now - (int) ($sv['last_activity'] ?? 0)) > SESSION_IDLE_TTL_SECONDS) {
                unset($sessions[$tk]);
            }
        }

        $sessions[$token] = [
            'token' => $token,
            'pharmacist_id' => (int) $pharmacist['pharmacist_id'],
            'email' => $pharmacist['email'],
            'apache_boot_id' => $apacheBootId,
            'last_mysql_uptime' => $mysqlUptime,
            'created_at' => $now,
            'last_activity' => $now,
            'idle_ttl' => SESSION_IDLE_TTL_SECONDS,
        ];
        saveServerSessions($sessions);

        $sessionData = [
            'pharmacist_id' => (int) $pharmacist['pharmacist_id'],
            'email' => $pharmacist['email'],
            'role' => 'Pharmacist',
            'loginTime' => gmdate('c', $now),
            'expiresAt' => gmdate('c', $now + SESSION_IDLE_TTL_SECONDS),
            'serverBootId' => $apacheBootId,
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

        // Invalidate all existing sessions on password change
        saveServerSessions([]);

        respond(['success' => true, 'message' => 'Password reset successfully.']);
        break;

    default:
        respond(['success' => false, 'code' => 'UNKNOWN_ACTION', 'message' => 'Unknown or missing action parameter.'], 400);
}
