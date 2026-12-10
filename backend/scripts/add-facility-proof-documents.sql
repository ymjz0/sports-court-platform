ALTER TABLE facilities
ADD COLUMN proof_document_name VARCHAR(255) NULL AFTER status,
ADD COLUMN proof_document_type VARCHAR(100) NULL AFTER proof_document_name,
ADD COLUMN proof_document_data MEDIUMBLOB NULL AFTER proof_document_type;
