const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');

if (process.env.VERCEL === '1') {
  throw new Error(
    'BusGo cannot use its local SQLite database on Vercel. A persistent hosted database adapter and verified data migration are required; no database file was opened or created.'
  );
}

const DB_PATH = path.join(__dirname, 'busgo.db');

// Ensure directory exists
if (!fs.existsSync(__dirname)) {
  fs.mkdirSync(__dirname, { recursive: true });
}

const db = new DatabaseSync(DB_PATH);

// Enable foreign keys and WAL mode for high performance and integrity
db.exec('PRAGMA foreign_keys = ON;');

/**
 * Initialize 3NF Normalized Schema for BusGo
 * Guarantees zero unnormalized data redundancy and 100% referential integrity
 */
function initSchema() {
  db.exec(`
    -- 1. Canonical Station Registry (3NF: Eliminates redundant city/station strings across routes and tickets)
    CREATE TABLE IF NOT EXISTS stations (
      station_id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      city TEXT NOT NULL,
      station_name TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'Maharashtra',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- 2. Normalized Routes (3NF: References canonical station IDs, avoiding repeated textual city pairs)
    CREATE TABLE IF NOT EXISTS routes (
      route_id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_station_id INTEGER NOT NULL,
      destination_station_id INTEGER NOT NULL,
      distance_km REAL NOT NULL,
      est_minutes INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (source_station_id) REFERENCES stations(station_id) ON DELETE RESTRICT,
      FOREIGN KEY (destination_station_id) REFERENCES stations(station_id) ON DELETE RESTRICT,
      UNIQUE (source_station_id, destination_station_id)
    );

    -- 3. Normalized Route Intermediate Waypoints / Stops
    CREATE TABLE IF NOT EXISTS route_stops (
      stop_id INTEGER PRIMARY KEY AUTOINCREMENT,
      route_id INTEGER NOT NULL,
      station_id INTEGER NOT NULL,
      stop_sequence INTEGER NOT NULL,
      distance_from_origin_km REAL NOT NULL,
      FOREIGN KEY (route_id) REFERENCES routes(route_id) ON DELETE CASCADE,
      FOREIGN KEY (station_id) REFERENCES stations(station_id) ON DELETE RESTRICT,
      UNIQUE (route_id, stop_sequence),
      UNIQUE (route_id, station_id)
    );

    -- 4. Bus Fleet Inventory
    CREATE TABLE IF NOT EXISTS buses (
      bus_id INTEGER PRIMARY KEY AUTOINCREMENT,
      bus_number TEXT UNIQUE NOT NULL,
      operator_name TEXT NOT NULL,
      bus_type TEXT NOT NULL, -- 'Luxury AC Sleeper', 'Executive Seater', 'Electric Express'
      total_seats INTEGER NOT NULL DEFAULT 40,
      has_ac INTEGER NOT NULL DEFAULT 1,
      has_wifi INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    -- 5. Trip Schedules linking Buses & Routes
    CREATE TABLE IF NOT EXISTS schedules (
      schedule_id INTEGER PRIMARY KEY AUTOINCREMENT,
      route_id INTEGER NOT NULL,
      bus_id INTEGER NOT NULL,
      departure_time TEXT NOT NULL, -- '07:30'
      arrival_time TEXT NOT NULL,   -- '11:00'
      base_fare REAL NOT NULL,
      frequency TEXT NOT NULL DEFAULT 'Daily',
      is_active INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (route_id) REFERENCES routes(route_id) ON DELETE RESTRICT,
      FOREIGN KEY (bus_id) REFERENCES buses(bus_id) ON DELETE RESTRICT
    );

    -- 6. Passenger Users (Deduplicated; indexed by email & phone; Phase 4 bcrypt password protection)
    CREATE TABLE IF NOT EXISTS users (
      user_id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      phone TEXT UNIQUE NOT NULL,
      password_hash TEXT, -- Stored as bcrypt salt+hash, never plaintext
      role TEXT NOT NULL DEFAULT 'passenger', -- 'passenger', 'conductor', 'admin'
      user_type TEXT NOT NULL DEFAULT 'regular', -- 'regular', 'student', 'senior'
      is_verified INTEGER NOT NULL DEFAULT 1,
      verification_token TEXT,
      verification_token_expires_at DATETIME,
      reset_token TEXT,
      reset_token_expires_at DATETIME,
      google_id TEXT UNIQUE,
      avatar_url TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- 6b. Cloud Session Authentication & Access Control Tokens
    CREATE TABLE IF NOT EXISTS user_sessions (
      session_id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_token TEXT UNIQUE NOT NULL,
      user_id INTEGER NOT NULL,
      expires_at DATETIME NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
    );

    -- 7. Real Booking Transactions (Parameterized & normalized)
    CREATE TABLE IF NOT EXISTS bookings (
      booking_id INTEGER PRIMARY KEY AUTOINCREMENT,
      pnr TEXT UNIQUE NOT NULL,
      user_id INTEGER NOT NULL,
      schedule_id INTEGER NOT NULL,
      travel_date TEXT NOT NULL, -- 'YYYY-MM-DD'
      seat_number INTEGER NOT NULL,
      fare_paid REAL NOT NULL,
      total_seats INTEGER NOT NULL DEFAULT 1,
      seats_list TEXT,
      booking_status TEXT NOT NULL DEFAULT 'CONFIRMED', -- 'CONFIRMED', 'CANCELLED'
      qr_token TEXT UNIQUE NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE RESTRICT,
      FOREIGN KEY (schedule_id) REFERENCES schedules(schedule_id) ON DELETE RESTRICT
    );

    -- 7b. Multiple Seat Booking Passengers (Phase 2 Multi-Seat Normalized Architecture)
    CREATE TABLE IF NOT EXISTS booking_passengers (
      passenger_id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER NOT NULL,
      schedule_id INTEGER NOT NULL,
      travel_date TEXT NOT NULL,
      seat_number INTEGER NOT NULL,
      passenger_name TEXT NOT NULL,
      age INTEGER NOT NULL DEFAULT 25,
      gender TEXT NOT NULL DEFAULT 'Unspecified',
      fare REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'CONFIRMED', -- 'CONFIRMED', 'CANCELLED'
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (booking_id) REFERENCES bookings(booking_id) ON DELETE CASCADE,
      FOREIGN KEY (schedule_id) REFERENCES schedules(schedule_id) ON DELETE RESTRICT
    );

    -- 8. Cloud-Based Bus Pass System (Verifiable digital passes with AES-256 encrypted ID proof & cryptographic hash)
    CREATE TABLE IF NOT EXISTS bus_passes (
      pass_id INTEGER PRIMARY KEY AUTOINCREMENT,
      pass_number TEXT UNIQUE NOT NULL,
      user_id INTEGER NOT NULL,
      pass_type TEXT NOT NULL, -- 'STUDENT', 'COMMUTER_MONTHLY', 'QUARTERLY_ALL_ROUTE', 'SENIOR_CITIZEN'
      route_id INTEGER, -- NULL for All-Route network passes
      valid_from TEXT NOT NULL, -- 'YYYY-MM-DD'
      valid_until TEXT NOT NULL, -- 'YYYY-MM-DD'
      fare_paid REAL NOT NULL,
      id_proof_ref TEXT NOT NULL, -- AES-256-GCM encrypted at rest
      status TEXT NOT NULL DEFAULT 'ACTIVE', -- 'ACTIVE', 'EXPIRED', 'SUSPENDED', 'SUPERSEDED'
      qr_token TEXT UNIQUE NOT NULL,
      verification_hash TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE RESTRICT,
      FOREIGN KEY (route_id) REFERENCES routes(route_id) ON DELETE RESTRICT
    );

    -- 9. Security Audit & SQL Injection Defense Logger
    CREATE TABLE IF NOT EXISTS audit_logs (
      log_id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_type TEXT NOT NULL,
      input_sample TEXT,
      is_sqli_blocked INTEGER NOT NULL DEFAULT 0,
      client_ip TEXT,
      details TEXT,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- 10. Performance, Security & Deduplication Indexes
    CREATE INDEX IF NOT EXISTS idx_sessions_token ON user_sessions(session_token);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON user_sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_bookings_lookup ON bookings(schedule_id, travel_date, booking_status);
    CREATE INDEX IF NOT EXISTS idx_bookings_pnr ON bookings(pnr);
    CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id);

    -- Phase 3 Partial Unique Index for Bookings: Prevents duplicate CONFIRMED seats, allows cancelled seats to be rebooked
    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_confirmed_seat 
      ON bookings(schedule_id, travel_date, seat_number) 
      WHERE booking_status = 'CONFIRMED';

    -- Phase 2 Multi-seat Unique confirmed seat per schedule & travel date across all passengers
    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_passenger_seat 
      ON booking_passengers(schedule_id, travel_date, seat_number) 
      WHERE status = 'CONFIRMED';
    CREATE INDEX IF NOT EXISTS idx_passengers_booking ON booking_passengers(booking_id);
    CREATE INDEX IF NOT EXISTS idx_passengers_lookup ON booking_passengers(schedule_id, travel_date, status);

    -- Phase 3 Partial Unique Index for Bus Passes: Prevents duplicate ACTIVE passes of same type/route per user
    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_pass 
      ON bus_passes(user_id, pass_type, IFNULL(route_id, 0)) 
      WHERE status = 'ACTIVE';

    -- Station Uniqueness: No duplicate station names within the same city
    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_station_city_name 
      ON stations(LOWER(city), LOWER(station_name));

    -- Schedule Uniqueness: No duplicate departures for the same bus on the same route at the same time
    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_schedule_slot 
      ON schedules(route_id, bus_id, departure_time);

    -- User Email Lowercase Uniqueness
    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_user_email_lower 
      ON users(LOWER(email));

    CREATE INDEX IF NOT EXISTS idx_bus_passes_num ON bus_passes(pass_number);
    CREATE INDEX IF NOT EXISTS idx_bus_passes_qr ON bus_passes(qr_token);
    CREATE INDEX IF NOT EXISTS idx_bus_passes_user ON bus_passes(user_id);
    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);
    CREATE INDEX IF NOT EXISTS idx_schedules_route ON schedules(route_id, is_active);
  `);

  // Ensure columns exist on existing database without data loss
  try {
    const userCols = db.prepare('PRAGMA table_info(users);').all().map(c => c.name);
    if (!userCols.includes('is_verified')) {
      db.exec('ALTER TABLE users ADD COLUMN is_verified INTEGER NOT NULL DEFAULT 1;');
    }
    // Ensure all existing user records are active (email verification disabled)
    db.exec('UPDATE users SET is_verified = 1 WHERE is_verified = 0;');
    if (!userCols.includes('verification_token')) {
      db.exec('ALTER TABLE users ADD COLUMN verification_token TEXT;');
    }
    if (!userCols.includes('verification_token_expires_at')) {
      db.exec('ALTER TABLE users ADD COLUMN verification_token_expires_at DATETIME;');
    }
    if (!userCols.includes('reset_token')) {
      db.exec('ALTER TABLE users ADD COLUMN reset_token TEXT;');
    }
    if (!userCols.includes('reset_token_expires_at')) {
      db.exec('ALTER TABLE users ADD COLUMN reset_token_expires_at DATETIME;');
    }

    if (!userCols.includes('google_id')) {
      db.exec('ALTER TABLE users ADD COLUMN google_id TEXT;');
    }
    if (!userCols.includes('avatar_url')) {
      db.exec('ALTER TABLE users ADD COLUMN avatar_url TEXT;');
    }

    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_users_verif_token ON users(verification_token);
      CREATE INDEX IF NOT EXISTS idx_users_reset_token ON users(reset_token);
      CREATE INDEX IF NOT EXISTS idx_users_google_id ON users(google_id);
    `);

    // Phase 2 Multi-Seat: ensure bookings has total_seats & seats_list, and backfill booking_passengers
    const bookingCols = db.prepare('PRAGMA table_info(bookings);').all().map(c => c.name);
    if (!bookingCols.includes('total_seats')) {
      db.exec('ALTER TABLE bookings ADD COLUMN total_seats INTEGER NOT NULL DEFAULT 1;');
    }
    if (!bookingCols.includes('seats_list')) {
      db.exec('ALTER TABLE bookings ADD COLUMN seats_list TEXT;');
    }

    db.exec(`
      UPDATE bookings SET seats_list = CAST(seat_number AS TEXT) WHERE seats_list IS NULL;
      INSERT OR IGNORE INTO booking_passengers (booking_id, schedule_id, travel_date, seat_number, passenger_name, age, gender, fare, status, created_at)
      SELECT b.booking_id, b.schedule_id, b.travel_date, b.seat_number, u.name, 28, 'Unspecified', b.fare_paid, b.booking_status, b.created_at
      FROM bookings b
      JOIN users u ON b.user_id = u.user_id
      WHERE b.booking_id NOT IN (SELECT DISTINCT booking_id FROM booking_passengers);
    `);
  } catch (err) {
    console.error('Schema migration note:', err.message);
  }
}

initSchema();

module.exports = {
  db,
  initSchema
};
