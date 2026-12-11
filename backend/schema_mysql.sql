-- Optional: create the MySQL database and user. Tables are created
-- automatically by the app on first start (SQLAlchemy create_all).
CREATE DATABASE IF NOT EXISTS travel_agency CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'tta_user'@'localhost' IDENTIFIED BY 'change_this_password';
GRANT ALL PRIVILEGES ON travel_agency.* TO 'tta_user'@'localhost';
FLUSH PRIVILEGES;
