CREATE USER IF NOT EXISTS 'user_api'@'localhost' IDENTIFIED BY 'luminou6@2026';

GRANT SELECT, INSERT, UPDATE ON bd_luminousix.* TO 'user_api'@'localhost';
FLUSH PRIVILEGES;