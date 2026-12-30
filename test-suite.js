/**
 * BusGo Comprehensive Backend, Database, Phase 3 Redundancy & Phase 4 Security Test Suite
 * Tests:
 * 1. REST APIs (Stations, Routes, Schedules, Seats, Live Stats)
 * 2. 3NF Data Normalization & Partial Unique Indexes
 * 3. Safe Transactions (BEGIN IMMEDIATE) & Concurrency Race Condition Defense
 * 4. Phase 4 SQL Injection Security across all query entrypoints
 * 5. Phase 4 Password Protection with bcrypt (10 rounds salting, irreversible)
 * 6. Phase 4 Stateful Cryptographic Session Tokens & Authentication
 * 7. Phase 4 AES-256-GCM Sensitive Data Encryption at Rest & Masked Retrieval
 * 8. Phase 4 Access Control & IDOR Defense (Booking Cancellation Authorization)
 * 9. Phase 4 Database Error Sanitization & Security Posture Status
 */
require('dotenv').config();
const { db } = require('./database/db');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');

(async () => {
  const assert = (cond, msg) => { 
    if (!cond) {
      console.error(`❌ FAILED: ${msg}`);
      throw new Error(msg);
    }
  };
  
  console.log('--- Starting BusGo Phase 4 Security & Backend Verification Suite ---');

  // 1. Live Stats
  const statsRes = await fetch('http://localhost:5000/api/stats');
  const stats = await statsRes.json();
  console.log('1. Stats API:', stats.data);
  assert(stats.success && stats.data.citiesConnected >= 5, 'Stats API failed');

  // 2. Next bus dynamic departure
  const nextBus = await (await fetch('http://localhost:5000/api/next-bus')).json();
  console.log('2. Next Bus:', `${nextBus.data.source_city} ➔ ${nextBus.data.destination_city} at ${nextBus.data.departure_time}`);
  assert(nextBus.success && nextBus.data.stops, 'Next Bus API failed');

  // 3. Stations Registry
  const stations = await (await fetch('http://localhost:5000/api/stations')).json();
  console.log(`3. Stations API: Retrieved ${stations.data.length} canonical stations`);
  assert(stations.success && stations.data.length >= 7, 'Stations API failed');

  // 4. Routes
  const routes = await (await fetch('http://localhost:5000/api/routes')).json();
  console.log(`4. Routes API: Retrieved ${routes.data.length} routes`);
  assert(routes.success && routes.data.length >= 5, 'Routes API failed');

  // 5. Detailed Route with Stops (GET /api/routes/:id)
  const routeDetail = await (await fetch('http://localhost:5000/api/routes/1')).json();
  console.log('5. Route 1 Details:', `${routeDetail.data.source_city} ➔ ${routeDetail.data.destination_city}, Stops: ${routeDetail.data.intermediate_stops.length}`);
  assert(routeDetail.success && routeDetail.data.intermediate_stops.length > 0, 'Route details API failed');

  // 6. Schedules Search
  const travelDate = `2026-12-${String(10 + Math.floor(Math.random() * 18)).padStart(2, '0')}`;
  const schedulesRes = await (await fetch(`http://localhost:5000/api/schedules?travel_date=${travelDate}`)).json();
  console.log(`6. Schedules Search: Found ${schedulesRes.count} schedules for date ${travelDate}`);
  assert(schedulesRes.success && schedulesRes.count > 0, 'Schedules API failed');

  // 7. Schedule Seat Map (GET /api/schedules/:id/seats)
  const schId = schedulesRes.data[0].schedule_id;
  const seatsRes = await (await fetch(`http://localhost:5000/api/schedules/${schId}/seats?travel_date=${travelDate}`)).json();
  console.log('7. Schedule Seats API:', `Total: ${seatsRes.data.total_seats}, Available: ${seatsRes.data.available_seats_count}`);
  assert(seatsRes.success && seatsRes.data.total_seats > 0, 'Schedule seats API failed');

  // Find an available seat
  const bookedSet = new Set(seatsRes.data.booked_seats);
  let seatToBook = 1;
  while (bookedSet.has(seatToBook)) seatToBook++;

  // 8. Booking Validation: Invalid Email Rejection (400)
  const badEmailRes = await fetch('http://localhost:5000/api/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      schedule_id: schId,
      travel_date: travelDate,
      seat_number: seatToBook,
      passenger_name: 'Test Person',
      email: 'not-an-email',
      phone: '9876543210'
    })
  });
  const badEmailData = await badEmailRes.json();
  console.log('8. Validation Test (Bad Email):', badEmailData.error);
  assert(badEmailRes.status === 400 && !badEmailData.success, 'Validation should reject bad email');

  // 9. Booking Validation: Invalid Phone Rejection (400)
  const badPhoneRes = await fetch('http://localhost:5000/api/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      schedule_id: schId,
      travel_date: travelDate,
      seat_number: seatToBook,
      passenger_name: 'Test Person',
      email: 'valid@example.com',
      phone: '123'
    })
  });
  const badPhoneData = await badPhoneRes.json();
  console.log('9. Validation Test (Bad Phone):', badPhoneData.error);
  assert(badPhoneRes.status === 400 && !badPhoneData.success, 'Validation should reject short phone');

  // 10. Valid Real Booking (POST /api/bookings)
  const testEmail = `rahul.test.${Date.now()}@busgo.cloud`;
  const testPhone = `98${Math.floor(10000000 + Math.random() * 90000000)}`;
  const bookingRes = await (await fetch('http://localhost:5000/api/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      schedule_id: schId,
      travel_date: travelDate,
      seat_number: seatToBook,
      passenger_name: 'Rahul Sharma',
      email: testEmail,
      phone: testPhone
    })
  })).json();
  console.log('10. Valid Booking Created:', bookingRes.booking.pnr, `Seat ${bookingRes.booking.seat_number}`);
  assert(bookingRes.success && bookingRes.booking.pnr.startsWith('PNR-'), 'Booking creation failed');

  // 11. Duplicate Booking Rejection (409 Conflict)
  const dupBookingRes = await fetch('http://localhost:5000/api/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      schedule_id: schId,
      travel_date: travelDate,
      seat_number: seatToBook,
      passenger_name: 'Duplicate Attempter',
      email: 'dup@example.com',
      phone: '9876543219'
    })
  });
  const dupData = await dupBookingRes.json();
  console.log('11. Duplicate Seat Rejection (409):', dupData.error);
  assert(dupBookingRes.status === 409 && !dupData.success, 'Duplicate seat booking was not prevented!');

  // 12. Retrieve Booking by PNR (GET /api/bookings/:pnr)
  const getBooking = await (await fetch(`http://localhost:5000/api/bookings/${bookingRes.booking.pnr}`)).json();
  console.log('12. Booking Retrieved by PNR:', getBooking.booking.pnr, getBooking.booking.booking_status);
  assert(getBooking.success && getBooking.booking.pnr === bookingRes.booking.pnr, 'Get booking failed');

  // 13. Phase 4 Access Control: Unauthorized Cancellation Attempt (403 Forbidden)
  const unauthCancelRes = await fetch(`http://localhost:5000/api/bookings/${bookingRes.booking.pnr}/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'attacker@evil.com' })
  });
  const unauthCancelData = await unauthCancelRes.json();
  console.log('13. Access Control (Unauthorized Cancel Blocked - 403):', unauthCancelData.error);
  assert(unauthCancelRes.status === 403 && !unauthCancelData.success, 'Access control failed to block unauthorized cancellation!');
  console.log('    ✓ IDOR Access Control: Rejected unauthorized ticket cancellation without identity verification.');

  // 14. Authorized Booking Cancellation (POST /api/bookings/:pnr/cancel with owner email)
  const authCancelRes = await (await fetch(`http://localhost:5000/api/bookings/${bookingRes.booking.pnr}/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: testEmail })
  })).json();
  console.log('14. Authorized Booking Cancelled:', authCancelRes.message);
  assert(authCancelRes.success && authCancelRes.cancelled_booking.status === 'CANCELLED', 'Authorized cancellation failed');

  // Verify seat was freed up in seat inventory
  const seatsAfterCancel = await (await fetch(`http://localhost:5000/api/schedules/${schId}/seats?travel_date=${travelDate}`)).json();
  assert(!seatsAfterCancel.data.booked_seats.includes(seatToBook), 'Cancelled seat was not released!');
  console.log('    ✓ Verified seat was immediately freed in seat inventory.');

  // 15. Phase 3 Re-booking of Cancelled Seat (Partial Unique Index verification)
  const rebookRes = await (await fetch('http://localhost:5000/api/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      schedule_id: schId,
      travel_date: travelDate,
      seat_number: seatToBook,
      passenger_name: 'Amit Deshmukh',
      email: `amit.${Date.now()}@busgo.cloud`,
      phone: `99${Math.floor(10000000 + Math.random() * 90000000)}`
    })
  })).json();
  console.log('15. Re-booking Freed Seat:', rebookRes.booking?.pnr, `Seat ${rebookRes.booking?.seat_number}`);
  assert(rebookRes.success && rebookRes.booking.seat_number === seatToBook, 'Freed seat could not be re-booked!');
  console.log('    ✓ Partial unique index allows re-booking cancelled seat without constraint collisions.');

  // 16. Phase 3 Concurrency & Simultaneous Booking Race Condition Defense
  let seatForRace = seatToBook + 1;
  while (bookedSet.has(seatForRace) || seatForRace === seatToBook) seatForRace++;

  console.log(`16. Testing Concurrent Simultaneous Bookings for Seat ${seatForRace}...`);
  const reqA = fetch('http://localhost:5000/api/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      schedule_id: schId,
      travel_date: travelDate,
      seat_number: seatForRace,
      passenger_name: 'Simultaneous Client Alpha',
      email: `client.alpha.${Date.now()}@example.com`,
      phone: '9811223344'
    })
  });
  const reqB = fetch('http://localhost:5000/api/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      schedule_id: schId,
      travel_date: travelDate,
      seat_number: seatForRace,
      passenger_name: 'Simultaneous Client Beta',
      email: `client.beta.${Date.now()}@example.com`,
      phone: '9855667788'
    })
  });

  const [raceResA, raceResB] = await Promise.all([reqA, reqB]);
  const raceStatuses = [raceResA.status, raceResB.status].sort();
  console.log(`    Concurrent Results: HTTP ${raceResA.status} and HTTP ${raceResB.status}`);
  assert(raceStatuses[0] === 200 && raceStatuses[1] === 409, 'Concurrent race condition defense failed!');
  console.log('    ✓ BEGIN IMMEDIATE safe transaction serialized simultaneous requests: zero double-booking.');

  // 17. User Profile Account (GET /api/users/:identifier)
  const userAccount = await (await fetch(`http://localhost:5000/api/users/${encodeURIComponent(testEmail)}`)).json();
  console.log('17. User Profile API:', userAccount.user.email, `User ID: ${userAccount.user.user_id}`);
  assert(userAccount.success && userAccount.user.email.toLowerCase() === testEmail.toLowerCase(), 'User profile retrieval failed');
  assert(userAccount.user.password_hash === undefined, 'Security leak: password_hash exposed in user profile API!');
  console.log('    ✓ Verified sensitive password_hash is strictly excluded from public user profile responses.');

  // 18. Phase 4 Password Protection: User Registration with bcrypt & Email Verification
  const authUserEmail = `secure.user.${Date.now()}@busgo.cloud`;
  const authUserPhone = `99${Math.floor(10000000 + Math.random() * 90000000)}`;
  const rawPassword = 'SuperSecretPassword@2026';
  const registerRes = await (await fetch('http://localhost:5000/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Security Tester',
      email: authUserEmail,
      phone: authUserPhone,
      password: rawPassword,
      confirm_password: rawPassword
    })
  })).json();
  console.log('18. Password Registration API:', registerRes.message);
  assert(registerRes.success && registerRes.requires_verification && registerRes.user.password_hash === undefined, 'Auth registration failed');

  // Verify in raw database that password is stored as bcrypt hash and NOT plaintext
  const rawUserDb = db.prepare('SELECT user_id, password_hash, is_verified, verification_token FROM users WHERE email = ?').all(authUserEmail)[0];
  console.log('    ✓ Raw Database password_hash:', rawUserDb.password_hash.slice(0, 29) + '...');
  assert(rawUserDb.password_hash.startsWith('$2a$10$') || rawUserDb.password_hash.startsWith('$2b$10$'), 'Password was NOT hashed with bcrypt!');
  assert(rawUserDb.password_hash !== rawPassword, 'Critical vulnerability: Password stored in plaintext!');
  assert(bcrypt.compareSync(rawPassword, rawUserDb.password_hash), 'Bcrypt hash failed to verify original password!');
  assert(rawUserDb.is_verified === 0, 'New registration must be unverified');

  // Verify that login is blocked for unverified accounts
  const unverifiedLoginAttempt = await fetch('http://localhost:5000/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: authUserEmail, password: rawPassword })
  });
  assert(unverifiedLoginAttempt.status === 403, 'Unverified account login must be blocked with HTTP 403');
  console.log('    ✓ Unverified account gate: Login blocked with HTTP 403 Forbidden.');

  // Verify email using single-use verification token
  const verifyEmailRes = await (await fetch('http://localhost:5000/api/auth/verify-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: rawUserDb.verification_token })
  })).json();
  assert(verifyEmailRes.success && verifyEmailRes.user.is_verified === 1, 'Email verification failed');
  console.log('    ✓ Email verification succeeded: Account activated.');

  // 19. Phase 4 Login Authentication: Valid credentials
  const loginRes = await (await fetch('http://localhost:5000/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: authUserEmail,
      password: rawPassword
    })
  })).json();
  console.log('19. Login API (Valid Credentials):', loginRes.message, `Role: ${loginRes.user.role}`);
  assert(loginRes.success && loginRes.token, 'Login failed with valid credentials');

  // 20. Phase 4 Login Authentication: Invalid credentials (401 Unauthorized)
  const badLoginRes = await fetch('http://localhost:5000/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: authUserEmail,
      password: 'WrongPassword123'
    })
  });
  const badLoginData = await badLoginRes.json();
  console.log('20. Login API (Invalid Credentials - 401):', badLoginData.error);
  assert(badLoginRes.status === 401 && !badLoginData.success, 'Invalid login was not rejected with 401!');

  // 21. Phase 4 Protected Session Profile (GET /api/auth/me)
  const meRes = await (await fetch('http://localhost:5000/api/auth/me', {
    headers: { 'Authorization': `Bearer ${loginRes.token}` }
  })).json();
  console.log('21. Authenticated Session (GET /api/auth/me):', meRes.user.email, `User ID: ${meRes.user.user_id}`);
  assert(meRes.success && meRes.user.email === authUserEmail, 'Authenticated session lookup failed');

  // 22. Phase 4 Session Rejection Without Token (401 Unauthorized)
  const unauthMeRes = await fetch('http://localhost:5000/api/auth/me');
  assert(unauthMeRes.status === 401, 'Protected /api/auth/me allowed unauthenticated request!');
  console.log('    ✓ Verified protected endpoints reject requests lacking valid bearer session token.');

  // 23. Cloud Bus Pass Application with Phase 4 AES-256-GCM Encryption
  const passEmail = `priya.${Date.now()}@university.edu`;
  const passPhone = `97${Math.floor(10000000 + Math.random() * 90000000)}`;
  const rawSensitiveIdProof = 'AADHAAR-8941-5523-9912';

  const passRes = await (await fetch('http://localhost:5000/api/passes/apply', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Priya Kulkarni',
      email: passEmail,
      phone: passPhone,
      pass_type: 'STUDENT_MONTHLY',
      id_proof_ref: rawSensitiveIdProof
    })
  })).json();
  console.log('23. Cloud Bus Pass Created:', passRes.pass.pass_number, `Masked Proof: ${passRes.pass.id_proof_masked}`);
  assert(passRes.success && passRes.pass.pass_number.startsWith('BP-2026-'), 'Pass application failed');
  assert(passRes.pass.id_proof_masked !== rawSensitiveIdProof, 'Sensitive ID proof returned unmasked!');

  // 24. Phase 4 AES-256-GCM Storage at Rest Verification
  const passDbRow = db.prepare('SELECT id_proof_ref FROM bus_passes WHERE pass_number = ?').all(passRes.pass.pass_number)[0];
  console.log('24. Raw Database id_proof_ref at Rest:', passDbRow.id_proof_ref.slice(0, 36) + '...');
  assert(passDbRow.id_proof_ref.startsWith('enc:'), 'Sensitive ID proof is NOT encrypted at rest in SQLite database!');
  assert(passDbRow.id_proof_ref !== rawSensitiveIdProof, 'Critical vulnerability: Raw sensitive ID stored in plaintext!');

  // Verify AES-256-GCM Decryption with master key recovers exact original plaintext
  const parts = passDbRow.id_proof_ref.split(':');
  const iv = Buffer.from(parts[1], 'hex');
  const authTag = Buffer.from(parts[2], 'hex');
  const ciphertext = parts[3];
  const decipher = crypto.createDecipheriv('aes-256-gcm', Buffer.from(process.env.BUSGO_ENCRYPTION_KEY, 'hex'), iv);
  decipher.setAuthTag(authTag);
  let recovered = decipher.update(ciphertext, 'hex', 'utf8');
  recovered += decipher.final('utf8');
  console.log('    ✓ Recovered Decrypted ID Proof:', recovered);
  assert(recovered === rawSensitiveIdProof, 'AES-256-GCM decryption failed to recover original data!');

  // 25. Pass Retrieval Masked Verification (GET /api/passes/:passNumber)
  const getPass = await (await fetch(`http://localhost:5000/api/passes/${passRes.pass.pass_number}`)).json();
  console.log('25. Pass Query API (Public):', getPass.pass.pass_number, `Masked: ${getPass.pass.id_proof_ref}`);
  assert(getPass.pass.id_proof_ref.includes('****') && getPass.pass.id_proof_ref.endsWith('9912'), 'Sensitive ID was not masked on retrieval!');

  // 26. Pass Cryptographic Verification (GET /api/passes/verify/:token)
  const verifyRes = await (await fetch(`http://localhost:5000/api/passes/verify/${passRes.pass.pass_number}`)).json();
  console.log('26. Cryptographic Pass Verification:', verifyRes.verification_status, `HMAC Valid: ${verifyRes.cryptographic_signature_valid}`);
  assert(verifyRes.success && verifyRes.cryptographic_signature_valid && verifyRes.verification_status === 'VERIFIED_VALID', 'Pass cryptographic verification failed');

  // 27. Instant Pass Renewal (POST /api/passes/:passNumber/renew)
  const renewRes = await (await fetch(`http://localhost:5000/api/passes/${passRes.pass.pass_number}/renew`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: passEmail, days: 30 })
  })).json();
  console.log('27. Pass Renewal API:', renewRes.message);
  assert(renewRes.success && renewRes.new_valid_until > passRes.pass.valid_until, 'Pass renewal failed');

  // 28. Phase 3 3NF Redundancy Metrics
  const metrics = await (await fetch('http://localhost:5000/api/system/redundancy-metrics')).json();
  console.log('28. 3NF Redundancy Metrics:', `Savings: ${metrics.redundancyReduction.byteSavingsPercentage}%`);
  assert(metrics.success && metrics.redundancyReduction.byteSavingsPercentage > 75, 'Redundancy metrics failed');

  // 29. Phase 3 Deduplication Audit Engine (GET /api/system/deduplication-audit)
  const auditRes = await (await fetch('http://localhost:5000/api/system/deduplication-audit')).json();
  console.log('29. Deduplication Audit Engine:', auditRes.audit_status, `Anomalies: ${auditRes.total_duplicate_anomalies_detected}`);
  assert(auditRes.success && auditRes.audit_status === 'ZERO_REDUNDANCY_VERIFIED' && auditRes.total_duplicate_anomalies_detected === 0, 'Deduplication audit detected anomalies!');

  // 30. Phase 4 SQL Injection Parameterized Isolation Tests (Multiple Attack Vectors)
  const sqliPayloads = [
    "' OR '1'='1",
    "1; DROP TABLE bookings; --",
    "' UNION SELECT 1,2,3,4,5,6,7,8,9,10 --",
    "admin'--",
    "' OR 1=1; --"
  ];

  for (const p of sqliPayloads) {
    const sqliRes = await (await fetch('http://localhost:5000/api/security/test-sqli', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ test_payload: p })
    })).json();
    assert(sqliRes.defense_status === 'SECURE_AND_IMMUNE' && sqliRes.unauthorized_records_leaked === 0, `SQLi test failed on payload: ${p}`);
  }
  console.log(`30. SQL Injection Immunity Test: All ${sqliPayloads.length} malicious injection payloads neutralized with zero leaks.`);

  // 31. Phase 4 SQL Injection on API Endpoints (Direct Attack Verification)
  // Attack against schedules endpoint
  const sqliScheduleRes = await (await fetch("http://localhost:5000/api/schedules?source_id=1%20OR%201=1")).json();
  assert(sqliScheduleRes.success, 'Schedule endpoint crashed under SQLi string injection');

  // Attack against booking PNR endpoint
  const sqliPnrRes = await fetch("http://localhost:5000/api/bookings/PNR-1' OR '1'='1");
  assert(sqliPnrRes.status === 404, 'SQLi PNR injection leaked records instead of 404!');

  // Attack against login endpoint
  const sqliLoginRes = await fetch('http://localhost:5000/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: "admin' OR '1'='1", password: "' OR '1'='1" })
  });
  assert(sqliLoginRes.status === 401, 'SQLi login attack bypassed authentication!');
  console.log('31. Endpoint SQLi Immunity: Injections against schedules, PNRs, and login strictly neutralized.');

  // 32. Phase 4 Security Status Endpoint (GET /api/security/status)
  const secStatusRes = await (await fetch('http://localhost:5000/api/security/status')).json();
  console.log('32. Security Posture API:', secStatusRes.status, `Encrypted Records: ${secStatusRes.protections.sensitive_data_encryption.encrypted_records_at_rest}`);
  assert(secStatusRes.success && secStatusRes.status === 'HARDENED_AND_VERIFIED', 'Security posture endpoint verification failed');

  // 33. AI Chatbot live DB Query
  const aiRes = await (await fetch('http://localhost:5000/api/chatbot/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'When is the next bus from Pune to Mumbai?' })
  })).json();
  console.log('33. AI Chatbot Reply received');
  assert(aiRes.success && aiRes.reply.length > 20, 'AI Chatbot query failed');

  /* ==========================================================================
     PHASE 5: REAL BUS BOOKING SYSTEM VERIFICATION TESTS
     ========================================================================== */
  console.log('\n--- Running Phase 5: Real Bus Booking System Verification ---');

  // 34. Server-Side Fare Validation Test (Tampered Fare Rejection)
  const fareTamperRes = await fetch('http://localhost:5000/api/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      schedule_id: 1,
      travel_date: travelDate,
      seat_number: 22,
      passenger_name: 'Fare Tamper Attempter',
      email: 'tamper@test.com',
      phone: '9822334455',
      fare_paid: 1.0 // Maliciously low fare (actual base fare is ₹380)
    })
  });
  const fareTamperData = await fareTamperRes.json();
  console.log('34. Fare Tampering Rejection (HTTP 400):', fareTamperData.error);
  assert(fareTamperRes.status === 400 && !fareTamperData.success, 'Server failed to reject tampered fare!');
  assert(fareTamperData.error.includes('fare validation failed'), 'Error message does not mention fare validation');
  console.log('    ✓ Server-side fare validation: Rejected malicious client price tampering.');

  // 35. Passenger Validation Tests (Short name, Past date, Exceeding seat capacity)
  const shortNameRes = await fetch('http://localhost:5000/api/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      schedule_id: 1,
      travel_date: travelDate,
      seat_number: 22,
      passenger_name: 'X', // Invalid single character name
      email: 'valid@test.com',
      phone: '9822334455'
    })
  });
  assert(shortNameRes.status === 400, 'Server should reject single-character passenger name');

  const pastDateRes = await fetch('http://localhost:5000/api/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      schedule_id: 1,
      travel_date: '2020-01-01', // Date in the past
      seat_number: 22,
      passenger_name: 'Past Traveler',
      email: 'valid@test.com',
      phone: '9822334455'
    })
  });
  assert(pastDateRes.status === 400, 'Server should reject past travel date');

  const excessSeatRes = await fetch('http://localhost:5000/api/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      schedule_id: 1,
      travel_date: travelDate,
      seat_number: 999, // Exceeds bus capacity
      passenger_name: 'Ghost Seat',
      email: 'valid@test.com',
      phone: '9822334455'
    })
  });
  assert(excessSeatRes.status === 400, 'Server should reject seat exceeding bus capacity');
  console.log('35. Passenger Details Validation: All invalid names, past dates, and invalid seats rejected with HTTP 400.');

  // 36. Real Seat Inventory State Transition
  const phase5Date = `2026-12-${String(20 + Math.floor(Math.random() * 8)).padStart(2, '0')}`;
  const seatCheckBefore = await (await fetch(`http://localhost:5000/api/schedules/1/seats?travel_date=${phase5Date}`)).json();
  const initialAvailable = seatCheckBefore.data.available_seats_count;

  // Find an available seat dynamically
  const p5BookedSet = new Set(seatCheckBefore.data.booked_seats);
  let p5SeatToBook = 1;
  while (p5BookedSet.has(p5SeatToBook)) p5SeatToBook++;

  // Book seat with legitimate fare
  const legitEmail = `passenger.p5.${Date.now()}@busgo.cloud`;
  const legitPhone = `98${Math.floor(10000000 + Math.random() * 90000000)}`;
  const legitBookingRes = await (await fetch('http://localhost:5000/api/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      schedule_id: 1,
      travel_date: phase5Date,
      seat_number: p5SeatToBook,
      passenger_name: 'Neha Kulkarni',
      email: legitEmail,
      phone: legitPhone,
      fare_paid: 380.0
    })
  })).json();
  assert(legitBookingRes.success && legitBookingRes.booking.pnr, 'Legitimate booking failed');
  const bookedPnr = legitBookingRes.booking.pnr;
  console.log('36. Valid Real Booking Created:', bookedPnr, `Seat ${p5SeatToBook} on ${phase5Date}`);

  // Verify seat count decremented in real DB
  const seatCheckAfter = await (await fetch(`http://localhost:5000/api/schedules/1/seats?travel_date=${phase5Date}`)).json();
  assert(seatCheckAfter.data.available_seats_count === initialAvailable - 1, 'Seat count was not decremented correctly!');
  assert(seatCheckAfter.data.booked_seats.includes(p5SeatToBook), `Seat ${p5SeatToBook} not reflected as booked!`);
  console.log(`    ✓ Seat inventory transition: Available decreased from ${initialAvailable} to ${seatCheckAfter.data.available_seats_count}.`);

  // 37. Unified Booking Search API (/api/bookings/search?q=...)
  // Search by PNR
  const searchByPnr = await (await fetch(`http://localhost:5000/api/bookings/search?q=${bookedPnr}`)).json();
  assert(searchByPnr.success && searchByPnr.count === 1 && searchByPnr.bookings[0].pnr === bookedPnr, 'Search by PNR failed');

  // Search by Email
  const searchByEmail = await (await fetch(`http://localhost:5000/api/bookings/search?q=${encodeURIComponent(legitEmail)}`)).json();
  assert(searchByEmail.success && searchByEmail.count === 1 && searchByEmail.bookings[0].pnr === bookedPnr, 'Search by email failed');

  // Search by Phone
  const searchByPhone = await (await fetch(`http://localhost:5000/api/bookings/search?q=${legitPhone}`)).json();
  assert(searchByPhone.success && searchByPhone.count === 1 && searchByPhone.bookings[0].pnr === bookedPnr, 'Search by phone failed');

  // Search non-existent
  const searchEmpty = await (await fetch('http://localhost:5000/api/bookings/search?q=NONEXISTENT_999999')).json();
  assert(searchEmpty.success && searchEmpty.count === 0 && searchEmpty.bookings.length === 0, 'Non-existent search should return empty');
  console.log('37. Unified Booking Search API: Verified retrieval by PNR, Email, Phone, and verified clean empty state.');

  // 38. Booking Cancellation & Immediate Seat Release
  const cancelRes = await (await fetch(`http://localhost:5000/api/bookings/${bookedPnr}/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: legitEmail })
  })).json();
  assert(cancelRes.success && cancelRes.cancelled_booking.status === 'CANCELLED', 'Cancellation failed');

  // Verify seat was immediately released in DB
  const seatCheckAfterCancel = await (await fetch(`http://localhost:5000/api/schedules/1/seats?travel_date=${phase5Date}`)).json();
  assert(!seatCheckAfterCancel.data.booked_seats.includes(p5SeatToBook), `Seat ${p5SeatToBook} should be released after cancellation`);
  assert(seatCheckAfterCancel.data.available_seats_count === initialAvailable, 'Available seat count should be fully restored');

  // Re-book released seat to prove lifecycle
  let poojaEmail = `pooja.${Date.now()}@busgo.cloud`;
  const rebookSeat5 = await (await fetch('http://localhost:5000/api/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      schedule_id: 1,
      travel_date: phase5Date,
      seat_number: p5SeatToBook,
      passenger_name: 'Pooja Patil',
      email: poojaEmail,
      phone: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
      fare_paid: 380.0
    })
  })).json();
  assert(rebookSeat5.success && rebookSeat5.booking.seat_number === p5SeatToBook, 'Re-booking released seat failed');
  console.log(`38. Seat Release & Re-booking: Verified seat ${p5SeatToBook} was immediately freed and successfully booked by another passenger.`);

  // 39. Zero Fake Schedules / Clean Empty State API
  const nonExistentRouteRes = await (await fetch('http://localhost:5000/api/schedules?source_id=999&destination_id=888')).json();
  assert(nonExistentRouteRes.success && nonExistentRouteRes.count === 0 && nonExistentRouteRes.data.length === 0, 'Non-existent route should return 0 schedules');
  console.log('39. Clean Empty State: Verified non-existent route returns 0 fabricated schedules.');

  // 40. High-Entropy Unique PNR Format Verification
  assert(/^PNR-[0-9A-F]{8}$/.test(rebookSeat5.booking.pnr), `PNR ${rebookSeat5.booking.pnr} does not match expected 8-hex format`);
  console.log('40. Unique PNR Verification: Generated cryptographically secure 8-hex PNR format:', rebookSeat5.booking.pnr);

  /* ==========================================================================
     PHASE 6: CLOUD-BASED BUS PASS SYSTEM VERIFICATION TESTS
     ========================================================================== */
  console.log('\n--- Running Phase 6: Cloud-Based Bus Pass System Verification ---');

  // 41. Pass Applicant Validation Tests (Invalid name, invalid ID proof, past date, invalid plan)
  const badPassNameRes = await fetch('http://localhost:5000/api/passes/apply', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'A', // Too short
      email: 'test@pass.com',
      phone: '9876543210',
      pass_type: 'STUDENT_MONTHLY',
      id_proof_ref: 'COLLEGE-1234'
    })
  });
  assert(badPassNameRes.status === 400, 'Server should reject single-character applicant name');

  const badPassIdRes = await fetch('http://localhost:5000/api/passes/apply', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Ananya Deshmukh',
      email: 'test@pass.com',
      phone: '9876543210',
      pass_type: 'STUDENT_MONTHLY',
      id_proof_ref: 'ID' // Too short (< 4 chars)
    })
  });
  assert(badPassIdRes.status === 400, 'Server should reject short ID proof (< 4 chars)');

  const pastPassDateRes = await fetch('http://localhost:5000/api/passes/apply', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Ananya Deshmukh',
      email: 'test@pass.com',
      phone: '9876543210',
      pass_type: 'STUDENT_MONTHLY',
      id_proof_ref: 'COLLEGE-1234',
      valid_from: '2020-01-01' // Past date
    })
  });
  assert(pastPassDateRes.status === 400, 'Server should reject past activation date');

  const invalidPassPlanRes = await fetch('http://localhost:5000/api/passes/apply', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Ananya Deshmukh',
      email: 'test@pass.com',
      phone: '9876543210',
      pass_type: 'FREE_INFINITE_PASS', // Non-existent plan
      id_proof_ref: 'COLLEGE-1234'
    })
  });
  assert(invalidPassPlanRes.status === 400, 'Server should reject invalid pass subscription plan');
  console.log('41. Pass Application Validation: All invalid names, short IDs, past dates, and unauthorized plans rejected with HTTP 400.');

  // 42. Valid Bus Pass Application & Database Storage
  const p6Email = `ananya.p6.${Date.now()}@busgo.cloud`;
  const p6Phone = `98${Math.floor(10000000 + Math.random() * 90000000)}`;
  const rawIdProof = 'AADHAAR-9988-7766-5544';

  const applyPassRes = await (await fetch('http://localhost:5000/api/passes/apply', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Ananya Deshmukh',
      email: p6Email,
      phone: p6Phone,
      pass_type: 'COMMUTER_MONTHLY',
      id_proof_ref: rawIdProof
    })
  })).json();

  assert(applyPassRes.success && applyPassRes.pass.pass_number, 'Valid pass application failed');
  const createdPassNumber = applyPassRes.pass.pass_number;
  console.log('42. Valid Cloud Pass Created:', createdPassNumber, applyPassRes.pass.pass_type, `Valid until: ${applyPassRes.pass.valid_until}`);
  assert(/^BP-2026-[0-9A-F]{8}$/.test(createdPassNumber), `Pass number ${createdPassNumber} does not match 8-hex format`);
  assert(applyPassRes.pass.id_proof_masked.endsWith('5544'), 'ID proof should be masked in API output');

  // Verify at rest AES-256-GCM encryption in SQLite DB
  const rawDbPass = db.prepare('SELECT id_proof_ref, verification_hash FROM bus_passes WHERE pass_number = ?').all(createdPassNumber)[0];
  assert(rawDbPass.id_proof_ref.startsWith('enc:'), 'ID proof must be encrypted with AES-256-GCM at rest');
  console.log('    ✓ Verified AES-256-GCM authenticated encryption at rest and masked API output.');

  // 43. Duplicate Active Pass Prevention (Phase 3 & 6 Redundancy Guard)
  const dupPassRes = await fetch('http://localhost:5000/api/passes/apply', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Ananya Deshmukh',
      email: p6Email,
      phone: p6Phone,
      pass_type: 'COMMUTER_MONTHLY',
      id_proof_ref: rawIdProof
    })
  });
  const dupPassData = await dupPassRes.json();
  console.log('43. Duplicate Active Pass Prevention (HTTP 409):', dupPassData.error);
  assert(dupPassRes.status === 409 && !dupPassData.success, 'Duplicate active pass was not prevented!');

  // 44. Unified Pass Search API (GET /api/passes/search?q=...)
  // Search by Pass Number
  const searchPassByNum = await (await fetch(`http://localhost:5000/api/passes/search?q=${createdPassNumber}`)).json();
  assert(searchPassByNum.success && searchPassByNum.count === 1 && searchPassByNum.passes[0].pass_number === createdPassNumber, 'Search by pass number failed');

  // Search by Email
  const searchPassByEmail = await (await fetch(`http://localhost:5000/api/passes/search?q=${encodeURIComponent(p6Email)}`)).json();
  assert(searchPassByEmail.success && searchPassByEmail.count === 1 && searchPassByEmail.passes[0].pass_number === createdPassNumber, 'Search pass by email failed');

  // Search non-existent
  const searchPassEmpty = await (await fetch('http://localhost:5000/api/passes/search?q=BP-NONEXISTENT')).json();
  assert(searchPassEmpty.success && searchPassEmpty.count === 0 && searchPassEmpty.passes.length === 0, 'Non-existent pass search should return empty');
  console.log('44. Unified Pass Search API: Verified retrieval by Pass Number, Email, and clean empty state.');

  // 45. Pass Verification with HMAC-SHA256 Cryptographic Integrity
  const verifyPassRes = await (await fetch(`http://localhost:5000/api/passes/verify/${createdPassNumber}`)).json();
  console.log('45. Pass Verification API:', verifyPassRes.verification_status, `Signature Valid: ${verifyPassRes.cryptographic_signature_valid}`);
  assert(verifyPassRes.success && verifyPassRes.verification_status === 'VERIFIED_VALID', 'Pass verification should return VERIFIED_VALID');
  assert(verifyPassRes.cryptographic_signature_valid === true, 'HMAC signature must be valid');

  // 46. Access-Controlled Pass Renewal & Date Calculation
  // Unauthorized renewal attempt (Attacker email)
  const unauthRenewRes = await fetch(`http://localhost:5000/api/passes/${createdPassNumber}/renew`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'attacker@evil.com', days: 30 })
  });
  const unauthRenewData = await unauthRenewRes.json();
  console.log('46. Access Control: Unauthorized Pass Renewal Blocked (HTTP 403):', unauthRenewData.error);
  assert(unauthRenewRes.status === 403 && !unauthRenewData.success, 'Access control failed to block unauthorized pass renewal!');

  // Invalid duration rejection (< 1 or > 180 days)
  const invalidDaysRes = await fetch(`http://localhost:5000/api/passes/${createdPassNumber}/renew`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: p6Email, days: -10 })
  });
  assert(invalidDaysRes.status === 400, 'Server should reject negative renewal days');

  // Authorized renewal with cardholder email
  const authRenewRes = await (await fetch(`http://localhost:5000/api/passes/${createdPassNumber}/renew`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: p6Email, days: 30 })
  })).json();
  assert(authRenewRes.success && authRenewRes.status === 'ACTIVE', 'Authorized pass renewal failed');
  console.log('    ✓ Authorized renewal succeeded:', authRenewRes.message, `New Expiry: ${authRenewRes.new_valid_until}`);

  // Re-verify that HMAC signature is valid after renewal
  const verifyAfterRenew = await (await fetch(`http://localhost:5000/api/passes/verify/${createdPassNumber}`)).json();
  assert(verifyAfterRenew.verification_status === 'VERIFIED_VALID' && verifyAfterRenew.cryptographic_signature_valid, 'Renewed pass should have valid updated HMAC signature');

  // 47. Cryptographic Tamper Detection Verification
  // Intentionally tamper with the validity date in the database without updating the HMAC signature
  db.prepare("UPDATE bus_passes SET valid_until = '2099-12-31' WHERE pass_number = ?").run(createdPassNumber);
  const tamperedCheck = await (await fetch(`http://localhost:5000/api/passes/verify/${createdPassNumber}`)).json();
  console.log('47. Tamper Detection Test:', tamperedCheck.verification_status, `Signature Valid: ${tamperedCheck.cryptographic_signature_valid}`);
  assert(tamperedCheck.verification_status === 'TAMPERED', 'System failed to detect tampered database record!');
  assert(tamperedCheck.cryptographic_signature_valid === false, 'Tampered record should fail signature verification');
  console.log('    ✓ Cryptographic Tamper Detection: Successfully flagged illicit database modification.');

  // Restore legitimate state
  db.prepare("UPDATE bus_passes SET valid_until = ?, verification_hash = ? WHERE pass_number = ?").run(authRenewRes.new_valid_until, authRenewRes.verification_hash, createdPassNumber);

  // =========================================================================
  // PHASE 7: AI CHATBOT INTEGRATION VERIFICATION SUITE
  // =========================================================================
  console.log('\n--- Running Phase 7: AI Chatbot Integration Verification ---');

  // 48. Input Validation & Boundaries (Empty string, missing body, oversized query)
  const emptyChatRes = await fetch('http://localhost:5000/api/chatbot/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: '   ' })
  });
  const emptyChatData = await emptyChatRes.json();
  console.log('48. Chatbot Validation Test (Empty Query - HTTP 400):', emptyChatData.error);
  assert(emptyChatRes.status === 400 && !emptyChatData.success, 'Chatbot allowed empty query string!');

  const oversizedChatRes = await fetch('http://localhost:5000/api/chatbot/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'a'.repeat(501) })
  });
  const oversizedChatData = await oversizedChatRes.json();
  assert(oversizedChatRes.status === 400 && oversizedChatData.error.includes('exceeds maximum allowed length'), 'Chatbot allowed oversized query!');
  console.log('    ✓ Server-side input validation: Rejected empty and oversized chat queries.');

  // 49. Route & Schedule Grounded Database Query
  const routeChatRes = await (await fetch('http://localhost:5000/api/chatbot/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'When is the next bus from Pune to Mumbai?' })
  })).json();
  console.log('49. Route & Schedules Grounded Query:', routeChatRes.category, `Provider: ${routeChatRes.provider}`);
  assert(routeChatRes.success && routeChatRes.category === 'route_search', 'Route chat search failed');
  assert(routeChatRes.reply.includes('Pune ➔ Mumbai') || routeChatRes.reply.includes('Mumbai'), 'Route reply did not contain live database route info');
  assert(routeChatRes.reply.includes('₹'), 'Route reply did not contain official fare information');

  // 50. Live Seat Inventory & Availability Grounded Query
  const seatChatRes = await (await fetch('http://localhost:5000/api/chatbot/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'How many seats are available on Mumbai to Pune for 2026-12-24?' })
  })).json();
  console.log('50. Live Seat Availability Grounded Query:', seatChatRes.category);
  assert(seatChatRes.success && seatChatRes.category === 'seat_availability', 'Seat availability query failed');
  assert(seatChatRes.reply.includes('seats available') && seatChatRes.reply.includes('reserved'), 'Chatbot failed to calculate real database seat availability!');

  // 51. Bus Pass Plans, Pricing & Concessions Query
  const passInfoChatRes = await (await fetch('http://localhost:5000/api/chatbot/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'What are the student bus pass discounts and pass options?' })
  })).json();
  console.log('51. Bus Pass Plans & Discounts Grounded Query:', passInfoChatRes.category);
  assert(passInfoChatRes.success && passInfoChatRes.category === 'pass_info', 'Pass info chat query failed');
  assert(passInfoChatRes.reply.includes('Student Commuter Pass') && passInfoChatRes.reply.includes('50%') && passInfoChatRes.reply.includes('AES-256'), 'Pass info missing key verified plan details');

  // 52. Unauthorized PNR Inquiry (Anti-IDOR / Passenger Privacy Protection)
  const unauthPnrChatRes = await (await fetch('http://localhost:5000/api/chatbot/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: `Check status of booking ${rebookSeat5.booking.pnr}` })
  })).json();
  console.log('52. Unauthorized PNR Query (PII Protection):', `Authorized: ${unauthPnrChatRes.authorized}`);
  assert(unauthPnrChatRes.success && unauthPnrChatRes.authorized === false, 'Unauthorized PNR query should not be marked authorized');
  assert(unauthPnrChatRes.reply.includes('Privacy Protection'), 'Chatbot should include privacy protection warning for unauthenticated PNR lookup');
  assert(!unauthPnrChatRes.reply.includes('Pooja Patil'), 'Critical PII Leak: Passenger name was exposed to unauthorized chatbot user!');
  console.log('    ✓ Anti-IDOR Defense: Chatbot strictly protected passenger identity and contact details.');

  // 53. Authorized PNR Inquiry (With Cardholder / Passenger Email)
  const authPnrChatRes = await (await fetch('http://localhost:5000/api/chatbot/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ 
      message: `Check status of booking ${rebookSeat5.booking.pnr}`,
      email: poojaEmail
    })
  })).json();
  console.log('53. Authorized PNR Query:', `Authorized: ${authPnrChatRes.authorized}`);
  assert(authPnrChatRes.success && authPnrChatRes.authorized === true, 'Authorized PNR query failed');
  assert(authPnrChatRes.reply.includes('Pooja Patil'), 'Authorized PNR inquiry should disclose passenger name to verified holder');

  // 54. Unauthorized Pass Inquiry (Cardholder Identity Protection)
  const unauthPassChatRes = await (await fetch('http://localhost:5000/api/chatbot/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: `Verify pass ${createdPassNumber}` })
  })).json();
  console.log('54. Unauthorized Pass Query (Identity Protection):', `Authorized: ${unauthPassChatRes.authorized}`);
  assert(unauthPassChatRes.success && unauthPassChatRes.authorized === false, 'Unauthorized pass query should not be marked authorized');
  assert(unauthPassChatRes.reply.includes('Protected') || unauthPassChatRes.reply.includes('****'), 'Cardholder name was not masked on unauthorized pass lookup!');
  assert(unauthPassChatRes.reply.includes('Verified Authentic') || unauthPassChatRes.reply.includes('SHA-256'), 'Cryptographic HMAC status missing');
  console.log('    ✓ Cardholder Privacy Protection: Masked identity while verifying HMAC cryptographic integrity.');

  // 55. AI Multi-Provider Architecture & Technical Explanations
  const archChatRes = await (await fetch('http://localhost:5000/api/chatbot/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'Explain how 3NF data redundancy removal works in BusGo' })
  })).json();
  console.log('55. Architecture Technical Query:', archChatRes.category, `Provider: ${archChatRes.provider}`);
  assert(archChatRes.success && archChatRes.category === 'architecture', 'Architecture technical query failed');
  assert(archChatRes.reply.includes('3NF') && archChatRes.reply.includes('80.7%'), 'Technical response missing verified 3NF metrics');

  console.log('\n=================================================================================');
  console.log('🎉 ALL 55 BUSGO VERIFICATION TESTS (PHASES 1–7) PASSED WITH 100% SUCCESS!');
  console.log('=================================================================================');
})();
