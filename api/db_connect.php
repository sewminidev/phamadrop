<?php
/**
 * PharmaDrop Pro - XAMPP MySQL Database Connection (PDO)
 * Connects directly to MySQL database `pharmadrop_db` on 127.0.0.1:3306.
 */

function getPharmaPdo(): PDO
{
    $dbHost = '127.0.0.1';
    $dbPort = '3306';
    $dbName = 'pharmadrop_db';
    $dbUser = 'root';
    $dbPass = '';

    $dsn = "mysql:host={$dbHost};port={$dbPort};charset=utf8mb4";
    $options = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ];

    $pdo = new PDO($dsn, $dbUser, $dbPass, $options);
    $pdo->exec("CREATE DATABASE IF NOT EXISTS `{$dbName}` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    $pdo->exec("USE `{$dbName}`");

    $pdo->exec("DROP TABLE IF EXISTS `admins`");

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `pharmacists` (
            `pharmacist_id` INT AUTO_INCREMENT PRIMARY KEY,
            `email` VARCHAR(120) NOT NULL UNIQUE,
            `password_hash` VARCHAR(255) NOT NULL,
            `security_q1` VARCHAR(255) NOT NULL,
            `security_a1_hash` VARCHAR(255) NOT NULL,
            `security_q2` VARCHAR(255) NOT NULL,
            `security_a2_hash` VARCHAR(255) NOT NULL,
            `role` VARCHAR(30) NOT NULL DEFAULT 'Pharmacist',
            `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            `last_login` TIMESTAMP NULL DEFAULT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    return $pdo;
}
