# Sports Court Platform Database ERD

This ERD is derived from [schema.sql](schema.sql).

```mermaid
 erDiagram
    USERS {
        int id PK
        varchar email UK
        varchar first_name
        varchar last_name
        enum role
        enum status
    }

    SPORTS {
        int id PK
        varchar name UK
        enum status
    }

    PLAYER_PROFILES {
        int id PK
        int user_id FK,UK
        int number_of_plays
        int wins
        int losses
        varchar player_rank
    }

    PLAYER_STATS {
        int id PK
        int user_id FK,UK
        int matches_played
        int wins
        int losses
        int points_scored
    }

    FACILITIES {
        int id PK
        int owner_id FK
        varchar name
        varchar city
        decimal latitude
        decimal longitude
        enum status
    }

    FACILITY_STAFF {
        int id PK
        int facility_id FK
        int user_id FK
        enum status
    }

    COURTS {
        int id PK
        int facility_id FK
        int sport_id FK
        varchar name
        decimal hourly_rate
        int capacity
        enum status
    }

    OPERATING_HOURS {
        int id PK
        int facility_id FK
        int day_of_week
        time open_time
        time close_time
        enum status
    }

    FACILITY_CLOSURES {
        int id PK
        int facility_id FK
        date closure_date
        varchar reason
    }

    CLOSURES {
        int id PK
        int facility_id FK
        int court_id FK
        int created_by FK
        varchar title
        datetime start_datetime
        datetime end_datetime
        enum status
    }

    RESERVATIONS {
        int id PK
        int user_id FK
        int court_id FK
        int approved_by FK
        date reservation_date
        time start_time
        time end_time
        enum status
    }

    RESERVATION_PLAYERS {
        int id PK
        int reservation_id FK
        int user_id FK
        enum role
        enum status
    }

    RESERVATION_INVITES {
        int id PK
        int reservation_id FK
        int inviter_user_id FK
        int invitee_user_id FK
        varchar email
        enum status
    }

    RESERVATION_MATCHES {
        int id PK
        int reservation_id FK,UK
        int host_user_id FK
        int guest_user_id FK
        int submitted_by_user_id FK
        int confirmed_by_user_id FK
        int winner_user_id FK
        enum status
        int host_score
        int guest_score
    }

    OPEN_PLAY_SESSIONS {
        int id PK
        int facility_id FK
        int court_id FK
        int sport_id FK
        int created_by FK
        date session_date
        time start_time
        time end_time
        int max_players
        int current_players
        enum status
    }

    OPEN_PLAY_SESSION_COURTS {
        int id PK
        int session_id FK
        int court_id FK
        enum status
    }

    OPEN_PLAY_PARTICIPANTS {
        int id PK
        int session_id FK
        int user_id FK
        enum status
    }

    OPEN_PLAY_MATCHES {
        int id PK
        int session_id FK
        int court_id FK
        int player_one_user_id FK
        int player_two_user_id FK
        int submitted_by_user_id FK
        int confirmed_by_user_id FK
        int winner_user_id FK
        enum status
        enum ended_reason
        int player_one_score
        int player_two_score
    }

    OPEN_PLAY_MATCH_PLAYERS {
        int id PK
        int match_id FK
        int user_id FK
        enum team
        enum status
    }

    OPEN_PLAY_QR_CODES {
        int id PK
        int session_id FK
        int participant_id FK
        varchar qr_token UK
        enum status
        datetime expires_at
    }

    OPEN_PLAY_CHECK_INS {
        int id PK
        int session_id FK
        int participant_id FK
        int verified_by FK
        enum status
        datetime checked_in_at
    }

    QR_CODES {
        int id PK
        int reservation_id FK,UK
        varchar qr_token UK
        enum status
        datetime expires_at
    }

    CHECK_INS {
        int id PK
        int reservation_id FK,UK
        int verified_by FK
        enum status
        datetime checked_in_at
    }

    NOTIFICATIONS {
        int id PK
        int user_id FK
        int reservation_id FK
        varchar title
        varchar type
        boolean is_read
    }

    AUDIT_LOGS {
        bigint id PK
        int user_id FK
        varchar action
        varchar table_name
        int record_id
    }

    USERS ||--o| PLAYER_PROFILES : has
    USERS ||--o| PLAYER_STATS : has
    USERS ||--o{ FACILITIES : owns
    USERS ||--o{ FACILITY_STAFF : assigned
    FACILITIES ||--o{ FACILITY_STAFF : employs
    FACILITIES ||--o{ COURTS : contains
    SPORTS ||--o{ COURTS : supports
    FACILITIES ||--o{ OPERATING_HOURS : defines
    FACILITIES ||--o{ FACILITY_CLOSURES : has
    FACILITIES ||--o{ CLOSURES : has
    COURTS o|--o{ CLOSURES : affects
    USERS ||--o{ CLOSURES : creates

    USERS ||--o{ RESERVATIONS : creates
    COURTS ||--o{ RESERVATIONS : booked_for
    USERS o|--o{ RESERVATIONS : approves
    RESERVATIONS ||--o{ RESERVATION_PLAYERS : includes
    USERS ||--o{ RESERVATION_PLAYERS : joins
    RESERVATIONS ||--o{ RESERVATION_INVITES : has
    USERS ||--o{ RESERVATION_INVITES : sends
    USERS o|--o{ RESERVATION_INVITES : receives
    RESERVATIONS ||--o| RESERVATION_MATCHES : produces
    USERS ||--o{ RESERVATION_MATCHES : hosts
    USERS ||--o{ RESERVATION_MATCHES : guests
    USERS o|--o{ RESERVATION_MATCHES : submits
    USERS o|--o{ RESERVATION_MATCHES : confirms
    USERS o|--o{ RESERVATION_MATCHES : wins
    RESERVATIONS ||--o| QR_CODES : has
    RESERVATIONS ||--o| CHECK_INS : has
    USERS ||--o{ CHECK_INS : verifies

    FACILITIES ||--o{ OPEN_PLAY_SESSIONS : hosts
    COURTS o|--o{ OPEN_PLAY_SESSIONS : primary_court
    SPORTS ||--o{ OPEN_PLAY_SESSIONS : for_sport
    USERS ||--o{ OPEN_PLAY_SESSIONS : creates
    OPEN_PLAY_SESSIONS ||--o{ OPEN_PLAY_SESSION_COURTS : allocates
    COURTS ||--o{ OPEN_PLAY_SESSION_COURTS : assigned
    OPEN_PLAY_SESSIONS ||--o{ OPEN_PLAY_PARTICIPANTS : has
    USERS ||--o{ OPEN_PLAY_PARTICIPANTS : joins
    OPEN_PLAY_SESSIONS ||--o{ OPEN_PLAY_MATCHES : contains
    COURTS o|--o{ OPEN_PLAY_MATCHES : played_on
    USERS o|--o{ OPEN_PLAY_MATCHES : player_one
    USERS o|--o{ OPEN_PLAY_MATCHES : player_two
    USERS o|--o{ OPEN_PLAY_MATCHES : submits
    USERS o|--o{ OPEN_PLAY_MATCHES : confirms
    USERS o|--o{ OPEN_PLAY_MATCHES : wins
    OPEN_PLAY_MATCHES ||--o{ OPEN_PLAY_MATCH_PLAYERS : roster
    USERS ||--o{ OPEN_PLAY_MATCH_PLAYERS : plays
    OPEN_PLAY_SESSIONS ||--o{ OPEN_PLAY_QR_CODES : issues
    OPEN_PLAY_PARTICIPANTS ||--o{ OPEN_PLAY_QR_CODES : receives
    OPEN_PLAY_SESSIONS ||--o{ OPEN_PLAY_CHECK_INS : records
    OPEN_PLAY_PARTICIPANTS ||--o{ OPEN_PLAY_CHECK_INS : checked_in
    USERS ||--o{ OPEN_PLAY_CHECK_INS : verifies

    USERS ||--o{ NOTIFICATIONS : receives
    RESERVATIONS o|--o{ NOTIFICATIONS : references
    USERS o|--o{ AUDIT_LOGS : performs
```

## Main Domains

- **Discovery:** `sports`, `facilities`, `courts`, `operating_hours`, and closure tables.
- **Private play:** `reservations`, `reservation_players`, `reservation_invites`, `reservation_matches`, `qr_codes`, and `check_ins`.
- **Open Play:** `open_play_sessions`, session courts, participants, matches, match rosters, QR codes, and check-ins.
- **Player records:** `player_profiles` and `player_stats`.
- **Operations:** `notifications` and `audit_logs`.
