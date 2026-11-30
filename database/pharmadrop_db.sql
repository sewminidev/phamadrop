-- ============================================================
-- PharmaDrop - Pharmacy to Doorstep COD Delivery System
-- Database Schema (Pharmacist-Only, Clean - No Dummy Data)
-- Compatible with XAMPP MySQL / MariaDB & phpMyAdmin
-- Database Name: pharmadrop_db
-- ============================================================

CREATE DATABASE IF NOT EXISTS `pharmadrop_db` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `pharmadrop_db`;

SET FOREIGN_KEY_CHECKS = 0;

-- Drop existing tables (including legacy multi-role tables) for clean re-import
DROP TABLE IF EXISTS `reviews`;
DROP TABLE IF EXISTS `order_items`;
DROP TABLE IF EXISTS `orders`;
DROP TABLE IF EXISTS `medicines`;
DROP TABLE IF EXISTS `riders`;
DROP TABLE IF EXISTS `pharmacists`;
DROP TABLE IF EXISTS `admins`;

SET FOREIGN_KEY_CHECKS = 1;

-- ============================================================
-- 1. Table structure for table `pharmacists` (Single Pharmacist Account)
-- ============================================================
CREATE TABLE `pharmacists` (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 2. Table structure for table `riders`
-- ============================================================
CREATE TABLE `riders` (
  `rider_id` INT AUTO_INCREMENT PRIMARY KEY,
  `rider_code` VARCHAR(20) NOT NULL UNIQUE,
  `full_name` VARCHAR(100) NOT NULL,
  `phone` VARCHAR(20) NOT NULL,
  `vehicle_no` VARCHAR(50) NOT NULL,
  `area` VARCHAR(100) NOT NULL,
  `status` ENUM('Available', 'Busy', 'Off-Duty') DEFAULT 'Available',
  `active_orders` INT DEFAULT 0,
  `total_delivered` INT DEFAULT 0,
  `rating` DECIMAL(3,2) DEFAULT 5.00,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 3. Table structure for table `medicines`
-- ============================================================
CREATE TABLE `medicines` (
  `medicine_id` INT AUTO_INCREMENT PRIMARY KEY,
  `med_code` VARCHAR(20) NOT NULL UNIQUE,
  `name` VARCHAR(150) NOT NULL,
  `generic_name` VARCHAR(150) NOT NULL,
  `category` VARCHAR(50) NOT NULL,
  `unit` VARCHAR(50) NOT NULL,
  `unit_price` DECIMAL(10,2) NOT NULL,
  `stock_quantity` INT NOT NULL DEFAULT 0,
  `reorder_level` INT DEFAULT 15,
  `expiry_date` DATE NOT NULL,
  `shelf_location` VARCHAR(50) DEFAULT 'Rack A-1',
  `description` TEXT,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 4. Table structure for table `orders`
-- ============================================================
CREATE TABLE `orders` (
  `order_id` INT AUTO_INCREMENT PRIMARY KEY,
  `order_code` VARCHAR(20) NOT NULL UNIQUE,
  `customer_id` VARCHAR(20) NOT NULL,
  `customer_name` VARCHAR(100) NOT NULL,
  `customer_phone` VARCHAR(20) NOT NULL,
  `customer_address` TEXT NOT NULL,
  `rider_id` INT NULL,
  `rider_name` VARCHAR(100) DEFAULT 'Unassigned',
  `sub_total` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `delivery_fee` DECIMAL(10,2) DEFAULT 250.00,
  `total_bill` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `order_status` ENUM('Pending Review', 'Out for Delivery', 'Delivered', 'Cancelled') DEFAULT 'Pending Review',
  `payment_status` VARCHAR(50) DEFAULT 'Unpaid (COD)',
  `notes` TEXT,
  `order_date` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `delivered_at` TIMESTAMP NULL,
  FOREIGN KEY (`rider_id`) REFERENCES `riders`(`rider_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 5. Table structure for table `order_items`
-- ============================================================
CREATE TABLE `order_items` (
  `item_id` INT AUTO_INCREMENT PRIMARY KEY,
  `order_id` INT NOT NULL,
  `medicine_id` INT NOT NULL,
  `medicine_name` VARCHAR(150) NOT NULL,
  `qty` INT NOT NULL,
  `unit_price` DECIMAL(10,2) NOT NULL,
  `line_total` DECIMAL(10,2) NOT NULL,
  FOREIGN KEY (`order_id`) REFERENCES `orders`(`order_id`) ON DELETE CASCADE,
  FOREIGN KEY (`medicine_id`) REFERENCES `medicines`(`medicine_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 6. Table structure for table `reviews`
-- ============================================================
CREATE TABLE `reviews` (
  `review_id` INT AUTO_INCREMENT PRIMARY KEY,
  `order_code` VARCHAR(20) NOT NULL,
  `customer_name` VARCHAR(100) NOT NULL,
  `rider_name` VARCHAR(100) NOT NULL,
  `pharmacy_rating` INT NOT NULL CHECK (`pharmacy_rating` BETWEEN 1 AND 5),
  `rider_rating` INT NOT NULL CHECK (`rider_rating` BETWEEN 1 AND 5),
  `comment` TEXT,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
