CREATE TABLE IF NOT EXISTS owner_verification_requests (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NULL UNIQUE,
    email VARCHAR(255) NOT NULL UNIQUE,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    verification_code_hash CHAR(64) NULL,
    code_expires_at DATETIME NULL,
    code_sent_at DATETIME NULL,
    failed_attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
    status ENUM('awaiting_email', 'pending_review') NOT NULL DEFAULT 'awaiting_email',
    proof_document_name VARCHAR(255) NOT NULL,
    proof_document_type VARCHAR(100) NOT NULL,
    proof_document_data MEDIUMBLOB NOT NULL,
    owner_photo_name VARCHAR(255) NOT NULL,
    owner_photo_type VARCHAR(100) NOT NULL,
    owner_photo_data MEDIUMBLOB NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_owner_verification_status (status),
    CONSTRAINT fk_owner_verification_user
        FOREIGN KEY (user_id) REFERENCES users(id)
        ON DELETE SET NULL ON UPDATE CASCADE
);
