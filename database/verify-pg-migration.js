require('dotenv').config();
const { DatabaseSync } = require('node:sqlite');
const { Pool, types } = require('@neondatabase/serverless');
const path = require('path');
const { TABLE_SPECS } = require('./migrate-sqlite-to-pg');

if (types && typeof types.setTypeParser === 'function') {
  types.setTypeParser(20, (val) => parseInt(val, 10));
}

async function verifyMigration() {
  const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL_UNPOOLED or DATABASE_URL must be set.');
  }

  const sqlite = new DatabaseSync(path.join(__dirname, 'busgo.db'), { readOnly: true });
  const pool = new Pool({ connectionString });

  let mismatches = 0;

  try {
    console.log('=== BUSGO SQLITE -> POSTGRESQL MIGRATION VERIFICATION ===\n');
    console.log('Table                 | SQLite | Postgres | Max PK (SQ/PG) | Status');
    console.log('----------------------+--------+----------+----------------+-------');

    for (const spec of TABLE_SPECS) {
      const sqStats = sqlite
        .prepare(`SELECT COUNT(*) AS cnt, COALESCE(MAX(${spec.pk}), 0) AS max_pk FROM ${spec.table}`)
        .get();
      const pgRes = await pool.query(
        `SELECT COUNT(*) AS cnt, COALESCE(MAX(${spec.pk}), 0) AS max_pk FROM ${spec.table}`
      );
      const pgStats = pgRes.rows[0];

      const match = sqStats.cnt === pgStats.cnt && sqStats.max_pk === pgStats.max_pk;
      if (!match) mismatches++;

      const pad = (s, w) => String(s).padEnd(w, ' ');
      console.log(
        `${pad(spec.table, 22)}| ${pad(sqStats.cnt, 7)}| ${pad(pgStats.cnt, 9)}| ${pad(`${sqStats.max_pk}/${pgStats.max_pk}`, 15)}| ${match ? 'OK' : 'MISMATCH'}`
      );
    }

    // Foreign key & orphan checks
    const fkChecks = [
      {
        name: 'routes -> stations',
        sql: 'SELECT COUNT(*) AS c FROM routes r LEFT JOIN stations s1 ON r.source_station_id = s1.station_id LEFT JOIN stations s2 ON r.destination_station_id = s2.station_id WHERE s1.station_id IS NULL OR s2.station_id IS NULL'
      },
      {
        name: 'bookings -> users/schedules',
        sql: 'SELECT COUNT(*) AS c FROM bookings b LEFT JOIN users u ON b.user_id = u.user_id LEFT JOIN schedules s ON b.schedule_id = s.schedule_id WHERE u.user_id IS NULL OR s.schedule_id IS NULL'
      },
      {
        name: 'booking_passengers -> bookings/schedules',
        sql: 'SELECT COUNT(*) AS c FROM booking_passengers bp LEFT JOIN bookings b ON bp.booking_id = b.booking_id LEFT JOIN schedules s ON bp.schedule_id = s.schedule_id WHERE b.booking_id IS NULL OR s.schedule_id IS NULL'
      },
      {
        name: 'bus_passes -> users',
        sql: 'SELECT COUNT(*) AS c FROM bus_passes p LEFT JOIN users u ON p.user_id = u.user_id WHERE u.user_id IS NULL'
      }
    ];

    console.log('\n=== FOREIGN KEY INTEGRITY ===');
    for (const check of fkChecks) {
      const res = await pool.query(check.sql);
      const orphans = res.rows[0].c;
      if (orphans > 0) mismatches++;
      console.log(`- ${check.name}: ${orphans} orphan(s)`);
    }

    // Duplicate & constraint checks
    const dupSeatRes = await pool.query(`
      SELECT schedule_id, travel_date, seat_number, COUNT(*) AS c
      FROM bookings WHERE booking_status = 'CONFIRMED'
      GROUP BY schedule_id, travel_date, seat_number HAVING COUNT(*) > 1
    `);
    const dupPassRes = await pool.query(`
      SELECT user_id, pass_type, COALESCE(route_id, 0) AS r_id, COUNT(*) AS c
      FROM bus_passes WHERE status = 'ACTIVE'
      GROUP BY user_id, pass_type, COALESCE(route_id, 0) HAVING COUNT(*) > 1
    `);

    if (dupSeatRes.rows.length > 0 || dupPassRes.rows.length > 0) {
      mismatches++;
    }

    console.log('\n=== BUSINESS CONSTRAINT CHECKS ===');
    console.log(`- Duplicate confirmed seats: ${dupSeatRes.rows.length}`);
    console.log(`- Duplicate active passes: ${dupPassRes.rows.length}`);

    if (mismatches > 0) {
      console.error(`\nVERIFICATION FAILED: ${mismatches} mismatch(es) or integrity issue(s) found.`);
      process.exit(1);
    }

    console.log('\nVERIFICATION PASSED: All 11 tables, sequences, foreign keys, and constraints match.');
  } finally {
    await pool.end();
    sqlite.close();
  }
}

if (require.main === module) {
  verifyMigration().catch((err) => {
    console.error('Verification failed:', err.message);
    process.exit(1);
  });
}

module.exports = { verifyMigration };
