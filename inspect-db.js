const { DatabaseSync } = require('node:sqlite');
const path = require('path');

const dbPath = path.join(__dirname, 'database', 'busgo.db');
const db = new DatabaseSync(dbPath);

console.log('=== BUSGO DATABASE INSPECTION ===');

// 1. Tables and Row Counts
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name;").all();
console.log('Tables found:', tables.map(t => t.name));

for (const t of tables) {
  const count = db.prepare(`SELECT COUNT(*) as c FROM "${t.name}"`).all()[0].c;
  console.log(`- ${t.name}: ${count} rows`);
}

// 2. Indexes
console.log('\n=== INDEXES ===');
const indexes = db.prepare("SELECT name, tbl_name, sql FROM sqlite_master WHERE type='index' AND sql IS NOT NULL ORDER BY tbl_name;").all();
for (const idx of indexes) {
  console.log(`- ${idx.tbl_name} -> ${idx.name}: ${idx.sql}`);
}

// 3. Foreign Keys & Integrity Check
const integrity = db.prepare('PRAGMA integrity_check;').all();
const fkCheck = db.prepare('PRAGMA foreign_key_check;').all();
console.log('\nIntegrity Check:', integrity);
console.log('Foreign Key Violations:', fkCheck);

// 4. Duplicate Check Across Existing Records
console.log('\n=== EXISTING DUPLICATE SCAN ===');
// Users duplicate emails
const dupEmails = db.prepare("SELECT LOWER(email) as email, COUNT(*) as c FROM users GROUP BY LOWER(email) HAVING c > 1").all();
console.log('Duplicate emails:', dupEmails);

// Users duplicate phones
const dupPhones = db.prepare("SELECT phone, COUNT(*) as c FROM users GROUP BY phone HAVING c > 1").all();
console.log('Duplicate phones:', dupPhones);

// Bookings duplicate confirmed seats
const bookingsDDL = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='bookings';").all();
console.log('Bookings table DDL:\n', bookingsDDL[0]?.sql);

const dupSeats = db.prepare("SELECT schedule_id, travel_date, seat_number, COUNT(*) as c FROM bookings WHERE booking_status = 'CONFIRMED' GROUP BY schedule_id, travel_date, seat_number HAVING c > 1").all();
console.log('Duplicate confirmed seats:', dupSeats);

// Bus passes duplicate active passes
const dupPasses = db.prepare("SELECT user_id, pass_type, COALESCE(route_id, 0) as r_id, COUNT(*) as c FROM bus_passes WHERE status = 'ACTIVE' GROUP BY user_id, pass_type, r_id HAVING c > 1").all();
console.log('Duplicate active passes:', dupPasses);

// Stations duplicate city + name
const dupStations = db.prepare("SELECT LOWER(city) as city, LOWER(station_name) as name, COUNT(*) as c FROM stations GROUP BY LOWER(city), LOWER(station_name) HAVING c > 1").all();
console.log('Duplicate stations:', dupStations);

// Routes duplicate source + destination
const dupRoutes = db.prepare("SELECT source_station_id, destination_station_id, COUNT(*) as c FROM routes GROUP BY source_station_id, destination_station_id HAVING c > 1").all();
console.log('Duplicate routes:', dupRoutes);
