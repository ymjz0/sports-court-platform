const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to drop and reseed the database in production.');
  process.exit(1);
}

const seedPassword = process.env.SEED_DEFAULT_PASSWORD || 'password123';
const passwordHash = bcrypt.hashSync(seedPassword, 10);

(async () => {
  const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    multipleStatements: true
  });

  try {
    await pool.query('DROP DATABASE IF EXISTS sports_court_db');
    await pool.query('CREATE DATABASE sports_court_db');
    await pool.query('USE sports_court_db');

    const schemaPath = path.join(__dirname, '..', '..', 'sports_court_db', 'schema.sql');
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    const schemaStatements = schemaSql
      .split(/;\s*(?:\r?\n|$)/)
      .map((statement) => statement.trim())
      .filter((statement) => statement && !/^CREATE DATABASE/i.test(statement) && !/^USE\s+/i.test(statement));

    for (const statement of schemaStatements) {
      await pool.query(statement);
    }

    const seedSql = `
      INSERT INTO sports (id, name, description, status) VALUES
        (1, 'Basketball', 'Indoor and outdoor basketball sessions', 'active'),
        (2, 'Tennis', 'Singles and doubles tennis courts', 'active'),
        (3, 'Badminton', 'Indoor badminton court bookings', 'active'),
        (4, 'Pickleball', 'Fast-paced pickleball sessions for singles and doubles play', 'active'),
        (5, 'Volleyball', 'Indoor team volleyball sessions and match play', 'active');

      INSERT INTO users (id, first_name, last_name, email, password, phone, role, status) VALUES
        (1, 'Admin', 'System', 'admin@sportscourt.com', '${passwordHash}', '+6329000001', 'admin', 'active'),
        (2, 'Owner', 'Secillano', 'secillano@gmail.com', '${passwordHash}', '+6321000001', 'owner', 'active'),
        (3, 'Owner', 'Sabidalas', 'sabidalas@gmail.com', '${passwordHash}', '+6321000002', 'owner', 'active'),
        (4, 'Player', 'Alpha', 'player1@example.com', '${passwordHash}', '+6391000001', 'player', 'active'),
        (5, 'Player', 'Bravo', 'player2@example.com', '${passwordHash}', '+6391000002', 'player', 'active'),
        (6, 'Player', 'Charlie', 'player3@example.com', '${passwordHash}', '+6391000003', 'player', 'active'),

      INSERT INTO facilities (id, owner_id, name, description, address, city, latitude, longitude, contact_number, email, status) VALUES
        (1, 1, 'Skyline Courts', 'Premium sports facility with indoor and outdoor play zones.', '123 Diversion Road', 'Iloilo City', 10.7202, 122.5621, '+6321000002', 'skyline@example.com', 'active'),
        (2, 1, 'CourtSide Arena', 'Multi-sport venue for tennis and badminton bookings.', '88 Rizal Street', 'Roxas City', 11.5853, 122.7511, '+6321000003', 'courtside@example.com', 'active');

      INSERT INTO courts (id, facility_id, sport_id, name, description, hourly_rate, capacity, status) VALUES
        (1, 1, 1, 'Court A', 'Full-size indoor basketball court', 900.00, 4, 'active'),
        (2, 1, 1, 'Court B', 'Secondary basketball court', 850.00, 4, 'active'),
        (3, 2, 2, 'Tennis Court 1', 'Hard-court tennis court', 700.00, 2, 'active'),
        (4, 2, 3, 'Badminton Court 1', 'Indoor badminton court', 500.00, 2, 'active');

      INSERT INTO operating_hours (facility_id, day_of_week, open_time, close_time, status) VALUES
        (1, 1, '08:00:00', '22:00:00', 'open'),
        (1, 2, '08:00:00', '22:00:00', 'open'),
        (1, 3, '08:00:00', '22:00:00', 'open'),
        (1, 4, '08:00:00', '22:00:00', 'open'),
        (1, 5, '08:00:00', '22:00:00', 'open'),
        (1, 6, '08:00:00', '22:00:00', 'open'),
        (1, 7, '08:00:00', '22:00:00', 'open'),
        (2, 1, '09:00:00', '21:00:00', 'open'),
        (2, 2, '09:00:00', '21:00:00', 'open'),
        (2, 3, '09:00:00', '21:00:00', 'open'),
        (2, 4, '09:00:00', '21:00:00', 'open'),
        (2, 5, '09:00:00', '21:00:00', 'open'),
        (2, 6, '09:00:00', '21:00:00', 'open'),
        (2, 7, '09:00:00', '21:00:00', 'open');

      INSERT INTO player_profiles (user_id, number_of_plays, wins, losses, player_rank) VALUES
        (2, 24, 15, 9, 'Gold'),
        (3, 20, 11, 9, 'Silver'),
        (4, 18, 9, 9, 'Silver'),
        (5, 14, 6, 8, 'Bronze');

      INSERT INTO player_stats (user_id, matches_played, wins, losses, points_scored) VALUES
        (2, 24, 15, 9, 412),
        (3, 20, 11, 9, 338),
        (4, 18, 9, 9, 301),
        (5, 14, 6, 8, 224);

      INSERT INTO reservations (id, user_id, court_id, reservation_date, start_time, end_time, purpose, number_of_players, status, notes, approved_by, approved_at) VALUES
        (1, 2, 1, '2026-09-20', '18:00:00', '20:00:00', 'Private basketball session', 2, 'approved', 'Host wants a quick practice match.', 1, '2026-09-18 10:00:00');

      INSERT INTO reservation_players (reservation_id, user_id, role, status) VALUES
        (1, 2, 'host', 'accepted'), (1, 3, 'guest', 'accepted');

      INSERT INTO reservation_invites (reservation_id, inviter_user_id, invitee_user_id, status) VALUES
        (1, 2, 3, 'accepted');

      INSERT INTO qr_codes (reservation_id, qr_token, qr_data, status, expires_at) VALUES
        (1, 'RES-001-QR-7D8F', '{"type":"reservation","reservation_id":1,"host_user_id":2,"guest_user_id":3}', 'active', '2026-09-20 20:15:00');

      INSERT INTO check_ins (reservation_id, verified_by, checked_in_at, status, notes) VALUES
        (1, 1, '2026-09-20 17:55:00', 'verified', 'Players checked in before the session.');

      INSERT INTO reservation_matches (reservation_id, host_user_id, guest_user_id, status, host_ended_at, guest_ended_at, host_score, guest_score, submitted_by_user_id, submitted_at, confirmed_by_user_id, confirmed_at, winner_user_id, notes) VALUES
        (1, 2, 3, 'confirmed', '2026-09-20 19:45:00', '2026-09-20 19:45:00', 21, 18, 2, '2026-09-20 19:48:00', 3, '2026-09-20 19:50:00', 2, 'Host scored first, guest confirmed final score after match end.');

      INSERT INTO open_play_sessions (id, facility_id, court_id, sport_id, title, description, session_date, start_time, end_time, max_players, current_players, status, created_by) VALUES
        (1, 1, 1, 1, 'Evening 3v3 Basketball Open Play', 'Casual evening match for all players. Rotating matches inside the session window.', '2026-09-20', '18:00:00', '20:00:00', 6, 4, 'open', 2);

      INSERT INTO open_play_session_courts (session_id, court_id, status) VALUES (1, 1, 'in_use');

      INSERT INTO open_play_participants (session_id, user_id, status) VALUES
        (1, 2, 'joined'), (1, 3, 'joined'), (1, 4, 'joined'), (1, 5, 'joined');

      INSERT INTO open_play_matches (id, session_id, court_id, status, player_one_user_id, player_two_user_id, player_one_ended_at, player_two_ended_at, player_one_score, player_two_score, submitted_by_user_id, submitted_at, confirmed_by_user_id, confirmed_at, winner_user_id, notes) VALUES
        (1, 1, 1, 'confirmed', 2, 3, '2026-09-20 19:15:00', '2026-09-20 19:15:00', 21, 18, 2, '2026-09-20 19:18:00', 3, '2026-09-20 19:20:00', 2, 'Both players clicked Match End, then approved the final score.');

      INSERT INTO open_play_match_players (match_id, user_id, team, status) VALUES
        (1, 2, 'A', 'completed'), (1, 3, 'B', 'completed');

      INSERT INTO open_play_qr_codes (session_id, participant_id, qr_token, qr_data, status, expires_at) VALUES
        (1, 1, 'OP-001-QR-2A1C', '{"type":"open_play","session_id":1,"participant_id":1,"user_id":2}', 'active', '2026-09-20 20:15:00'),
        (1, 2, 'OP-001-QR-9F2H', '{"type":"open_play","session_id":1,"participant_id":2,"user_id":3}', 'active', '2026-09-20 20:15:00'),
        (1, 3, 'OP-001-QR-8M3P', '{"type":"open_play","session_id":1,"participant_id":3,"user_id":4}', 'active', '2026-09-20 20:15:00'),
        (1, 4, 'OP-001-QR-4K7T', '{"type":"open_play","session_id":1,"participant_id":4,"user_id":5}', 'active', '2026-09-20 20:15:00');

      INSERT INTO open_play_check_ins (session_id, participant_id, verified_by, checked_in_at, status, notes) VALUES
        (1, 1, 1, '2026-09-20 17:50:00', 'verified', 'Player checked in and QR was validated.'),
        (1, 2, 1, '2026-09-20 17:55:00', 'verified', 'Player checked in and QR was validated.');
    `;

    const seedStatements = seedSql
      .split(/;\s*(?:\r?\n|$)/)
      .map((statement) => statement.trim())
      .filter((statement) => statement);

    for (const statement of seedStatements) {
      await pool.query(statement);
    }

    const [counts] = await pool.query(`
      SELECT
        (SELECT COUNT(*) FROM users) AS users,
        (SELECT COUNT(*) FROM sports) AS sports,
        (SELECT COUNT(*) FROM facilities) AS facilities,
        (SELECT COUNT(*) FROM courts) AS courts,
        (SELECT COUNT(*) FROM reservations) AS reservations,
        (SELECT COUNT(*) FROM open_play_sessions) AS open_play_sessions,
        (SELECT COUNT(*) FROM open_play_matches) AS open_play_matches,
        (SELECT COUNT(*) FROM open_play_match_players) AS open_play_match_players
    `);

    console.log('MIGRATION_AND_SEED_OK');
    console.log(JSON.stringify(counts[0], null, 2));
  } finally {
    await pool.end();
  }
})();
