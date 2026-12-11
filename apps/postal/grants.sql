-- Postal provisions a separate message database for each mail server.
GRANT ALL PRIVILEGES ON `postal-server-%`.* TO 'postal'@'%';
