const { DatabaseSync } = require('node:sqlite');
const path = require('path');

const DB_PATH = path.join(__dirname, 'database', 'busgo.db');
const db = new DatabaseSync(DB_PATH);

console.log('--- STARTING PHASE 3 DATA REDUNDANCY REMOVAL MIGRATION ---');

// Check foreign key status
db.exec('PRAGMA foreign_keys = OFF;');

try {
  // Step 1: Resolve existing duplicate active passes for user_id = 2 by marking them SUPERSEDED (preserving all data)
  const dupPasses = db.prepare(`
    SELECT pass_id, pass_number, user_id, pass_type, created_at 
    FROM bus_passes 
    WHERE user_id = 2 AND status = 'ACTIVE'
    ORDER BY pass_id ASC
  `).all();

  console.log(`Found ${dupPasses.length} active passes for user 2.`);
  if (dupPasses.length > 1) {
    // Keep the earliest original pass active (pass_id: 1)
    const originalPass = dupPasses[0];
    const redundantPassIds = dupPasses.slice(1).map(p => p.pass_id);
    console.log(`Preserving original pass ID ${originalPass.pass_id} (${originalPass.pass_number}).`);
    console.log(`Marking redundant duplicate pass IDs [${redundantPassIds.join(', ')}] as SUPERSEDED...`);

    for (const pid of redundantPassIds) {
      db.prepare("UPDATE bus_passes SET status = 'SUPERSEDED' WHERE pass_id = ?").run(pid);
    }
    console.log('✓ Redundant active passes successfully marked SUPERSEDED.');
  }

  // Step 2: Migrate bookings table to replace table-level unique with partial unique index
  // Check if bookings has the table-level unconditioned constraint
  const bookingsDDL = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='bookings';").all()[0].sql;
  if (bookingsDDL.includes('UNIQUE (schedule_id, travel_date, seat_number)')) {
    console.log('Migrating bookings table to use partial unique index...');

    db.exec(`
      CREATE TABLE bookings_new (
        booking_id INTEGER PRIMARY KEY AUTOINCREMENT,
        pnr TEXT UNIQUE NOT NULL,
        user_id INTEGER NOT NULL,
        schedule_id INTEGER NOT NULL,
        travel_date TEXT NOT NULL,
        seat_number INTEGER NOT NULL,
        fare_paid REAL NOT NULL,
        booking_status TEXT NOT NULL DEFAULT 'CONFIRMED',
        qr_token TEXT UNIQUE NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE RESTRICT,
        FOREIGN KEY (schedule_id) REFERENCES schedules(schedule_id) ON DELETE RESTRICT
      );

      INSERT INTO bookings_new (booking_id, pnr, user_id, schedule_id, travel_date, seat_number, fare_paid, booking_status, qr_token, created_at)
      SELECT booking_id, pnr, user_id, schedule_id, travel_date, seat_number, fare_paid, booking_status, qr_token, created_at
      FROM bookings;

      DROP TABLE bookings;

      ALTER TABLE bookings_new RENAME TO bookings;
    `);

    console.log('✓ Bookings table migrated successfully.');
  } else {
    console.log('Bookings table already does not contain restrictive unconditioned table constraint.');
  }

  // Step 3: Recreate and enforce all Phase 3 indexes & partial unique constraints
  console.log('Applying Phase 3 indexes and partial unique constraints...');
  db.exec(`
    -- Bookings standard indexes
    CREATE INDEX IF NOT EXISTS idx_bookings_lookup ON bookings(schedule_id, travel_date, booking_status);
    CREATE INDEX IF NOT EXISTS idx_bookings_pnr ON bookings(pnr);
    CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id);

    -- Phase 3 Partial Unique Index for Bookings: Prevents duplicate CONFIRMED seats, allows cancelled seats to be rebooked
    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_confirmed_seat 
      ON bookings(schedule_id, travel_date, seat_number) 
      WHERE booking_status = 'CONFIRMED';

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
  `);
  console.log('✓ Phase 3 indexes and partial unique constraints created successfully.');

  // Re-enable and verify foreign keys
  db.exec('PRAGMA foreign_keys = ON;');
  const integrity = db.prepare('PRAGMA integrity_check;').all();
  const fkCheck = db.prepare('PRAGMA foreign_key_check;').all();

  console.log('Integrity check result:', integrity[0].integrity_check);
  if (fkCheck.length > 0) {
    console.error('Foreign key check violations found:', fkCheck);
    throw new Error('Foreign key violation after migration');
  } else {
    console.log('✓ Foreign keys 100% verified with zero violations.');
  }

  // Count check
  const bCount = db.prepare('SELECT COUNT(*) as c FROM bookings;').all()[0].c;
  const pCount = db.prepare('SELECT COUNT(*) as c FROM bus_passes;').all()[0].c;
  const uCount = db.prepare('SELECT COUNT(*) as c FROM users;').all()[0].c;
  console.log(`Total preserved records - Bookings: ${bCount}, Passes: ${pCount}, Users: ${uCount}`);

  console.log('--- PHASE 3 MIGRATION COMPLETE SUCCESSFULLY ---');
} catch (err) {
  console.error('Migration failed:', err);
  process.exit(1);
}
