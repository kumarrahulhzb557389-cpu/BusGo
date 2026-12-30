require('dotenv').config();
const { DatabaseSync } = require('node:sqlite');
const { Pool, types } = require('@neondatabase/serverless');
const path = require('path');
const fs = require('fs');

if (types && typeof types.setTypeParser === 'function') {
  types.setTypeParser(20, (val) => parseInt(val, 10));
}

const TABLE_SPECS = [
  {
    table: 'stations',
    pk: 'station_id',
    columns: ['station_id', 'code', 'city', 'station_name', 'state', 'created_at']
  },
  {
    table: 'routes',
    pk: 'route_id',
    columns: ['route_id', 'source_station_id', 'destination_station_id', 'distance_km', 'est_minutes', 'created_at']
  },
  {
    table: 'route_stops',
    pk: 'stop_id',
    columns: ['stop_id', 'route_id', 'station_id', 'stop_sequence', 'distance_from_origin_km']
  },
  {
    table: 'buses',
    pk: 'bus_id',
    columns: ['bus_id', 'bus_number', 'operator_name', 'bus_type', 'total_seats', 'has_ac', 'has_wifi', 'is_active']
  },
  {
    table: 'schedules',
    pk: 'schedule_id',
    columns: ['schedule_id', 'route_id', 'bus_id', 'departure_time', 'arrival_time', 'base_fare', 'frequency', 'is_active']
  },
  {
    table: 'users',
    pk: 'user_id',
    columns: [
      'user_id', 'name', 'email', 'phone', 'password_hash', 'role', 'user_type',
      'is_verified', 'verification_token', 'verification_token_expires_at',
      'reset_token', 'reset_token_expires_at', 'google_id', 'avatar_url', 'created_at'
    ]
  },
  {
    table: 'user_sessions',
    pk: 'session_id',
    columns: ['session_id', 'session_token', 'user_id', 'expires_at', 'ip_address', 'user_agent', 'created_at']
  },
  {
    table: 'bookings',
    pk: 'booking_id',
    columns: [
      'booking_id', 'pnr', 'user_id', 'schedule_id', 'travel_date', 'seat_number',
      'fare_paid', 'total_seats', 'seats_list', 'booking_status', 'qr_token', 'created_at'
    ]
  },
  {
    table: 'booking_passengers',
    pk: 'passenger_id',
    columns: [
      'passenger_id', 'booking_id', 'schedule_id', 'travel_date', 'seat_number',
      'passenger_name', 'age', 'gender', 'fare', 'status', 'created_at'
    ]
  },
  {
    table: 'bus_passes',
    pk: 'pass_id',
    columns: [
      'pass_id', 'pass_number', 'user_id', 'pass_type', 'route_id', 'valid_from',
      'valid_until', 'fare_paid', 'id_proof_ref', 'status', 'qr_token', 'verification_hash', 'created_at'
    ]
  },
  {
    table: 'audit_logs',
    pk: 'log_id',
    columns: ['log_id', 'event_type', 'input_sample', 'is_sqli_blocked', 'client_ip', 'details', 'timestamp']
  }
];

async function migrate() {
  const confirmed = process.argv.includes('--confirm') || process.env.CONFIRM_PG_MIGRATION === 'true';
  if (!confirmed) {
    console.error('Migration aborted: pass --confirm or set CONFIRM_PG_MIGRATION=true to write to the target PostgreSQL database.');
    process.exit(1);
  }

  const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL_UNPOOLED or DATABASE_URL must be set.');
  }

  const sqlitePath = path.join(__dirname, 'busgo.db');
  if (!fs.existsSync(sqlitePath)) {
    throw new Error(`SQLite source database not found: ${sqlitePath}`);
  }

  const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });
  const pool = new Pool({ connectionString });
  const client = await pool.connect();

  try {
    console.log('1. Applying PostgreSQL schema...');
    const schemaSql = fs.readFileSync(path.join(__dirname, 'pg-schema.sql'), 'utf8');
    await client.query(schemaSql);

    await client.query('BEGIN');

    for (const spec of TABLE_SPECS) {
      const rows = sqlite.prepare(`SELECT ${spec.columns.join(', ')} FROM ${spec.table} ORDER BY ${spec.pk} ASC`).all();
      const colList = spec.columns.join(', ');
      const placeholders = spec.columns.map((_, i) => `$${i + 1}`).join(', ');
      const insertSql = `INSERT INTO ${spec.table} (${colList}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;

      let inserted = 0;
      for (const row of rows) {
        const values = spec.columns.map((col) => (row[col] === undefined ? null : row[col]));
        const res = await client.query(insertSql, values);
        inserted += res.rowCount || 0;
      }

      // Reset identity sequence to MAX(pk)
      await client.query(`
        SELECT setval(
          pg_get_serial_sequence('${spec.table}', '${spec.pk}'),
          COALESCE((SELECT MAX(${spec.pk}) FROM ${spec.table}), 1),
          (SELECT COUNT(*) > 0 FROM ${spec.table})
        )
      `);

      console.log(`- ${spec.table}: source=${rows.length}, newly_inserted=${inserted}`);
    }

    await client.query('COMMIT');
    console.log('Migration committed successfully.');
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (_) {}
    throw err;
  } finally {
    client.release();
    await pool.end();
    sqlite.close();
  }
}

if (require.main === module) {
  migrate().catch((err) => {
    console.error('Migration failed:', err.message);
    process.exit(1);
  });
}

module.exports = { TABLE_SPECS, migrate };
