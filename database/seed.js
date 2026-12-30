const { db } = require('./db');

async function seedDatabase() {
  await db.initSchema();

  const existingStations = await db.get('SELECT COUNT(*) AS count FROM stations');
  if (existingStations && existingStations.count > 0) {
    return;
  }

  console.log('Seeding canonical transit stations, routes, buses, and operational schedules...');

  await db.transaction(async (tx) => {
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
      await tx.run(
        'INSERT INTO stations (code, city, station_name, state) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING',
        s
      );
    }

    const buses = [
      ['MH-12-BG-1001', 'BusGo Electric Express', 'Electric AC Seater', 42, 1, 1],
      ['MH-01-BG-2045', 'BusGo Royal Sleeper', 'Luxury Multi-Axle AC Sleeper', 36, 1, 1],
      ['MH-14-BG-3088', 'BusGo InterCity Volvo', 'Executive AC Seater', 45, 1, 1],
      ['MH-15-BG-4102', 'BusGo EcoTrans', 'Air-Suspension Express', 48, 1, 0]
    ];

    for (const b of buses) {
      await tx.run(
        'INSERT INTO buses (bus_number, operator_name, bus_type, total_seats, has_ac, has_wifi) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
        b
      );
    }

    const getStationId = async (code) => {
      const row = await tx.get('SELECT station_id FROM stations WHERE code = ?', [code]);
      return row.station_id;
    };

    const getBusId = async (busNumber) => {
      const row = await tx.get('SELECT bus_id FROM buses WHERE bus_number = ?', [busNumber]);
      return row.bus_id;
    };

    const punSwg = await getStationId('PUN-SWG');
    const punShv = await getStationId('PUN-SHV');
    const bomDdr = await getStationId('BOM-DDR');
    const bomBor = await getStationId('BOM-BOR');
    const lnvCtr = await getStationId('LNV-CTR');
    const thnThn = await getStationId('THN-THN');
    const nskCbs = await getStationId('NSK-CBS');
    const strCbs = await getStationId('STR-CBS');
    const kopCbs = await getStationId('KOP-CBS');

    const bus1 = await getBusId('MH-12-BG-1001');
    const bus2 = await getBusId('MH-01-BG-2045');
    const bus3 = await getBusId('MH-14-BG-3088');
    const bus4 = await getBusId('MH-15-BG-4102');

    const routeDefs = [
      [punSwg, bomDdr, 150.0, 210],
      [bomDdr, punSwg, 150.0, 210],
      [punShv, bomBor, 175.0, 240],
      [bomDdr, nskCbs, 165.0, 230],
      [punSwg, kopCbs, 235.0, 300]
    ];

    for (const r of routeDefs) {
      await tx.run(
        'INSERT INTO routes (source_station_id, destination_station_id, distance_km, est_minutes) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING',
        r
      );
    }

    const getRouteId = async (srcId, dstId) => {
      const row = await tx.get(
        'SELECT route_id FROM routes WHERE source_station_id = ? AND destination_station_id = ?',
        [srcId, dstId]
      );
      return row.route_id;
    };

    const r1 = await getRouteId(punSwg, bomDdr);
    const r2 = await getRouteId(bomDdr, punSwg);
    const r3 = await getRouteId(punShv, bomBor);
    const r4 = await getRouteId(bomDdr, nskCbs);
    const r5 = await getRouteId(punSwg, kopCbs);

    const stopDefs = [
      [r1, lnvCtr, 1, 64.0],
      [r2, lnvCtr, 1, 86.0],
      [r3, thnThn, 1, 145.0],
      [r5, strCbs, 1, 112.0]
    ];

    for (const st of stopDefs) {
      await tx.run(
        'INSERT INTO route_stops (route_id, station_id, stop_sequence, distance_from_origin_km) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING',
        st
      );
    }

    const scheduleDefs = [
      [r1, bus1, '07:30', '11:00', 380.0, 'Daily'],
      [r1, bus3, '10:00', '13:30', 420.0, 'Daily'],
      [r1, bus2, '17:00', '20:30', 550.0, 'Daily'],
      [r1, bus1, '20:30', '23:55', 390.0, 'Daily'],
      [r2, bus1, '06:00', '09:30', 380.0, 'Daily'],
      [r2, bus3, '14:30', '18:00', 420.0, 'Daily'],
      [r2, bus2, '21:00', '00:30', 550.0, 'Daily'],
      [r3, bus3, '08:15', '12:15', 460.0, 'Daily'],
      [r4, bus4, '09:00', '12:50', 310.0, 'Daily'],
      [r5, bus2, '13:00', '18:00', 520.0, 'Daily']
    ];

    for (const sc of scheduleDefs) {
      await tx.run(
        'INSERT INTO schedules (route_id, bus_id, departure_time, arrival_time, base_fare, frequency) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
        sc
      );
    }
  });

  console.log('Seeding completed successfully with zero fake bookings or fake users.');
}

module.exports = { seedDatabase };

if (require.main === module) {
  seedDatabase()
    .then(() => db.close())
    .catch((err) => {
      console.error('Seeding failed:', err);
      process.exit(1);
    });
}
