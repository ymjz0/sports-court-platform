CREATE DATABASE IF NOT EXISTS sports_court_db;

USE sports_court_db;

CREATE TABLE users (
	id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	first_name VARCHAR(100) NOT NULL,
	last_name VARCHAR(100) NOT NULL,
	email VARCHAR(255) NOT NULL UNIQUE,
	password VARCHAR(255) NOT NULL,
	phone VARCHAR(30),
	avatar_url LONGTEXT,
	role ENUM('player', 'owner', 'admin') NOT NULL DEFAULT 'player',
	status ENUM('active', 'inactive', 'suspended', 'pending', 'rejected') NOT NULL DEFAULT 'active',
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE owner_verification_requests (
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
	id_type VARCHAR(50) NULL,
	proof_document_name VARCHAR(255) NULL,
	proof_document_type VARCHAR(100) NULL,
	proof_document_data MEDIUMBLOB NULL,
	owner_photo_name VARCHAR(255) NULL,
	owner_photo_type VARCHAR(100) NULL,
	owner_photo_data MEDIUMBLOB NULL,
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	INDEX idx_owner_verification_status (status),
	CONSTRAINT fk_owner_verification_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE owner_verification_documents (
	id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	request_id INT UNSIGNED NOT NULL,
	doc_key VARCHAR(30) NOT NULL,
	file_name VARCHAR(255) NOT NULL,
	file_type VARCHAR(100) NOT NULL,
	file_data MEDIUMBLOB NOT NULL,
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	UNIQUE KEY uq_owner_verification_document (request_id, doc_key),
	CONSTRAINT fk_owner_verification_document_request FOREIGN KEY (request_id) REFERENCES owner_verification_requests(id) ON DELETE CASCADE ON UPDATE CASCADE
);

-- Temporary holding table for unverified player registrations.
-- Records are deleted once the user verifies their email and their account is created.
CREATE TABLE IF NOT EXISTS player_verification_pending (
	id                     INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	email                  VARCHAR(255) NOT NULL UNIQUE,
	first_name             VARCHAR(100) NOT NULL,
	last_name              VARCHAR(100) NOT NULL,
	password_hash          VARCHAR(255) NOT NULL,
	verification_code_hash VARCHAR(64)  NOT NULL,
	code_expires_at        DATETIME     NOT NULL,
	code_sent_at           DATETIME     NOT NULL,
	failed_attempts        TINYINT UNSIGNED NOT NULL DEFAULT 0,
	created_at             TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	updated_at             TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	INDEX idx_pvp_email (email)
);

CREATE TABLE sports (
	id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	name VARCHAR(100) NOT NULL UNIQUE,
	description TEXT,
	status ENUM('active', 'inactive') NOT NULL DEFAULT 'active',
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE player_profiles (
	id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	user_id INT UNSIGNED NOT NULL UNIQUE,
	number_of_plays INT UNSIGNED NOT NULL DEFAULT 0,
	wins INT UNSIGNED NOT NULL DEFAULT 0,
	losses INT UNSIGNED NOT NULL DEFAULT 0,
	player_rank VARCHAR(50) NOT NULL DEFAULT 'Novice',
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT fk_player_profile_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE player_stats (
	id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	user_id INT UNSIGNED NOT NULL,
	matches_played INT UNSIGNED NOT NULL DEFAULT 0,
	wins INT UNSIGNED NOT NULL DEFAULT 0,
	losses INT UNSIGNED NOT NULL DEFAULT 0,
	points_scored INT UNSIGNED NOT NULL DEFAULT 0,
	updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT fk_player_stats_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
	UNIQUE KEY unique_player_stats_user (user_id)
);

CREATE TABLE facilities (
	id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	owner_id INT UNSIGNED NOT NULL,
	name VARCHAR(150) NOT NULL,
	description TEXT,
	address VARCHAR(255) NOT NULL,
	city VARCHAR(100) NOT NULL,
	latitude DECIMAL(10,8),
	longitude DECIMAL(11,8),
	contact_number VARCHAR(30),
	email VARCHAR(255),
	status ENUM('pending', 'active', 'inactive', 'rejected') NOT NULL DEFAULT 'pending',
	proof_document_name VARCHAR(255) NULL,
	proof_document_type VARCHAR(100) NULL,
	proof_document_data MEDIUMBLOB NULL,
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT fk_facility_owner FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE courts (
	id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	facility_id INT UNSIGNED NOT NULL,
	sport_id INT UNSIGNED NOT NULL,
	name VARCHAR(150) NOT NULL,
	description TEXT,
	hourly_rate DECIMAL(10,2) NOT NULL DEFAULT 0.00,
	capacity INT UNSIGNED,
	status ENUM('active', 'inactive', 'maintenance', 'pending', 'rejected') NOT NULL DEFAULT 'active',
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT fk_court_facility FOREIGN KEY (facility_id) REFERENCES facilities(id) ON DELETE CASCADE ON UPDATE CASCADE,
	CONSTRAINT fk_court_sport FOREIGN KEY (sport_id) REFERENCES sports(id) ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE deletion_requests (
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
	CONSTRAINT fk_deletion_request_requester FOREIGN KEY (requested_by) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
	CONSTRAINT fk_deletion_request_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE operating_hours (
	id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	facility_id INT UNSIGNED NOT NULL,
	day_of_week TINYINT UNSIGNED NOT NULL,
	open_time TIME NULL,
	close_time TIME NULL,
	status ENUM('open', 'closed') NOT NULL DEFAULT 'open',
	UNIQUE KEY unique_facility_day (facility_id, day_of_week),
	CONSTRAINT fk_hours_facility FOREIGN KEY (facility_id) REFERENCES facilities(id) ON DELETE CASCADE
);

CREATE TABLE facility_closures (
	id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	facility_id INT UNSIGNED NOT NULL,
	court_id INT UNSIGNED NULL,
	closure_date DATE NOT NULL,
	reason VARCHAR(255),
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT fk_facility_closure_facility FOREIGN KEY (facility_id) REFERENCES facilities(id) ON DELETE CASCADE ON UPDATE CASCADE,
	CONSTRAINT fk_facility_closure_court FOREIGN KEY (court_id) REFERENCES courts(id) ON DELETE CASCADE ON UPDATE CASCADE,
	INDEX idx_facility_closures_lookup (facility_id, court_id, closure_date)
);

CREATE TABLE closures (
	id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	facility_id INT UNSIGNED NOT NULL,
	court_id INT UNSIGNED NULL,
	title VARCHAR(150) NOT NULL,
	reason TEXT,
	start_datetime DATETIME NOT NULL,
	end_datetime DATETIME NOT NULL,
	created_by INT UNSIGNED NOT NULL,
	status ENUM('active', 'cancelled') NOT NULL DEFAULT 'active',
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT fk_closure_facility FOREIGN KEY (facility_id) REFERENCES facilities(id) ON DELETE CASCADE ON UPDATE CASCADE,
	CONSTRAINT fk_closure_court FOREIGN KEY (court_id) REFERENCES courts(id) ON DELETE CASCADE ON UPDATE CASCADE,
	CONSTRAINT fk_closure_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE reservations (
	id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	user_id INT UNSIGNED NOT NULL,
	court_id INT UNSIGNED NOT NULL,
	reservation_date DATE NOT NULL,
	start_time TIME NOT NULL,
	end_time TIME NOT NULL,
	purpose VARCHAR(255),
	number_of_players INT UNSIGNED DEFAULT 1,
	status ENUM('pending', 'approved', 'rejected', 'cancelled', 'completed') NOT NULL DEFAULT 'pending',
	notes TEXT,
	approved_by INT UNSIGNED NULL,
	approved_at DATETIME NULL,
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	INDEX idx_reservation_court_date (court_id, reservation_date),
	INDEX idx_reservation_user (user_id),
	CONSTRAINT fk_reservation_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
	CONSTRAINT fk_reservation_court FOREIGN KEY (court_id) REFERENCES courts(id) ON DELETE RESTRICT ON UPDATE CASCADE,
	CONSTRAINT fk_reservation_approver FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE facility_reviews (
	id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	facility_id INT UNSIGNED NOT NULL,
	reservation_id INT UNSIGNED NOT NULL,
	player_id INT UNSIGNED NOT NULL,
	rating TINYINT NOT NULL,
	review TEXT NULL,
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT fk_review_facility FOREIGN KEY (facility_id) REFERENCES facilities(id) ON DELETE CASCADE,
	CONSTRAINT fk_review_reservation FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE CASCADE,
	CONSTRAINT fk_review_player FOREIGN KEY (player_id) REFERENCES users(id) ON DELETE CASCADE,
	CONSTRAINT uq_review_reservation_player UNIQUE (reservation_id, player_id),
	CONSTRAINT chk_review_rating CHECK (rating BETWEEN 1 AND 5)
);

CREATE TABLE reservation_players (
	id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	reservation_id INT UNSIGNED NOT NULL,
	user_id INT UNSIGNED NOT NULL,
	role ENUM('host', 'guest') NOT NULL DEFAULT 'guest',
	status ENUM('pending', 'accepted', 'declined', 'left') NOT NULL DEFAULT 'pending',
	joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	UNIQUE KEY unique_reservation_player (reservation_id, user_id),
	CONSTRAINT fk_reservation_player_reservation FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE CASCADE ON UPDATE CASCADE,
	CONSTRAINT fk_reservation_player_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE reservation_invites (
	id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	reservation_id INT UNSIGNED NOT NULL,
	inviter_user_id INT UNSIGNED NOT NULL,
	invitee_user_id INT UNSIGNED NULL,
	email VARCHAR(255),
	status ENUM('pending', 'accepted', 'declined', 'expired') NOT NULL DEFAULT 'pending',
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	UNIQUE KEY unique_reservation_invite (reservation_id, invitee_user_id),
	CONSTRAINT fk_reservation_invite_reservation FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE CASCADE ON UPDATE CASCADE,
	CONSTRAINT fk_reservation_invite_inviter FOREIGN KEY (inviter_user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
	CONSTRAINT fk_reservation_invite_invitee FOREIGN KEY (invitee_user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE reservation_matches (
	id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	reservation_id INT UNSIGNED NOT NULL,
	host_user_id INT UNSIGNED NOT NULL,
	guest_user_id INT UNSIGNED NOT NULL,
	status ENUM('waiting_for_match_end', 'match_ended', 'score_submitted', 'confirmed', 'cancelled') NOT NULL DEFAULT 'waiting_for_match_end',
	host_ended_at DATETIME NULL,
	guest_ended_at DATETIME NULL,
	host_score INT NULL,
	guest_score INT NULL,
	submitted_by_user_id INT UNSIGNED NULL,
	submitted_at DATETIME NULL,
	confirmed_by_user_id INT UNSIGNED NULL,
	confirmed_at DATETIME NULL,
	winner_user_id INT UNSIGNED NULL,
	notes TEXT,
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	INDEX idx_reservation_match_session (reservation_id),
	CONSTRAINT fk_reservation_match_reservation FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE CASCADE ON UPDATE CASCADE,
	CONSTRAINT fk_reservation_match_host FOREIGN KEY (host_user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
	CONSTRAINT fk_reservation_match_guest FOREIGN KEY (guest_user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
	CONSTRAINT fk_reservation_match_submitter FOREIGN KEY (submitted_by_user_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE,
	CONSTRAINT fk_reservation_match_confirmer FOREIGN KEY (confirmed_by_user_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE,
	CONSTRAINT fk_reservation_match_winner FOREIGN KEY (winner_user_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE open_play_sessions (
	id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	facility_id INT UNSIGNED NOT NULL,
	court_id INT UNSIGNED NULL,
	sport_id INT UNSIGNED NOT NULL,
	title VARCHAR(150) NOT NULL,
	description TEXT,
	session_date DATE NOT NULL,
	start_time TIME NOT NULL,
	end_time TIME NOT NULL,
	max_players INT UNSIGNED NOT NULL DEFAULT 8,
	current_players INT UNSIGNED NOT NULL DEFAULT 0,
	status ENUM('scheduled', 'open', 'full', 'cancelled', 'completed') NOT NULL DEFAULT 'scheduled',
	created_by INT UNSIGNED NOT NULL,
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	INDEX idx_open_play_session_date (session_date, start_time),
	CONSTRAINT fk_open_play_facility FOREIGN KEY (facility_id) REFERENCES facilities(id) ON DELETE CASCADE ON UPDATE CASCADE,
	CONSTRAINT fk_open_play_court FOREIGN KEY (court_id) REFERENCES courts(id) ON DELETE SET NULL ON UPDATE CASCADE,
	CONSTRAINT fk_open_play_sport FOREIGN KEY (sport_id) REFERENCES sports(id) ON DELETE RESTRICT ON UPDATE CASCADE,
	CONSTRAINT fk_open_play_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE open_play_session_courts (
	id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	session_id INT UNSIGNED NOT NULL,
	court_id INT UNSIGNED NOT NULL,
	status ENUM('available', 'reserved', 'in_use') NOT NULL DEFAULT 'available',
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	UNIQUE KEY unique_session_court (session_id, court_id),
	CONSTRAINT fk_open_play_session_court_session FOREIGN KEY (session_id) REFERENCES open_play_sessions(id) ON DELETE CASCADE ON UPDATE CASCADE,
	CONSTRAINT fk_open_play_session_court_court FOREIGN KEY (court_id) REFERENCES courts(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE open_play_participants (
	id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	session_id INT UNSIGNED NOT NULL,
	user_id INT UNSIGNED NOT NULL,
	status ENUM('joined', 'cancelled', 'left') NOT NULL DEFAULT 'joined',
	joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	UNIQUE KEY unique_open_play_user_session (session_id, user_id),
	CONSTRAINT fk_open_play_participant_session FOREIGN KEY (session_id) REFERENCES open_play_sessions(id) ON DELETE CASCADE ON UPDATE CASCADE,
	CONSTRAINT fk_open_play_participant_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE open_play_matches (
	id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	session_id INT UNSIGNED NOT NULL,
	court_id INT UNSIGNED NULL,
	status ENUM('waiting', 'waiting_for_match_end', 'active', 'match_ended', 'score_submitted', 'confirmed', 'terminated', 'cancelled') NOT NULL DEFAULT 'waiting',
	player_one_user_id INT UNSIGNED NULL,
	player_two_user_id INT UNSIGNED NULL,
	player_one_ended_at DATETIME NULL,
	player_two_ended_at DATETIME NULL,
	player_one_score INT NULL,
	player_two_score INT NULL,
	submitted_by_user_id INT UNSIGNED NULL,
	submitted_at DATETIME NULL,
	confirmed_by_user_id INT UNSIGNED NULL,
	confirmed_at DATETIME NULL,
	winner_user_id INT UNSIGNED NULL,
	ended_reason ENUM('session_time_expired', 'manual_end', 'cancelled', 'completed') NULL,
	actual_end_time DATETIME NULL,
	notes TEXT,
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT fk_open_play_match_session FOREIGN KEY (session_id) REFERENCES open_play_sessions(id) ON DELETE CASCADE ON UPDATE CASCADE,
	CONSTRAINT fk_open_play_match_court FOREIGN KEY (court_id) REFERENCES courts(id) ON DELETE SET NULL ON UPDATE CASCADE,
	CONSTRAINT fk_open_play_match_player_one FOREIGN KEY (player_one_user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
	CONSTRAINT fk_open_play_match_player_two FOREIGN KEY (player_two_user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
	CONSTRAINT fk_open_play_match_submitter FOREIGN KEY (submitted_by_user_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE,
	CONSTRAINT fk_open_play_match_confirmer FOREIGN KEY (confirmed_by_user_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE,
	CONSTRAINT fk_open_play_match_winner FOREIGN KEY (winner_user_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE open_play_match_players (
	id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	match_id INT UNSIGNED NOT NULL,
	user_id INT UNSIGNED NOT NULL,
	team ENUM('A', 'B') NOT NULL,
	status ENUM('active', 'left', 'completed', 'terminated') NOT NULL DEFAULT 'active',
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	UNIQUE KEY unique_match_player (match_id, user_id),
	CONSTRAINT fk_open_play_match_player_match FOREIGN KEY (match_id) REFERENCES open_play_matches(id) ON DELETE CASCADE ON UPDATE CASCADE,
	CONSTRAINT fk_open_play_match_player_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE open_play_qr_codes (
	id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	session_id INT UNSIGNED NOT NULL,
	participant_id INT UNSIGNED NOT NULL,
	qr_token VARCHAR(255) NOT NULL UNIQUE,
	qr_data TEXT,
	status ENUM('active', 'used', 'expired', 'revoked') NOT NULL DEFAULT 'active',
	generated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	expires_at DATETIME,
	UNIQUE KEY unique_open_play_qr_participant (session_id, participant_id),
	CONSTRAINT fk_open_play_qr_session FOREIGN KEY (session_id) REFERENCES open_play_sessions(id) ON DELETE CASCADE ON UPDATE CASCADE,
	CONSTRAINT fk_open_play_qr_participant FOREIGN KEY (participant_id) REFERENCES open_play_participants(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE open_play_check_ins (
	id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	session_id INT UNSIGNED NOT NULL,
	participant_id INT UNSIGNED NOT NULL,
	verified_by INT UNSIGNED NOT NULL,
	checked_in_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	status ENUM('verified', 'rejected') NOT NULL DEFAULT 'verified',
	notes TEXT,
	UNIQUE KEY unique_open_play_checkin (session_id, participant_id),
	CONSTRAINT fk_open_play_checkin_session FOREIGN KEY (session_id) REFERENCES open_play_sessions(id) ON DELETE CASCADE ON UPDATE CASCADE,
	CONSTRAINT fk_open_play_checkin_participant FOREIGN KEY (participant_id) REFERENCES open_play_participants(id) ON DELETE CASCADE ON UPDATE CASCADE,
	CONSTRAINT fk_open_play_checkin_verifier FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE qr_codes (
	id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	reservation_id INT UNSIGNED NOT NULL UNIQUE,
	qr_token VARCHAR(255) NOT NULL UNIQUE,
	qr_data TEXT,
	status ENUM('active', 'used', 'expired', 'revoked') NOT NULL DEFAULT 'active',
	generated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	expires_at DATETIME,
	CONSTRAINT fk_qr_reservation FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE check_ins (
	id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	reservation_id INT UNSIGNED NOT NULL,
	user_id INT UNSIGNED NULL,
	verified_by INT UNSIGNED NOT NULL,
	checked_in_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	status ENUM('verified', 'rejected') NOT NULL DEFAULT 'verified',
	notes TEXT,
	INDEX idx_checkin_reservation (reservation_id),
	UNIQUE KEY unique_checkin_reservation_user (reservation_id, user_id),
	CONSTRAINT fk_checkin_reservation FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE CASCADE ON UPDATE CASCADE,
	CONSTRAINT fk_checkin_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
	CONSTRAINT fk_checkin_verifier FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE
);
