-- Run once on existing databases to support multi-document owner verification.
-- (server.js also applies the same changes automatically on startup.)

ALTER TABLE owner_verification_requests
    ADD COLUMN id_type VARCHAR(50) NULL AFTER status;

ALTER TABLE owner_verification_requests
    MODIFY COLUMN proof_document_name VARCHAR(255) NULL,
    MODIFY COLUMN proof_document_type VARCHAR(100) NULL,
    MODIFY COLUMN proof_document_data MEDIUMBLOB NULL,
    MODIFY COLUMN owner_photo_name VARCHAR(255) NULL,
    MODIFY COLUMN owner_photo_type VARCHAR(100) NULL,
    MODIFY COLUMN owner_photo_data MEDIUMBLOB NULL;

CREATE TABLE IF NOT EXISTS owner_verification_documents (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    request_id INT UNSIGNED NOT NULL,
    doc_key VARCHAR(30) NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    file_type VARCHAR(100) NOT NULL,
    file_data MEDIUMBLOB NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_owner_verification_document (request_id, doc_key),
    CONSTRAINT fk_owner_verification_document_request
        FOREIGN KEY (request_id) REFERENCES owner_verification_requests(id)
        ON DELETE CASCADE ON UPDATE CASCADE
);
