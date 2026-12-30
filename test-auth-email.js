/**
 * BUSGO - EMAIL & PASSWORD AUTHENTICATION (EMAIL VERIFICATION DISABLED)
 *
 * Verifies:
 * 1. Email signup works without requiring email verification (immediate active user, token issued).
 * 2. Immediate email & password login works without clicking any verification link.
 * 3. Pre-existing unverified users in DB (is_verified = 0) can log in immediately without 403 blocks.
 * 4. Error message "Your account is unverified. Please check your email for the verification link before logging in." is REMOVED.
 * 5. "Resend Verification Link" button is REMOVED.
 * 6. Invalid password is rejected (HTTP 401 Unauthorized; constant-time dummy bcrypt compare).
 * 7. Duplicate email registration is rejected (HTTP 409 Conflict).
 * 8. Passwords are securely hashed with bcrypt (salt rounds = 10, never plaintext).
 * 9. Forgot Password functionality works independently.
 * 10. Google OAuth remains safely paused.
 * 11. Existing application features (stations, routes, schedules, multi-seat booking, passes, chatbot) remain operational.
 */

const bcrypt = require('bcryptjs');
const { PassThrough } = require('stream');
const http = require('http');
const fs = require('fs');
const { initIsolatedTestDb } = require('./test-helper');

const { app, db, ensureDbReady } = initIsolatedTestDb({ copyExisting: false });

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
      'user-agent': 'TestRunner/1.0',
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

async function runAuthVerification() {
  console.log('================================================================');
  console.log('🔓 BUSGO AUTHENTICATION SUITE: EMAIL VERIFICATION DISABLED VERIFICATION');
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
    const timestamp = Date.now();
    const testEmail = `instant.traveler.${timestamp}@busgo.cloud`;
    const testPassword = 'Password@2026!';
    const testName = 'Pooja Kulkarni';

    // ------------------------------------------------------------------------
    // TEST 1: Email Signup without Mandatory Email Verification
    // ------------------------------------------------------------------------
    console.log('--- TEST 1: Email Signup (No Mandatory Email Verification) ---');
    const signupRes = await dispatch(app, {
      method: 'POST',
      url: '/api/auth/register',
      body: {
        name: testName,
        email: testEmail,
        password: testPassword
      }
    });

    assert(signupRes.status === 200, 'Signup endpoint returns HTTP 200 OK', signupRes);
    assert(signupRes.body && signupRes.body.success === true, 'Signup response indicates success');
    assert(signupRes.body.requires_verification === false, 'Signup requires_verification is FALSE');
    assert(Boolean(signupRes.body.token && signupRes.body.token.length > 20), 'Session token issued immediately on signup');
    assert(signupRes.body.user && signupRes.body.user.is_verified === 1, 'Newly registered user is_verified = 1');

    // Verify user in SQLite database
    const dbUser = await db.get('SELECT user_id, name, email, phone, password_hash, is_verified FROM users WHERE LOWER(email) = ?', [testEmail]);
    assert(Boolean(dbUser), 'User record persisted in SQLite users table');
    assert(dbUser && dbUser.is_verified === 1, 'User record in DB is immediately active (is_verified = 1)');

    // ------------------------------------------------------------------------
    // TEST 2: Passwords are Securely Hashed (bcrypt)
    // ------------------------------------------------------------------------
    console.log('\n--- TEST 2: Passwords are Securely Hashed (bcrypt) ---');
    assert(dbUser.password_hash !== testPassword, 'Password is NOT stored in plaintext');
    assert(dbUser.password_hash.startsWith('$2a$') || dbUser.password_hash.startsWith('$2b$'), 'Password stored as bcrypt salt+hash format');
    assert(bcrypt.compareSync(testPassword, dbUser.password_hash), 'Bcrypt hash correctly validates password');

    // ------------------------------------------------------------------------
    // TEST 3: Immediate Email & Password Login without Verification Link
    // ------------------------------------------------------------------------
    console.log('\n--- TEST 3: Immediate Email & Password Login (No Verification Click) ---');
    const loginRes = await dispatch(app, {
      method: 'POST',
      url: '/api/auth/login',
      body: {
        email: testEmail,
        password: testPassword
      }
    });

    assert(loginRes.status === 200, 'Immediate login returns HTTP 200 OK without clicking any link', loginRes);
    assert(loginRes.body.success === true, 'Login marked success: true');
    assert(Boolean(loginRes.body.token && loginRes.body.token.length > 20), 'Session token generated for login');
    assert(loginRes.body.user && loginRes.body.user.email === testEmail, 'Logged in user identity returned');

    // ------------------------------------------------------------------------
    // TEST 4: Pre-Existing Unverified Users (is_verified = 0) Can Log In Immediately
    // ------------------------------------------------------------------------
    console.log('\n--- TEST 4: Existing Unverified Accounts Can Log In Immediately ---');
    const unverifiedLegacyEmail = `legacy.unverified.${Date.now()}@busgo.cloud`;
    const legacyPass = 'LegacyPassword@123';
    const legacyHash = bcrypt.hashSync(legacyPass, 10);
    await db.run("INSERT INTO users (name, email, phone, password_hash, is_verified, role) VALUES (?, ?, ?, ?, 0, 'passenger')",
      ['Legacy Unverified User', unverifiedLegacyEmail, '98' + String(Date.now()).slice(-8), legacyHash]);

    const legacyLoginRes = await dispatch(app, {
      method: 'POST',
      url: '/api/auth/login',
      body: {
        email: unverifiedLegacyEmail,
        password: legacyPass
      }
    });

    assert(legacyLoginRes.status === 200, 'Legacy unverified user can log in with HTTP 200 OK (NOT blocked with 403)', legacyLoginRes);
    assert(legacyLoginRes.body.success === true, 'Legacy unverified user login succeeded');
    assert(!JSON.stringify(legacyLoginRes.body).includes('Your account is unverified'), 'Unverified warning message NOT returned');

    // Verify DB updated to active
    const dbLegacyUser = await db.get('SELECT is_verified FROM users WHERE LOWER(email) = ?', [unverifiedLegacyEmail]);
    assert(dbLegacyUser && dbLegacyUser.is_verified === 1, 'Legacy unverified user automatically activated in DB upon login');

    // ------------------------------------------------------------------------
    // TEST 5: Verify Specific Unverified Message & Resend Button are Removed
    // ------------------------------------------------------------------------
    console.log('\n--- TEST 5: Removal of Unverified Block Message & Resend Button ---');
    const appJs = fs.readFileSync('app.js', 'utf8');
    const indexHtml = fs.readFileSync('index.html', 'utf8');
    const serverJs = fs.readFileSync('server.js', 'utf8');

    // 5a. Check message is removed from login endpoint
    assert(!serverJs.includes('LOGIN_BLOCKED_UNVERIFIED'), 'server.js no longer contains LOGIN_BLOCKED_UNVERIFIED audit blocker');
    assert(!serverJs.includes('Your account is unverified. Please check your email for the verification link before logging in.'), 'server.js no longer contains the unverified error message');

    // 5b. Check "Resend Verification Link" button is removed from app.js login flow
    assert(!appJs.includes('Resend Verification Link'), 'app.js no longer injects "Resend Verification Link" button in login alert');
    assert(!indexHtml.includes('id="btn-resend-verification"'), 'index.html no longer has #btn-resend-verification button');
    assert(!indexHtml.includes('Create Account &amp; Send Verification'), 'index.html button changed from Send Verification to Create Account');

    // ------------------------------------------------------------------------
    // TEST 6: Invalid Credentials & Duplicate Email Defenses
    // ------------------------------------------------------------------------
    console.log('\n--- TEST 6: Invalid Password Rejection & Duplicate Email Defense ---');

    // 6a. Invalid password rejected
    const badPassRes = await dispatch(app, {
      method: 'POST',
      url: '/api/auth/login',
      body: {
        email: testEmail,
        password: 'WrongPassword123!'
      }
    });
    assert(badPassRes.status === 401, 'Invalid password rejected with HTTP 401 Unauthorized');
    assert(badPassRes.body.error === 'Invalid email or password.', 'Generic error prevents account enumeration');

    // 6b. Duplicate email rejected
    const dupRes = await dispatch(app, {
      method: 'POST',
      url: '/api/auth/register',
      body: {
        name: 'Duplicate Traveler',
        email: testEmail,
        password: 'SomeOtherPassword123!'
      }
    });
    assert(dupRes.status === 409, 'Duplicate email registration rejected with HTTP 409 Conflict');

    // ------------------------------------------------------------------------
    // TEST 7: Forgot Password Functionality Works Independently
    // ------------------------------------------------------------------------
    console.log('\n--- TEST 7: Forgot Password Functionality Preservation ---');
    const forgotRes = await dispatch(app, {
      method: 'POST',
      url: '/api/auth/forgot-password',
      body: { email: testEmail }
    });
    assert(forgotRes.status === 200, 'Forgot password request succeeds with HTTP 200 OK');
    assert(forgotRes.body.success === true, 'Forgot password response indicates success');

    // Check reset token was created in DB
    const userWithReset = await db.get('SELECT reset_token FROM users WHERE LOWER(email) = ?', [testEmail]);
    assert(Boolean(userWithReset && userWithReset.reset_token), 'Password reset token generated in database');

    // Reset password using token
    const newPassword = 'NewFreshPassword@2026!';
    const resetRes = await dispatch(app, {
      method: 'POST',
      url: '/api/auth/reset-password',
      body: {
        token: userWithReset.reset_token,
        password: newPassword,
        confirm_password: newPassword
      }
    });
    assert(resetRes.status === 200 && resetRes.body.success === true, 'Password reset succeeded');

    // Verify login with new password
    const newLoginRes = await dispatch(app, {
      method: 'POST',
      url: '/api/auth/login',
      body: {
        email: testEmail,
        password: newPassword
      }
    });
    assert(newLoginRes.status === 200 && newLoginRes.body.success === true, 'Can log in immediately with newly reset password');

    // ------------------------------------------------------------------------
    // TEST 8: Google OAuth Remains Safely Disabled
    // ------------------------------------------------------------------------
    console.log('\n--- TEST 8: Google OAuth Remains Paused ---');
    const gConfig = await dispatch(app, { method: 'GET', url: '/api/auth/google/config' });
    assert(gConfig.body.temporarily_disabled === true, 'Google OAuth remains temporarily disabled');

    const gInit = await dispatch(app, { method: 'GET', url: '/api/auth/google' });
    assert(gInit.status === 302 && !gInit.headers.location.includes('accounts.google.com'), 'GET /api/auth/google does not redirect to Google');

    // ------------------------------------------------------------------------
    // TEST 9: Existing Features Operational
    // ------------------------------------------------------------------------
    console.log('\n--- TEST 9: Existing Core Systems Operational ---');
    const stationsRes = await dispatch(app, { method: 'GET', url: '/api/stations' });
    assert(stationsRes.status === 200 && stationsRes.body.data.length >= 7, 'Stations API functional');

    const routesRes = await dispatch(app, { method: 'GET', url: '/api/routes' });
    assert(routesRes.status === 200 && routesRes.body.data.length >= 5, 'Routes API functional');

    const randTravelDate = `2035-${String(Math.floor(1 + Math.random() * 12)).padStart(2, '0')}-${String(Math.floor(1 + Math.random() * 28)).padStart(2, '0')}`;
    const bookingRes = await dispatch(app, {
      method: 'POST',
      url: '/api/bookings',
      body: {
        schedule_id: 1,
        travel_date: randTravelDate,
        email: `preserved.${Date.now()}@busgo.cloud`,
        phone: '98' + String(Date.now()).slice(-8),
        fare_paid: 760,
        passengers: [
          { seat_number: 7, passenger_name: 'Ananya Roy', age: 24, gender: 'Female' },
          { seat_number: 8, passenger_name: 'Suresh Roy', age: 29, gender: 'Male' }
        ]
      }
    });
    assert(bookingRes.status === 200 && bookingRes.body.booking.total_seats === 2, 'Multi-seat booking functional');

    const aiRes = await dispatch(app, {
      method: 'POST',
      url: '/api/ai-chat',
      body: { message: 'What bus options are available?' }
    });
    assert(aiRes.status === 200 && aiRes.body.reply, 'AI Chatbot operational');

    console.log('\n================================================================');
    console.log(`🎯 TOTAL AUTH VERIFICATION: ${passed} PASSED, ${failed} FAILED`);
    console.log('================================================================\n');

  } catch (err) {
    console.error('[FATAL ERROR IN TEST SUITE]', err);
    failed++;
  } finally {
    await db.close();
    process.exit(failed > 0 ? 1 : 0);
  }
}

runAuthVerification();
