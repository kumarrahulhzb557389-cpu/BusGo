const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');

function createBackup() {
  const sourcePath = path.join(__dirname, 'busgo.db');
  if (!fs.existsSync(sourcePath)) {
    throw new Error(`Source SQLite database not found at ${sourcePath}`);
  }

  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const backupsDir = path.join(__dirname, 'backups');
  fs.mkdirSync(backupsDir, { recursive: true });

  const backupPath = path.join(backupsDir, `busgo-pre-pg-migration-${ts}.sqlite`);
  const db = new DatabaseSync(sourcePath, { readOnly: true });

  try {
    const escaped = backupPath.replace(/\\/g, '/').replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escaped}';`);
  } finally {
    db.close();
  }

  const verifyDb = new DatabaseSync(backupPath, { readOnly: true });
  try {
    const integrity = verifyDb.prepare('PRAGMA integrity_check;').all();
    const fkCheck = verifyDb.prepare('PRAGMA foreign_key_check;').all();
    if (integrity[0]?.integrity_check !== 'ok' || fkCheck.length > 0) {
      throw new Error('Backup verification failed');
    }
    console.log(`Backup created and verified: ${backupPath}`);
    return backupPath;
  } finally {
    verifyDb.close();
  }
}

if (require.main === module) {
  createBackup();
}

module.exports = { createBackup };
