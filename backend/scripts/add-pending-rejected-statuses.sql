ALTER TABLE users
    MODIFY COLUMN status ENUM('active', 'inactive', 'suspended', 'pending', 'rejected') NOT NULL DEFAULT 'active';

ALTER TABLE courts
    MODIFY COLUMN status ENUM('active', 'inactive', 'maintenance', 'pending', 'rejected') NOT NULL DEFAULT 'active';
