require('dotenv').config();
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const crypto = require('node:crypto');

const DB_PATH = path.join(__dirname, 'database', 'busgo.db');
const db = new DatabaseSync(DB_PATH);

console.log('--- STARTING PHASE 4 SECURITY & SENSITIVE DATA MIGRATION ---');

const masterKey = process.env.BUSGO_ENCRYPTION_KEY;
if (!masterKey || masterKey.length !== 64) {
  throw new Error('BUSGO_ENCRYPTION_KEY must be a 64-character hex string (32 bytes).');
}

function encryptAes256Gcm(plaintext) {
  if (!plaintext || typeof plaintext !== 'string') return '';
  if (plaintext.startsWith('enc:')) return plaintext; // already encrypted
  const key = Buffer.from(masterKey, 'hex');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  let encrypted = cipher.update(plaintext, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag().toString('hex');
  return `enc:${iv.toString('hex')}:${authTag}:${encrypted}`;
}

// 1. Add password_hash and role columns to users table if not present
const userColumns = db.prepare("PRAGMA table_info('users');").all();
const colNames = userColumns.map(c => c.name);

if (!colNames.includes('password_hash')) {
  console.log('Adding password_hash column to users table...');
  db.exec('ALTER TABLE users ADD COLUMN password_hash TEXT;');
}
if (!colNames.includes('role')) {
  console.log('Adding role column to users table...');
  db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'passenger';");
}

// 2. Create user_sessions table
console.log('Creating user_sessions table for stateful secure authentication...');
db.exec(`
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
  CREATE INDEX IF NOT EXISTS idx_sessions_token ON user_sessions(session_token);
  CREATE INDEX IF NOT EXISTS idx_sessions_user ON user_sessions(user_id);
`);

// 3. Encrypt existing sensitive id_proof_ref data in bus_passes using AES-256-GCM
const passes = db.prepare('SELECT pass_id, id_proof_ref FROM bus_passes').all();
let encryptedCount = 0;
for (const p of passes) {
  if (!p.id_proof_ref.startsWith('enc:')) {
    const cipherText = encryptAes256Gcm(p.id_proof_ref);
    db.prepare('UPDATE bus_passes SET id_proof_ref = ? WHERE pass_id = ?').run(cipherText, p.pass_id);
    encryptedCount++;
  }
}
console.log(`✓ Encrypted ${encryptedCount} existing bus pass sensitive ID proofs with AES-256-GCM.`);

// 4. Verify integrity
const integrity = db.prepare('PRAGMA integrity_check;').all();
const fkCheck = db.prepare('PRAGMA foreign_key_check;').all();
console.log('Integrity check:', integrity[0].integrity_check);
console.log('Foreign key violations:', fkCheck.length);

console.log('--- PHASE 4 MIGRATION COMPLETED SUCCESSFULLY ---');
