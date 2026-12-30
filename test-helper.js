require('dotenv').config();
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

function initIsolatedTestDb({ copyExisting = true } = {}) {
  const tempDbPath = path.join(os.tmpdir(), `busgo-test-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}.db`);
  const sourceDbPath = path.join(__dirname, 'database', 'busgo.db');

  if (copyExisting && fs.existsSync(sourceDbPath)) {
    fs.copyFileSync(sourceDbPath, tempDbPath);
  }

  process.env.DB_CLIENT = 'sqlite';
  process.env.SQLITE_DB_PATH = tempDbPath;

  const { db } = require('./database/db');
  const { app, ensureDbReady } = require('./server');

  async function startEphemeralServer() {
    await ensureDbReady();
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    async function close() {
      await new Promise((resolve) => server.close(resolve));
      await db.close();
      if (fs.existsSync(tempDbPath)) {
        try {
          fs.unlinkSync(tempDbPath);
        } catch (_) {}
      }
    }

    return { app, db, baseUrl, close };
  }

  return { app, db, ensureDbReady, startEphemeralServer, tempDbPath };
}

module.exports = { initIsolatedTestDb };
