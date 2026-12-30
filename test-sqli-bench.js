/**
 * BUSGO SQL INJECTION SECURITY AUDIT & TEST BENCH VERIFICATION
 *
 * Verifies:
 * 1. Test Bench Endpoint (POST /api/security/test-sqli) with required payloads:
 *    - ' OR '1'='1
 *    - ' OR 1=1 --
 *    - ' UNION SELECT NULL --
 *    - '; DROP TABLE users; --
 * 2. User Authentication (POST /api/auth/login) against SQLi authentication bypass vectors.
 * 3. Bus Search (GET /api/schedules) against source/destination/date SQLi vectors.
 * 4. PNR Retrieval (GET /api/bookings/:pnr & /api/bookings/search) against PNR lookup SQLi vectors.
 * 5. Booking Creation (POST /api/bookings) against payload injection vectors.
 * 6. Audit Logging & Non-Destructive Integrity (users and database tables completely preserved).
 */

const { PassThrough } = require('stream');
const http = require('http');
const { initIsolatedTestDb } = require('./test-helper');

const { app, db, ensureDbReady } = initIsolatedTestDb({ copyExisting: true });

function dispatch(appInstance, options) {
  return new Promise((resolve, reject) => {
    const sock = new PassThrough();
    sock.destroy = () => {};
    sock.remoteAddress = '127.0.0.1';
    sock.encrypted = false;

    const req = new http.IncomingMessage(sock);
    req.method = options.method || 'GET';
    req.url = options.url || '/';
    req.headers = Object.assign({
      'host': 'localhost:5000',
      'user-agent': 'SqlTestBench/1.0',
      'accept': 'application/json'
    }, options.headers || {});

    if (options.body) {
      const bodyStr = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
      req.headers['content-type'] = 'application/json';
      req.headers['content-length'] = Buffer.byteLength(bodyStr);
      req.push(bodyStr);
    }
    req.push(null);

    const resSock = new PassThrough();
    const res = new http.ServerResponse(req);
    res.assignSocket(resSock);

    let chunks = [];
    resSock.on('data', chunk => chunks.push(chunk));

    res.on('finish', () => {
      const rawData = Buffer.concat(chunks).toString();
      const idx = rawData.indexOf('\r\n\r\n');
      const bodyStr = idx !== -1 ? rawData.slice(idx + 4) : rawData;
      let body = bodyStr;
      try {
        body = JSON.parse(bodyStr);
      } catch (_) {}
      resolve({
        status: res.statusCode,
        headers: res.getHeaders(),
        body
      });
    });

    appInstance.handle(req, res, err => {
      if (err) reject(err);
    });
  });
}

async function runSecurityAudit() {
  console.log('================================================================');
  console.log('🛡️  BUSGO SQL INJECTION SECURITY TEST BENCH & DEFENSE AUDIT');
  console.log('================================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, message, extra) {
    if (condition) {
      console.log(`  ✅ PASS: ${message}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${message}`, extra ? JSON.stringify(extra) : '');
      failed++;
    }
  }

  try {
    await ensureDbReady();
    const initialUserCount = (await db.get('SELECT COUNT(*) as count FROM users')).count;
    console.log(`[PRE-CHECK] Baseline verified active users in database: ${initialUserCount}\n`);

    // ========================================================================
    // SECTION 1: Test Bench Endpoint (/api/security/test-sqli)
    // ========================================================================
    console.log('--- SECTION 1: Dedicated SQLi Security Test Bench (/api/security/test-sqli) ---');

    const requiredPayloads = [
      "' OR '1'='1",
      "' OR 1=1 --",
      "' UNION SELECT NULL --",
      "'; DROP TABLE users; --",
      "' UNION SELECT user_id, email, password_hash, role FROM users --",
      "admin'--",
      "\" OR \"1\"=\"1"
    ];

    for (const payload of requiredPayloads) {
      const res = await dispatch(app, {
        method: 'POST',
        url: '/api/security/test-sqli',
        body: { test_payload: payload }
      });

      assert(res.status === 200, `Test bench returned 200 for payload: ${payload}`);
      assert(res.body.defense_status === 'SECURE_AND_IMMUNE', `Defense marked SECURE_AND_IMMUNE on: ${payload}`);
      assert(res.body.parameterized_isolation === true, `Parameterized isolation verified on: ${payload}`);
      assert(res.body.unauthorized_records_leaked === 0, `0 unauthorized records leaked on: ${payload}`);
      assert(res.body.rows_matched === 0, `Query treated payload as literal string, matched 0 rows on: ${payload}`);
      assert(res.body.is_malicious_pattern_detected === true, `Malicious pattern detected on: ${payload}`);
    }

    // ========================================================================
    // SECTION 2: User Login Endpoint (POST /api/auth/login)
    // ========================================================================
    console.log('\n--- SECTION 2: User Login Authentication SQLi Defense ---');

    const loginAttacks = [
      { name: "Classic ' OR '1'='1", email: "' OR '1'='1", password: "' OR '1'='1" },
      { name: "Tautology ' OR 1=1 --", email: "' OR 1=1 --", password: "Password@123" },
      { name: "UNION injection", email: "' UNION SELECT 1, 'Hacker', 'hacker@busgo.cloud', '9999999999', 'hash', 'admin', 1 --", password: "pwd" },
      { name: "Destructive DROP attempt", email: "'; DROP TABLE users; --", password: "password" },
      { name: "Admin comment-out bypass", email: "admin' --", password: "wrongpassword" }
    ];

    for (const atk of loginAttacks) {
      const res = await dispatch(app, {
        method: 'POST',
        url: '/api/auth/login',
        body: { email: atk.email, password: atk.password }
      });

      assert(res.status === 401, `Login attack [${atk.name}] rejected with HTTP 401 Unauthorized`);
      assert(res.body.success === false, `Login attack [${atk.name}] marked success: false`);
      assert(!res.body.token, `Login attack [${atk.name}] did NOT issue session token`);
      assert(res.body.error === 'Invalid email or password.', `Login attack [${atk.name}] returned generic safe message`);
    }

    // ========================================================================
    // SECTION 3: Bus Search Endpoint (GET /api/schedules)
    // ========================================================================
    console.log('\n--- SECTION 3: Bus Schedules Search SQLi Defense ---');

    // 3a. Injected source_id parameter
    const resSrcSqli = await dispatch(app, {
      method: 'GET',
      url: "/api/schedules?source_id=1%20OR%201=1&travel_date=2028-06-15"
    });
    assert(resSrcSqli.status === 200 && resSrcSqli.body.success === true, 'Search endpoint safely parsed numeric source_id without SQL error');
    // Verify only schedule for source_id 1 is returned, NOT all routes
    if (resSrcSqli.body.data && resSrcSqli.body.data.length > 0) {
      const allSrc1 = resSrcSqli.body.data.every(s => s.source_station_id === 1);
      assert(allSrc1, 'source_id=1 OR 1=1 filtered strictly by station ID 1 without syntax expansion');
    }

    // 3b. String injection in source_id
    const resSrcQuote = await dispatch(app, {
      method: 'GET',
      url: "/api/schedules?source_id=1'%20OR%20'1'='1"
    });
    assert(resSrcQuote.status === 200, "source_id=1' OR '1'='1 handled gracefully without SQL crash");

    // 3c. Injected travel_date parameter
    const resDateSqli = await dispatch(app, {
      method: 'GET',
      url: "/api/schedules?travel_date=2028-06-15'%20UNION%20SELECT%20NULL--"
    });
    assert(resDateSqli.status === 200, "travel_date UNION injection handled gracefully without SQL crash");

    // 3d. Destructive injection in travel_date
    const resDateDrop = await dispatch(app, {
      method: 'GET',
      url: "/api/schedules?travel_date=2028-06-15';%20DROP%20TABLE%20users;--"
    });
    assert(resDateDrop.status === 200, "travel_date DROP TABLE injection safely treated as literal parameter");

    // ========================================================================
    // SECTION 4: PNR Retrieval Endpoint (GET /api/bookings/:pnr)
    // ========================================================================
    console.log('\n--- SECTION 4: PNR Retrieval SQLi Defense ---');

    const pnrAttacks = [
      "PNR-1' OR '1'='1",
      "PNR-1' OR 1=1 --",
      "PNR-1' UNION SELECT NULL --",
      "PNR-1'; DROP TABLE users; --"
    ];

    for (const pnrAtk of pnrAttacks) {
      const res = await dispatch(app, {
        method: 'GET',
        url: `/api/bookings/${encodeURIComponent(pnrAtk)}`
      });

      assert(res.status === 404, `PNR injection [${pnrAtk}] rejected with HTTP 404 Not Found`);
      assert(res.body.success === false, `PNR injection [${pnrAtk}] marked success: false`);
      assert(!res.body.booking, `PNR injection [${pnrAtk}] leaked zero bookings`);
    }

    // Search PNR endpoint using query parameter 'q'
    const resPnrSearch = await dispatch(app, {
      method: 'GET',
      url: `/api/bookings/search?q=${encodeURIComponent("PNR-1' OR '1'='1")}`
    });
    assert(resPnrSearch.status === 200 && resPnrSearch.body.count === 0 && resPnrSearch.body.bookings.length === 0, "GET /api/bookings/search with SQLi PNR safely returned 0 bookings (no leak)");

    // ========================================================================
    // SECTION 5: Booking Creation Endpoint (POST /api/bookings)
    // ========================================================================
    console.log('\n--- SECTION 5: Booking Creation SQLi Defense ---');

    const bookingSqliRes = await dispatch(app, {
      method: 'POST',
      url: '/api/bookings',
      body: {
        schedule_id: "1; DROP TABLE users; --",
        travel_date: "2028-06-15",
        email: "hacker@example.com",
        phone: "9876543210",
        passengers: [
          { seat_number: 1, passenger_name: "Robert'; DROP TABLE users; --", age: 30, gender: "Male" }
        ]
      }
    });
    // Schedule ID parseInt turns "1; DROP TABLE users; --" into 1, or passenger name is safely bound
    assert(bookingSqliRes.status === 200 || bookingSqliRes.status === 400 || bookingSqliRes.status === 409,
      'Booking creation with injected fields handled safely by prepared statements');

    // ========================================================================
    // SECTION 6: Non-Destructive Integrity & Audit Log Verification
    // ========================================================================
    console.log('\n--- SECTION 6: Database Integrity & Audit Verification ---');

    // Verify users table exists and row count is not reduced
    const finalUserCount = (await db.get('SELECT COUNT(*) as count FROM users')).count;
    assert(finalUserCount >= initialUserCount, `Users table intact: ${finalUserCount} users present (initial: ${initialUserCount})`);

    // Verify all core tables remain intact
    const tables = ['users', 'bookings', 'booking_passengers', 'routes', 'stations', 'schedules', 'bus_passes', 'audit_logs'];
    for (const tbl of tables) {
      const checkTbl = await db.get(`SELECT name FROM sqlite_master WHERE type='table' AND name=?`, [tbl]);
      assert(Boolean(checkTbl), `Table [${tbl}] exists and was NOT dropped or damaged`);
    }

    // Verify security events were recorded in audit_logs
    const auditCount = (await db.get("SELECT COUNT(*) as count FROM audit_logs WHERE event_type = 'SQLI_VERIFICATION_TEST'")).count;
    assert(auditCount >= requiredPayloads.length, `Security audit log recorded ${auditCount} SQLi test events`);

    const blockedCount = (await db.get("SELECT COUNT(*) as count FROM audit_logs WHERE is_sqli_blocked = 1")).count;
    assert(blockedCount > 0, `Audit log tracks ${blockedCount} neutralized malicious SQL injection patterns`);

    // Public security status endpoint
    const statusRes = await dispatch(app, { method: 'GET', url: '/api/security/status' });
    assert(statusRes.status === 200, 'GET /api/security/status returns HTTP 200');
    assert(statusRes.body.status === 'HARDENED_AND_VERIFIED', 'Security status confirms HARDENED_AND_VERIFIED');
    assert(statusRes.body.protections.sql_injection_defense.ast_syntax_isolation === true, 'AST syntax isolation verified active');

    console.log('\n================================================================');
    console.log(`🎯 SQL INJECTION DEFENSE TOTAL: ${passed} PASSED, ${failed} FAILED`);
    console.log('================================================================\n');

  } catch (err) {
    console.error('[FATAL ERROR IN SECURITY SUITE]', err);
    failed++;
  } finally {
    await db.close();
    process.exit(failed > 0 ? 1 : 0);
  }
}

runSecurityAudit();
