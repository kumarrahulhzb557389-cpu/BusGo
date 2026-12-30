const { db } = require('./db');

function seedDatabase() {
  // Check if stations already exist
  const existingStations = db.prepare('SELECT COUNT(*) as count FROM stations').all();
  if (existingStations[0].count > 0) {
    console.log('Database already has transit stations and routes seeded.');
    return;
  }

  console.log('Seeding canonical transit stations, routes, buses, and operational schedules...');

  // 1. Canonical Station Registry (Deduplicated transit hubs)
  const insertStation = db.prepare(`
    INSERT INTO stations (code, city, station_name, state)
    VALUES (?, ?, ?, ?)
  `);

  const stations = [
    ['PUN-SWG', 'Pune', 'Swargate Central Bus Station', 'Maharashtra'],
    ['PUN-SHV', 'Pune', 'Shivajinagar Transit Hub', 'Maharashtra'],
    ['BOM-DDR', 'Mumbai', 'Dadar Central Station', 'Maharashtra'],
    ['BOM-BOR', 'Mumbai', 'Borivali East Transit Terminal', 'Maharashtra'],
    ['LNV-CTR', 'Lonavala', 'Lonavala Expressway Bus Stop', 'Maharashtra'],
    ['THN-THN', 'Thane', 'Teen Hath Naka Bus Depot', 'Maharashtra'],
    ['NSK-CBS', 'Nashik', 'CBS Old Bus Stand', 'Maharashtra'],
    ['STR-CBS', 'Satara', 'Satara Central Bus Station', 'Maharashtra'],
    ['KOP-CBS', 'Kolhapur', 'Central Bus Stand (CBS)', 'Maharashtra']
  ];

  for (const s of stations) {
    insertStation.run(s[0], s[1], s[2], s[3]);
  }

  // 2. Buses Fleet
  const insertBus = db.prepare(`
    INSERT INTO buses (bus_number, operator_name, bus_type, total_seats, has_ac, has_wifi)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const buses = [
    ['MH-12-BG-1001', 'BusGo Electric Express', 'Electric AC Seater', 42, 1, 1],
    ['MH-01-BG-2045', 'BusGo Royal Sleeper', 'Luxury Multi-Axle AC Sleeper', 36, 1, 1],
    ['MH-14-BG-3088', 'BusGo InterCity Volvo', 'Executive AC Seater', 45, 1, 1],
    ['MH-15-BG-4102', 'BusGo EcoTrans', 'Air-Suspension Express', 48, 1, 0]
  ];

  for (const b of buses) {
    insertBus.run(b[0], b[1], b[2], b[3], b[4], b[5]);
  }

  // Fetch station IDs
  const getStationId = (code) => {
    const row = db.prepare('SELECT station_id FROM stations WHERE code = ?').all(code);
    return row[0].station_id;
  };

  const punSwg = getStationId('PUN-SWG');
  const punShv = getStationId('PUN-SHV');
  const bomDdr = getStationId('BOM-DDR');
  const bomBor = getStationId('BOM-BOR');
  const lnvCtr = getStationId('LNV-CTR');
  const thnThn = getStationId('THN-THN');
  const nskCbs = getStationId('NSK-CBS');
  const strCbs = getStationId('STR-CBS');
  const kopCbs = getStationId('KOP-CBS');

  // 3. Operational Routes
  const insertRoute = db.prepare(`
    INSERT INTO routes (source_station_id, destination_station_id, distance_km, est_minutes)
    VALUES (?, ?, ?, ?)
  `);

  // Pune Swargate -> Mumbai Dadar (150 km, 210 min)
  insertRoute.run(punSwg, bomDdr, 150.0, 210);
  // Mumbai Dadar -> Pune Swargate (150 km, 210 min)
  insertRoute.run(bomDdr, punSwg, 150.0, 210);
  // Pune Shivajinagar -> Mumbai Borivali (175 km, 240 min)
  insertRoute.run(punShv, bomBor, 175.0, 240);
  // Mumbai Dadar -> Nashik CBS (165 km, 230 min)
  insertRoute.run(bomDdr, nskCbs, 165.0, 230);
  // Pune Swargate -> Kolhapur CBS (235 km, 300 min)
  insertRoute.run(punSwg, kopCbs, 235.0, 300);

  // 4. Normalized Route Intermediate Waypoints / Stops
  const insertStop = db.prepare(`
    INSERT INTO route_stops (route_id, station_id, stop_sequence, distance_from_origin_km)
    VALUES (?, ?, ?, ?)
  `);

  // Route 1 (Pune Swargate -> Mumbai Dadar): Intermediate stop at Lonavala
  insertStop.run(1, lnvCtr, 1, 64.0);
  // Route 2 (Mumbai Dadar -> Pune Swargate): Intermediate stop at Lonavala
  insertStop.run(2, lnvCtr, 1, 86.0);
  // Route 3 (Pune Shivajinagar -> Mumbai Borivali): Intermediate stop at Thane
  insertStop.run(3, thnThn, 1, 145.0);
  // Route 5 (Pune Swargate -> Kolhapur): Intermediate stop at Satara
  insertStop.run(5, strCbs, 1, 112.0);

  // 5. Schedules
  const insertSchedule = db.prepare(`
    INSERT INTO schedules (route_id, bus_id, departure_time, arrival_time, base_fare, frequency)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  // Pune -> Mumbai departures
  insertSchedule.run(1, 1, '07:30', '11:00', 380.0, 'Daily');
  insertSchedule.run(1, 3, '10:00', '13:30', 420.0, 'Daily');
  insertSchedule.run(1, 2, '17:00', '20:30', 550.0, 'Daily');
  insertSchedule.run(1, 1, '20:30', '23:55', 390.0, 'Daily');

  // Mumbai -> Pune departures
  insertSchedule.run(2, 1, '06:00', '09:30', 380.0, 'Daily');
  insertSchedule.run(2, 3, '14:30', '18:00', 420.0, 'Daily');
  insertSchedule.run(2, 2, '21:00', '00:30', 550.0, 'Daily');

  // Pune -> Borivali
  insertSchedule.run(3, 3, '08:15', '12:15', 460.0, 'Daily');

  // Mumbai -> Nashik
  insertSchedule.run(4, 4, '09:00', '12:50', 310.0, 'Daily');

  // Pune -> Kolhapur
  insertSchedule.run(5, 2, '13:00', '18:00', 520.0, 'Daily');

  console.log('Seeding completed successfully with zero fake bookings or fake users.');
}

module.exports = { seedDatabase };

if (require.main === module) {
  seedDatabase();
}
