-- Run once on existing databases to support owner deletion requests.
-- (server.js also applies the same change automatically on startup.)

CREATE TABLE IF NOT EXISTS deletion_requests (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    entity_type ENUM('facility', 'court') NOT NULL,
    entity_id INT UNSIGNED NOT NULL,
    requested_by INT UNSIGNED NOT NULL,
    reason VARCHAR(500) NOT NULL,
    status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
    admin_note VARCHAR(500) NULL,
    reviewed_by INT UNSIGNED NULL,
    reviewed_at DATETIME NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_deletion_request_entity (entity_type, entity_id, status),
    INDEX idx_deletion_request_status (status, created_at),
    CONSTRAINT fk_deletion_request_requester
        FOREIGN KEY (requested_by) REFERENCES users(id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_deletion_request_reviewer
        FOREIGN KEY (reviewed_by) REFERENCES users(id)
        ON DELETE SET NULL ON UPDATE CASCADE
);
