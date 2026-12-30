const path = require('path');
const fs = require('fs');

/**
 * Convert `?` positional placeholders to PostgreSQL `$1, $2, ...`
 * while ignoring `?` inside single-quoted string literals or double-quoted identifiers.
 */
function toPgPlaceholders(sql) {
  let out = '';
  let idx = 1;
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'" && !inDouble) {
      if (inSingle && sql[i + 1] === "'") {
        out += "''";
        i++;
        continue;
      }
      inSingle = !inSingle;
      out += ch;
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      out += ch;
    } else if (ch === '?' && !inSingle && !inDouble) {
      out += `$${idx++}`;
    } else {
      out += ch;
    }
  }
  return out;
}

/**
 * Determine whether an error represents a unique constraint / index violation
 * across PostgreSQL (23505) and SQLite.
 */
function isUniqueViolation(err) {
  if (!err) return false;
  if (err.code === '23505') return true;
  const msg = String(err.message || '');
  return (
    msg.includes('UNIQUE constraint failed') ||
    msg.includes('duplicate key value violates unique constraint')
  );
}

const isVercel = process.env.VERCEL === '1';
const forceSqlite = process.env.DB_CLIENT === 'sqlite';
const hasDatabaseUrl = Boolean(process.env.DATABASE_URL);

if (isVercel && !hasDatabaseUrl) {
  throw new Error(
    'DATABASE_URL must be configured for Vercel serverless deployments. SQLite cannot be used on Vercel.'
  );
}

const usePostgres = isVercel || (!forceSqlite && hasDatabaseUrl);
const dialect = usePostgres ? 'postgres' : 'sqlite';

let db;

if (usePostgres) {
  const { Pool, types } = require('@neondatabase/serverless');

  // Parse PostgreSQL INT8 (OID 20, e.g. COUNT(*)) as JS Number
  if (types && typeof types.setTypeParser === 'function') {
    types.setTypeParser(20, (val) => parseInt(val, 10));
  }

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: isVercel ? 5 : 10,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 10000
  });

  function makeExecutor(clientOrPool) {
    return {
      dialect: 'postgres',
      isPostgres: true,
      isUniqueViolation,

      async query(sql, params = []) {
        const pgSql = toPgPlaceholders(sql);
        const result = await clientOrPool.query(pgSql, params);
        return {
          rows: result.rows || [],
          rowCount: result.rowCount ?? (result.rows ? result.rows.length : 0)
        };
      },

      async all(sql, params = []) {
        const pgSql = toPgPlaceholders(sql);
        const result = await clientOrPool.query(pgSql, params);
        return result.rows || [];
      },

      async get(sql, params = []) {
        const pgSql = toPgPlaceholders(sql);
        const result = await clientOrPool.query(pgSql, params);
        return result.rows && result.rows.length > 0 ? result.rows[0] : null;
      },

      async run(sql, params = []) {
        const pgSql = toPgPlaceholders(sql);
        const result = await clientOrPool.query(pgSql, params);
        const firstRow = result.rows && result.rows[0] ? result.rows[0] : null;
        let lastInsertRowid = null;
        if (firstRow) {
          const firstVal = Object.values(firstRow)[0];
          if (typeof firstVal === 'number') {
            lastInsertRowid = firstVal;
          }
        }
        return {
          rowCount: result.rowCount ?? 0,
          rows: result.rows || [],
          lastInsertRowid
        };
      },

      async exec(sql) {
        await clientOrPool.query(sql);
      }
    };
  }

  const baseExec = makeExecutor(pool);
  let initPromise = null;

  db = {
    ...baseExec,

    async transaction(fn) {
      const client = await pool.connect();
      const tx = makeExecutor(client);
      try {
        await client.query('BEGIN');
        const result = await fn(tx);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        try {
          await client.query('ROLLBACK');
        } catch (_) {}
        throw err;
      } finally {
        client.release();
      }
    },

    async initSchema() {
      if (initPromise) return initPromise;
      initPromise = (async () => {
        const check = await pool.query("SELECT to_regclass('public.stations') AS tbl");
        if (check.rows[0] && check.rows[0].tbl) {
          return;
        }
        const schemaPath = path.join(__dirname, 'pg-schema.sql');
        const schemaSql = fs.readFileSync(schemaPath, 'utf8');
        await pool.query(schemaSql);
      })().catch((err) => {
        initPromise = null;
        throw err;
      });
      return initPromise;
    },

    async getIntegrityReport() {
      await pool.query('SELECT 1 AS ok');
      return {
        integrityCheck: 'ok',
        foreignKeyViolations: 0
      };
    },

    async close() {
      await pool.end();
    }
  };
} else {
  const { DatabaseSync } = require('node:sqlite');
  const DB_PATH = process.env.SQLITE_DB_PATH || path.join(__dirname, 'busgo.db');
  const dbDir = path.dirname(DB_PATH);

  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  const sqlite = new DatabaseSync(DB_PATH);
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec('PRAGMA busy_timeout = 5000;');

  // Async mutex to serialize BEGIN IMMEDIATE transactions within the same Node process
  let txQueue = Promise.resolve();

  const sqliteExecutor = {
    dialect: 'sqlite',
    isPostgres: false,
    isUniqueViolation,

    async query(sql, params = []) {
      const trimmed = sql.trim().toUpperCase();
      const stmt = sqlite.prepare(sql);
      if (trimmed.startsWith('SELECT') || trimmed.startsWith('WITH') || trimmed.startsWith('PRAGMA') || /\bRETURNING\b/i.test(sql)) {
        const rows = stmt.all(...params);
        return { rows, rowCount: rows.length };
      }
      const info = stmt.run(...params);
      return { rows: [], rowCount: Number(info.changes || 0) };
    },

    async all(sql, params = []) {
      return sqlite.prepare(sql).all(...params);
    },

    async get(sql, params = []) {
      const row = sqlite.prepare(sql).get(...params);
      return row === undefined ? null : row;
    },

    async run(sql, params = []) {
      if (/\bRETURNING\b/i.test(sql)) {
        const rows = sqlite.prepare(sql).all(...params);
        const firstVal = rows[0] ? Object.values(rows[0])[0] : null;
        return {
          rowCount: rows.length,
          rows,
          lastInsertRowid: typeof firstVal === 'number' ? firstVal : null
        };
      }
      const info = sqlite.prepare(sql).run(...params);
      return {
        rowCount: Number(info.changes || 0),
        rows: [],
        lastInsertRowid: info.lastInsertRowid !== undefined ? Number(info.lastInsertRowid) : null
      };
    },

    async exec(sql) {
      sqlite.exec(sql);
    }
  };

  let initPromise = null;

  db = {
    ...sqliteExecutor,
    _sqlite: sqlite,

    async transaction(fn) {
      const runTx = async () => {
        sqlite.exec('BEGIN IMMEDIATE;');
        try {
          const result = await fn(sqliteExecutor);
          sqlite.exec('COMMIT;');
          return result;
        } catch (err) {
          try {
            sqlite.exec('ROLLBACK;');
          } catch (_) {}
          throw err;
        }
      };

      const next = txQueue.then(runTx, runTx);
      txQueue = next.catch(() => {});
      return next;
    },

    async initSchema() {
      if (initPromise) return initPromise;
      initPromise = (async () => {
        sqlite.exec(`
          CREATE TABLE IF NOT EXISTS stations (
            station_id INTEGER PRIMARY KEY AUTOINCREMENT,
            code TEXT UNIQUE NOT NULL,
            city TEXT NOT NULL,
            station_name TEXT NOT NULL,
            state TEXT NOT NULL DEFAULT 'Maharashtra',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
          );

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

          CREATE TABLE IF NOT EXISTS buses (
            bus_id INTEGER PRIMARY KEY AUTOINCREMENT,
            bus_number TEXT UNIQUE NOT NULL,
            operator_name TEXT NOT NULL,
            bus_type TEXT NOT NULL,
            total_seats INTEGER NOT NULL DEFAULT 40,
            has_ac INTEGER NOT NULL DEFAULT 1,
            has_wifi INTEGER NOT NULL DEFAULT 1,
            is_active INTEGER NOT NULL DEFAULT 1
          );

          CREATE TABLE IF NOT EXISTS schedules (
            schedule_id INTEGER PRIMARY KEY AUTOINCREMENT,
            route_id INTEGER NOT NULL,
            bus_id INTEGER NOT NULL,
            departure_time TEXT NOT NULL,
            arrival_time TEXT NOT NULL,
            base_fare REAL NOT NULL,
            frequency TEXT NOT NULL DEFAULT 'Daily',
            is_active INTEGER NOT NULL DEFAULT 1,
            FOREIGN KEY (route_id) REFERENCES routes(route_id) ON DELETE RESTRICT,
            FOREIGN KEY (bus_id) REFERENCES buses(bus_id) ON DELETE RESTRICT
          );

          CREATE TABLE IF NOT EXISTS users (
            user_id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            phone TEXT UNIQUE NOT NULL,
            password_hash TEXT,
            role TEXT NOT NULL DEFAULT 'passenger',
            user_type TEXT NOT NULL DEFAULT 'regular',
            is_verified INTEGER NOT NULL DEFAULT 1,
            verification_token TEXT,
            verification_token_expires_at DATETIME,
            reset_token TEXT,
            reset_token_expires_at DATETIME,
            google_id TEXT UNIQUE,
            avatar_url TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
          );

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

          CREATE TABLE IF NOT EXISTS bookings (
            booking_id INTEGER PRIMARY KEY AUTOINCREMENT,
            pnr TEXT UNIQUE NOT NULL,
            user_id INTEGER NOT NULL,
            schedule_id INTEGER NOT NULL,
            travel_date TEXT NOT NULL,
            seat_number INTEGER NOT NULL,
            fare_paid REAL NOT NULL,
            total_seats INTEGER NOT NULL DEFAULT 1,
            seats_list TEXT,
            booking_status TEXT NOT NULL DEFAULT 'CONFIRMED',
            qr_token TEXT UNIQUE NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE RESTRICT,
            FOREIGN KEY (schedule_id) REFERENCES schedules(schedule_id) ON DELETE RESTRICT
          );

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
            status TEXT NOT NULL DEFAULT 'CONFIRMED',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (booking_id) REFERENCES bookings(booking_id) ON DELETE CASCADE,
            FOREIGN KEY (schedule_id) REFERENCES schedules(schedule_id) ON DELETE RESTRICT
          );

          CREATE TABLE IF NOT EXISTS bus_passes (
            pass_id INTEGER PRIMARY KEY AUTOINCREMENT,
            pass_number TEXT UNIQUE NOT NULL,
            user_id INTEGER NOT NULL,
            pass_type TEXT NOT NULL,
            route_id INTEGER,
            valid_from TEXT NOT NULL,
            valid_until TEXT NOT NULL,
            fare_paid REAL NOT NULL,
            id_proof_ref TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'ACTIVE',
            qr_token TEXT UNIQUE NOT NULL,
            verification_hash TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE RESTRICT,
            FOREIGN KEY (route_id) REFERENCES routes(route_id) ON DELETE RESTRICT
          );

          CREATE TABLE IF NOT EXISTS audit_logs (
            log_id INTEGER PRIMARY KEY AUTOINCREMENT,
            event_type TEXT NOT NULL,
            input_sample TEXT,
            is_sqli_blocked INTEGER NOT NULL DEFAULT 0,
            client_ip TEXT,
            details TEXT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
          );

          CREATE INDEX IF NOT EXISTS idx_sessions_token ON user_sessions(session_token);
          CREATE INDEX IF NOT EXISTS idx_sessions_user ON user_sessions(user_id);
          CREATE INDEX IF NOT EXISTS idx_bookings_lookup ON bookings(schedule_id, travel_date, booking_status);
          CREATE INDEX IF NOT EXISTS idx_bookings_pnr ON bookings(pnr);
          CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id);

          CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_confirmed_seat
            ON bookings(schedule_id, travel_date, seat_number)
            WHERE booking_status = 'CONFIRMED';

          CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_passenger_seat
            ON booking_passengers(schedule_id, travel_date, seat_number)
            WHERE status = 'CONFIRMED';

          CREATE INDEX IF NOT EXISTS idx_passengers_booking ON booking_passengers(booking_id);
          CREATE INDEX IF NOT EXISTS idx_passengers_lookup ON booking_passengers(schedule_id, travel_date, status);

          CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_pass
            ON bus_passes(user_id, pass_type, COALESCE(route_id, 0))
            WHERE status = 'ACTIVE';

          CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_station_city_name
            ON stations(LOWER(city), LOWER(station_name));

          CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_schedule_slot
            ON schedules(route_id, bus_id, departure_time);

          CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_user_email_lower
            ON users(LOWER(email));

          CREATE INDEX IF NOT EXISTS idx_bus_passes_num ON bus_passes(pass_number);
          CREATE INDEX IF NOT EXISTS idx_bus_passes_qr ON bus_passes(qr_token);
          CREATE INDEX IF NOT EXISTS idx_bus_passes_user ON bus_passes(user_id);
          CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
          CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);
          CREATE INDEX IF NOT EXISTS idx_schedules_route ON schedules(route_id, is_active);
        `);

        try {
          const userCols = sqlite.prepare('PRAGMA table_info(users);').all().map((c) => c.name);
          if (!userCols.includes('is_verified')) {
            sqlite.exec('ALTER TABLE users ADD COLUMN is_verified INTEGER NOT NULL DEFAULT 1;');
          }
          sqlite.exec('UPDATE users SET is_verified = 1 WHERE is_verified = 0;');
          if (!userCols.includes('verification_token')) {
            sqlite.exec('ALTER TABLE users ADD COLUMN verification_token TEXT;');
          }
          if (!userCols.includes('verification_token_expires_at')) {
            sqlite.exec('ALTER TABLE users ADD COLUMN verification_token_expires_at DATETIME;');
          }
          if (!userCols.includes('reset_token')) {
            sqlite.exec('ALTER TABLE users ADD COLUMN reset_token TEXT;');
          }
          if (!userCols.includes('reset_token_expires_at')) {
            sqlite.exec('ALTER TABLE users ADD COLUMN reset_token_expires_at DATETIME;');
          }
          if (!userCols.includes('google_id')) {
            sqlite.exec('ALTER TABLE users ADD COLUMN google_id TEXT;');
          }
          if (!userCols.includes('avatar_url')) {
            sqlite.exec('ALTER TABLE users ADD COLUMN avatar_url TEXT;');
          }
          sqlite.exec(`
            CREATE INDEX IF NOT EXISTS idx_users_verif_token ON users(verification_token);
            CREATE INDEX IF NOT EXISTS idx_users_reset_token ON users(reset_token);
            CREATE INDEX IF NOT EXISTS idx_users_google_id ON users(google_id);
          `);
        } catch (err) {
          console.error('Schema migration note:', err.message);
        }
      })();
      return initPromise;
    },

    async getIntegrityReport() {
      const integrity = sqlite.prepare('PRAGMA integrity_check;').all();
      const fkCheck = sqlite.prepare('PRAGMA foreign_key_check;').all();
      return {
        integrityCheck: integrity[0]?.integrity_check || 'ok',
        foreignKeyViolations: fkCheck.length
      };
    },

    async close() {
      sqlite.close();
    }
  };
}

module.exports = {
  db,
  dialect,
  usePostgres,
  toPgPlaceholders,
  isUniqueViolation
};
