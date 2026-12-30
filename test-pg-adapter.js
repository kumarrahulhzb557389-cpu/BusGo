require('dotenv').config();
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

// Run against an isolated temporary SQLite DB so database/busgo.db is untouched
const tempDbPath = path.join(os.tmpdir(), `busgo-test-${Date.now()}.db`);
process.env.DB_CLIENT = 'sqlite';
process.env.SQLITE_DB_PATH = tempDbPath;

const { db, toPgPlaceholders, isUniqueViolation } = require('./database/db');
const vercelApp = require('./api/index');
const { ensureDbReady } = require('./server');

async function runTests() {
  console.log('=== BUSGO ASYNC ADAPTER & VERCEL ENTRYPOINT TEST SUITE ===');

  // 1. Unit test: toPgPlaceholders
  assert.equal(
    toPgPlaceholders("SELECT * FROM users WHERE email = ? AND note = 'what?' AND id = ?"),
    "SELECT * FROM users WHERE email = $1 AND note = 'what?' AND id = $2"
  );
  assert.equal(isUniqueViolation({ code: '23505' }), true);
  assert.equal(isUniqueViolation({ message: 'UNIQUE constraint failed: bookings.pnr' }), true);
  console.log('1. Adapter unit tests (placeholders & unique error detection): PASS');

  // 2. Initialize schema & seed
  await ensureDbReady();
  const integrity = await db.getIntegrityReport();
  assert.equal(integrity.integrityCheck, 'ok');
  assert.equal(integrity.foreignKeyViolations, 0);
  console.log('2. Database schema & seed initialization: PASS');

  // 3. Start ephemeral HTTP server using api/index.js (Vercel entrypoint)
  const server = http.createServer(vercelApp);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 4. Stats, Stations, Routes, Schedules
    const statsRes = await fetch(`${baseUrl}/api/stats`);
    const statsJson = await statsRes.json();
    assert.equal(statsRes.status, 200);
    assert.equal(statsJson.success, true);
    assert.ok(statsJson.data.citiesConnected >= 5);

    const schRes = await fetch(`${baseUrl}/api/schedules?travel_date=2027-01-15`);
    const schJson = await schRes.json();
    assert.equal(schRes.status, 200);
    assert.ok(schJson.data.length >= 1);
    const schedule = schJson.data[0];
    console.log('3. Stats & Schedules APIs via Vercel entrypoint: PASS');

    // 5. User Registration, Login, /api/auth/me, Logout
    const email = `async_user_${Date.now()}@busgo-test.local`;
    const phone = `98${String(Date.now()).slice(-8)}`;
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Async Tester',
        email,
        phone,
        password: 'TestPassword123!',
        confirm_password: 'TestPassword123!'
      })
    });
    const regJson = await regRes.json();
    assert.equal(regRes.status, 200);
    assert.equal(regJson.success, true);
    assert.ok(regJson.token);

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${regJson.token}` }
    });
    const meJson = await meRes.json();
    assert.equal(meRes.status, 200);
    assert.equal(meJson.user.email, email);

    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${regJson.token}` }
    });
    assert.equal(logoutRes.status, 200);

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'TestPassword123!' })
    });
    const loginJson = await loginRes.json();
    assert.equal(loginRes.status, 200);
    assert.ok(loginJson.token);
    const authToken = loginJson.token;
    console.log('4. Auth (register, me, logout, login): PASS');

    // 6. Multi-passenger booking & seat availability
    const bookRes = await fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`
      },
      body: JSON.stringify({
        schedule_id: schedule.schedule_id,
        travel_date: '2027-01-15',
        email,
        phone,
        passengers: [
          { seat_number: 1, passenger_name: 'Alice Tester', age: 29, gender: 'Female' },
          { seat_number: 2, passenger_name: 'Bob Tester', age: 31, gender: 'Male' }
        ]
      })
    });
    const bookJson = await bookRes.json();
    assert.equal(bookRes.status, 200);
    assert.equal(bookJson.success, true);
    assert.equal(bookJson.booking.total_seats, 2);
    const pnr = bookJson.booking.pnr;

    const pnrRes = await fetch(`${baseUrl}/api/bookings/${pnr}`);
    const pnrJson = await pnrRes.json();
    assert.equal(pnrRes.status, 200);
    assert.equal(pnrJson.booking.passengers.length, 2);
    console.log('5. Multi-passenger booking & PNR lookup: PASS');

    // 7. Concurrent booking attempts for the same seat (Seat 5) -> 1 succeeds, 1 returns 409
    const concurrentPayload = {
      schedule_id: schedule.schedule_id,
      travel_date: '2027-01-15',
      email,
      phone,
      passengers: [{ seat_number: 5, passenger_name: 'Race Runner', age: 26, gender: 'Other' }]
    };
    const [c1, c2] = await Promise.all([
      fetch(`${baseUrl}/api/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify(concurrentPayload)
      }),
      fetch(`${baseUrl}/api/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify(concurrentPayload)
      })
    ]);
    const statuses = [c1.status, c2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [200, 409]);
    console.log('6. Concurrent seat booking race-condition prevention (200 vs 409): PASS');

    // 8. Booking cancellation & seat release
    const cancelRes = await fetch(`${baseUrl}/api/bookings/${pnr}/cancel`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`
      },
      body: JSON.stringify({ email })
    });
    assert.equal(cancelRes.status, 200);
    console.log('7. Booking cancellation & seat release: PASS');

    // 9. Digital Bus Pass apply, duplicate prevention, verify, renew
    const passRes = await fetch(`${baseUrl}/api/passes/apply`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`
      },
      body: JSON.stringify({
        name: 'Async Tester',
        email,
        phone,
        pass_type: 'STUDENT_MONTHLY',
        route_id: 1,
        id_proof_ref: 'STU-99887766'
      })
    });
    const passJson = await passRes.json();
    assert.equal(passRes.status, 200);
    assert.ok(passJson.pass.pass_number);

    const dupPassRes = await fetch(`${baseUrl}/api/passes/apply`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`
      },
      body: JSON.stringify({
        name: 'Async Tester',
        email,
        phone,
        pass_type: 'STUDENT_MONTHLY',
        route_id: 1,
        id_proof_ref: 'STU-99887766'
      })
    });
    assert.equal(dupPassRes.status, 409);

    const verifyPassRes = await fetch(`${baseUrl}/api/passes/verify/${passJson.pass.pass_number}`);
    const verifyPassJson = await verifyPassRes.json();
    assert.equal(verifyPassRes.status, 200);
    assert.equal(verifyPassJson.verification_status, 'VERIFIED_VALID');

    const renewRes = await fetch(`${baseUrl}/api/passes/${passJson.pass.pass_number}/renew`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`
      },
      body: JSON.stringify({ days: 30, email })
    });
    assert.equal(renewRes.status, 200);
    console.log('8. Bus pass apply, duplicate guard, verify, renew: PASS');

    // 10. Security, Audit & Chatbot routes
    const sqliRes = await fetch(`${baseUrl}/api/security/test-sqli`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ test_payload: "' OR '1'='1" })
    });
    const sqliJson = await sqliRes.json();
    assert.equal(sqliRes.status, 200);
    assert.equal(sqliJson.unauthorized_records_leaked, 0);

    const auditRes = await fetch(`${baseUrl}/api/system/deduplication-audit`);
    const auditJson = await auditRes.json();
    assert.equal(auditRes.status, 200);
    assert.equal(auditJson.audit_status, 'ZERO_REDUNDANCY_VERIFIED');

    const chatRes = await fetch(`${baseUrl}/api/chatbot/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Show all routes' })
    });
    const chatJson = await chatRes.json();
    assert.equal(chatRes.status, 200);
    assert.equal(chatJson.success, true);
    console.log('9. Security, deduplication audit, and chatbot APIs: PASS');

    console.log('\nALL ASYNC ADAPTER & VERCEL ENTRYPOINT TESTS PASSED!');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await db.close();
    if (fs.existsSync(tempDbPath)) {
      fs.unlinkSync(tempDbPath);
    }
  }
}

runTests().catch((err) => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
