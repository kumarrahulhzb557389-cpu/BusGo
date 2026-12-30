/**
 * test-phase2-full.js
 * Comprehensive Verification & Test Runner for BusGo Phase 2:
 * Multiple Seat Booking System & Preserved Core Functionality
 */

const http = require('http');
const { PassThrough } = require('stream');
const fs = require('fs');
const { initIsolatedTestDb } = require('./test-helper');

const { app, db, ensureDbReady } = initIsolatedTestDb({ copyExisting: false });

function dispatch(appInstance, { method, url, body = null, headers = {} }) {
  return new Promise((resolve, reject) => {
    try {
      const parsedUrl = new URL(url, 'http://localhost:5000');
      const bodyStr = body ? (typeof body === 'string' ? body : JSON.stringify(body)) : null;

      const sock = new PassThrough();
      sock.destroy = () => {};
      sock.remoteAddress = '127.0.0.1';

      const req = new http.IncomingMessage(sock);
      req.method = method.toUpperCase();
      req.url = parsedUrl.pathname + parsedUrl.search;
      req.headers = {
        'content-type': 'application/json',
        'host': 'localhost:5000',
        ...(bodyStr ? { 'content-length': String(Buffer.byteLength(bodyStr)) } : {}),
        ...headers
      };
      req.socket = sock;
      req.connection = sock;

      const resSock = new PassThrough();
      const res = new http.ServerResponse(req);
      res.assignSocket(resSock);

      let resData = '';
      resSock.on('data', chunk => {
        resData += chunk.toString();
      });

      res.on('finish', () => {
        try {
          const doubleCrLf = resData.indexOf('\r\n\r\n');
          const bodyPayload = doubleCrLf !== -1 ? resData.slice(doubleCrLf + 4) : resData;
          const json = JSON.parse(bodyPayload);
          resolve({ status: res.statusCode, body: json });
        } catch (_) {
          resolve({ status: res.statusCode, raw: resData });
        }
      });

      appInstance.handle(req, res);

      if (bodyStr) {
        req.push(bodyStr);
      }
      req.push(null);
    } catch (err) {
      reject(err);
    }
  });
}

async function runTestSuite() {
  console.log('================================================================');
  console.log('🚍 BUSGO PHASE 2: COMPREHENSIVE MULTI-SEAT BOOKING VERIFICATION');
  console.log('================================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`  ✅ PASS: ${message}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${message}`);
      failed++;
    }
  }

  try {
    await ensureDbReady();
    const randMonth = String(Math.floor(1 + Math.random() * 12)).padStart(2, '0');
    const randDay = String(Math.floor(1 + Math.random() * 28)).padStart(2, '0');
    const travelDate = `2028-${randMonth}-${randDay}`;
    const scheduleId = 1; // Pune ➔ Mumbai
    const schedule = await db.get('SELECT s.*, b.total_seats FROM schedules s JOIN buses b ON s.bus_id = b.bus_id WHERE s.schedule_id = ?', [scheduleId]);
    const baseFare = schedule.base_fare;

    // SECTION 1: Multi-Seat Booking Variations (1, 2, 3, 4 seats)
    console.log('--- SECTION 1: Multi-Seat Booking Variations ---');

    // 1. Single Seat Booking
    const res1 = await dispatch(app, {
      method: 'POST',
      url: '/api/bookings',
      body: {
        schedule_id: scheduleId,
        travel_date: travelDate,
        email: 'solo.traveler@example.com',
        phone: '9822001122',
        fare_paid: baseFare,
        passengers: [{ seat_number: 2, passenger_name: 'Priya Joshi', age: 26, gender: 'Female' }]
      }
    });
    assert(res1.status === 200, '1-seat booking returns 200 OK');
    assert(res1.body.booking.total_seats === 1, '1-seat booking total_seats is 1');
    assert(res1.body.booking.fare_paid === baseFare, `1-seat booking fare is ₹${baseFare}`);
    const pnr1 = res1.body.booking.pnr;

    // 2. Two Seat Booking
    const res2 = await dispatch(app, {
      method: 'POST',
      url: '/api/bookings',
      body: {
        schedule_id: scheduleId,
        travel_date: travelDate,
        email: 'couple.travel@example.com',
        phone: '9822003344',
        fare_paid: baseFare * 2,
        passengers: [
          { seat_number: 6, passenger_name: 'Arjun Verma', age: 31, gender: 'Male' },
          { seat_number: 7, passenger_name: 'Mira Verma', age: 29, gender: 'Female' }
        ]
      }
    });
    assert(res2.status === 200, '2-seat booking returns 200 OK');
    assert(res2.body.booking.total_seats === 2, '2-seat booking total_seats is 2');
    assert(res2.body.booking.fare_paid === baseFare * 2, `2-seat booking fare is ₹${baseFare * 2}`);
    assert(res2.body.booking.seats_list === '6, 7', '2-seat booking seats_list is "6, 7"');
    const pnr2 = res2.body.booking.pnr;

    // 3. Three Seat Booking
    const res3 = await dispatch(app, {
      method: 'POST',
      url: '/api/bookings',
      body: {
        schedule_id: scheduleId,
        travel_date: travelDate,
        email: 'friends.trip@example.com',
        phone: '9822005566',
        fare_paid: baseFare * 3,
        passengers: [
          { seat_number: 14, passenger_name: 'Karan Mehra', age: 23, gender: 'Male' },
          { seat_number: 15, passenger_name: 'Varun Nair', age: 24, gender: 'Male' },
          { seat_number: 16, passenger_name: 'Sameer Sen', age: 23, gender: 'Male' }
        ]
      }
    });
    assert(res3.status === 200, '3-seat booking returns 200 OK');
    assert(res3.body.booking.total_seats === 3, '3-seat booking total_seats is 3');
    assert(res3.body.booking.fare_paid === baseFare * 3, `3-seat booking fare is ₹${baseFare * 3}`);
    assert(res3.body.booking.seats_list === '14, 15, 16', '3-seat booking seats_list is "14, 15, 16"');
    const pnr3 = res3.body.booking.pnr;

    // 4. Four Seat Family Booking
    const res4 = await dispatch(app, {
      method: 'POST',
      url: '/api/bookings',
      body: {
        schedule_id: scheduleId,
        travel_date: travelDate,
        email: 'sharma.family@example.com',
        phone: '9822007788',
        fare_paid: baseFare * 4,
        passengers: [
          { seat_number: 25, passenger_name: 'Anil Sharma', age: 52, gender: 'Male' },
          { seat_number: 26, passenger_name: 'Sunita Sharma', age: 49, gender: 'Female' },
          { seat_number: 27, passenger_name: 'Gaurav Sharma', age: 21, gender: 'Male' },
          { seat_number: 28, passenger_name: 'Divya Sharma', age: 19, gender: 'Female' }
        ]
      }
    });
    assert(res4.status === 200, '4-seat booking returns 200 OK');
    assert(res4.body.booking.total_seats === 4, '4-seat booking total_seats is 4');
    assert(res4.body.booking.fare_paid === baseFare * 4, `4-seat booking fare is ₹${baseFare * 4}`);
    assert(res4.body.booking.seats_list === '25, 26, 27, 28', '4-seat booking seats_list is "25, 26, 27, 28"');
    const pnr4 = res4.body.booking.pnr;

    // SECTION 2: Database Normalization & Relationship Persistence
    console.log('\n--- SECTION 2: Database Schema & Relationships ---');
    const dbBooking4 = await db.get('SELECT * FROM bookings WHERE pnr = ?', [pnr4]);
    assert(dbBooking4.total_seats === 4, 'Master bookings table stores total_seats = 4');
    assert(dbBooking4.seats_list === '25, 26, 27, 28', 'Master bookings table stores seats_list');

    const dbPassengers4 = await db.all('SELECT * FROM booking_passengers WHERE booking_id = ? ORDER BY seat_number ASC', [dbBooking4.booking_id]);
    assert(dbPassengers4.length === 4, 'Child booking_passengers table stores exactly 4 passenger rows');
    assert(dbPassengers4[0].passenger_name === 'Anil Sharma' && dbPassengers4[0].age === 52, 'Passenger 1 name & age saved accurately');
    assert(dbPassengers4[3].passenger_name === 'Divya Sharma' && dbPassengers4[3].gender === 'Female', 'Passenger 4 name & gender saved accurately');

    // SECTION 3: Validation, Security & Duplicate Prevention
    console.log('\n--- SECTION 3: Validation & Security Defenses ---');

    // Duplicate Seat Prevention
    const resDup = await dispatch(app, {
      method: 'POST',
      url: '/api/bookings',
      body: {
        schedule_id: scheduleId,
        travel_date: travelDate,
        email: 'intruder@example.com',
        phone: '9988776655',
        passengers: [{ seat_number: 26, passenger_name: 'Intruder One', age: 30, gender: 'Male' }]
      }
    });
    assert(resDup.status === 409, 'Rejects attempt to book already booked seat with 409 Conflict');

    // Atomic All-or-Nothing Rollback
    const resPartialConflict = await dispatch(app, {
      method: 'POST',
      url: '/api/bookings',
      body: {
        schedule_id: scheduleId,
        travel_date: travelDate,
        email: 'partial@example.com',
        phone: '9988776655',
        passengers: [
          { seat_number: 35, passenger_name: 'Valid Passenger 1', age: 25, gender: 'Male' }, // Available
          { seat_number: 27, passenger_name: 'Conflicted Passenger', age: 25, gender: 'Male' }, // ALREADY TAKEN!
          { seat_number: 36, passenger_name: 'Valid Passenger 2', age: 25, gender: 'Male' } // Available
        ]
      }
    });
    assert(resPartialConflict.status === 409, 'Rolls back entire multi-seat booking when 1 seat is taken');
    const checkSeat35 = await db.get('SELECT * FROM booking_passengers WHERE schedule_id = ? AND travel_date = ? AND seat_number = 35', [scheduleId, travelDate]);
    assert(!checkSeat35, 'Seat 35 was NOT booked; atomic transaction cleanly rolled back');

    // Server-Side Fare Tampering Defense
    const resTamper = await dispatch(app, {
      method: 'POST',
      url: '/api/bookings',
      body: {
        schedule_id: scheduleId,
        travel_date: travelDate,
        email: 'tamperer@example.com',
        phone: '9988776655',
        fare_paid: 10.00, // Attempting ₹10 instead of 2 * 380 = 760
        passengers: [
          { seat_number: 37, passenger_name: 'User One', age: 25, gender: 'Male' },
          { seat_number: 38, passenger_name: 'User Two', age: 25, gender: 'Male' }
        ]
      }
    });
    assert(resTamper.status === 400 && resTamper.body.error.includes('fare validation failed'), 'Strictly rejects client-side price tampering');

    // Invalid Passenger Inputs
    const resBadAge = await dispatch(app, {
      method: 'POST',
      url: '/api/bookings',
      body: {
        schedule_id: scheduleId,
        travel_date: travelDate,
        email: 'valid@example.com',
        phone: '9988776655',
        passengers: [{ seat_number: 37, passenger_name: 'Valid Name', age: -5, gender: 'Male' }]
      }
    });
    assert(resBadAge.status === 400 && resBadAge.body.error.includes('Age must be'), 'Rejects negative or invalid age');

    // Duplicate Seat in Same Request
    const resSelfDup = await dispatch(app, {
      method: 'POST',
      url: '/api/bookings',
      body: {
        schedule_id: scheduleId,
        travel_date: travelDate,
        email: 'valid@example.com',
        phone: '9988776655',
        passengers: [
          { seat_number: 37, passenger_name: 'Passenger A', age: 25, gender: 'Male' },
          { seat_number: 37, passenger_name: 'Passenger B', age: 26, gender: 'Female' }
        ]
      }
    });
    assert(resSelfDup.status === 400 && resSelfDup.body.error.includes('selected more than once'), 'Rejects duplicate seat within same request');

    // SECTION 4: PNR Retrieval & Complete Roster Lookup
    console.log('\n--- SECTION 4: Single PNR Retrieval with Full Roster ---');
    const resPnrQuery = await dispatch(app, {
      method: 'GET',
      url: `/api/bookings/${pnr4}`
    });
    assert(resPnrQuery.status === 200, 'GET /api/bookings/:pnr returns 200');
    assert(resPnrQuery.body.booking.total_seats === 4, 'PNR lookup returns total_seats = 4');
    assert(resPnrQuery.body.booking.seats_list === '25, 26, 27, 28', 'PNR lookup returns seats_list = "25, 26, 27, 28"');
    assert(resPnrQuery.body.booking.passengers.length === 4, 'PNR lookup returns array of all 4 passengers');
    assert(resPnrQuery.body.booking.passengers[2].passenger_name === 'Gaurav Sharma', 'Passenger 3 name matches');

    // SECTION 5: Multi-Seat Ticket Cancellation & Inventory Release
    console.log('\n--- SECTION 5: Ticket Cancellation & Seat Release ---');
    const resCancel = await dispatch(app, {
      method: 'POST',
      url: `/api/bookings/${pnr3}/cancel`,
      body: { email: 'friends.trip@example.com' }
    });
    assert(resCancel.status === 200, 'Cancellation succeeded');
    assert(resCancel.body.cancelled_booking.status === 'CANCELLED', 'Booking marked CANCELLED');

    // Verify seats 14, 15, 16 are released
    const seatMapAfter = await dispatch(app, {
      method: 'GET',
      url: `/api/schedules/${scheduleId}/seats?travel_date=${travelDate}`
    });
    const bookedAfter = seatMapAfter.body.data.booked_seats;
    assert(!bookedAfter.includes(14), 'Seat 14 released back to inventory');
    assert(!bookedAfter.includes(15), 'Seat 15 released back to inventory');
    assert(!bookedAfter.includes(16), 'Seat 16 released back to inventory');

    // SECTION 6: Preserved Functionality (Auth, Passes, AI Chatbot, Routes)
    console.log('\n--- SECTION 6: Preserved Core Functionality Verification ---');

    // 1. Stations & Routes
    const resStations = await dispatch(app, { method: 'GET', url: '/api/stations' });
    assert(resStations.status === 200 && resStations.body.data.length >= 7, 'Stations API functional');

    const resRoutes = await dispatch(app, { method: 'GET', url: '/api/routes' });
    assert(resRoutes.status === 200 && resRoutes.body.data.length >= 5, 'Routes API functional');

    // 2. Schedules Search
    const resSchedules = await dispatch(app, { method: 'GET', url: `/api/schedules?travel_date=${travelDate}` });
    assert(resSchedules.status === 200 && resSchedules.body.data.length > 0, 'Schedules API functional');

    // 3. User Authentication (Login & Session Verification)
    const bcrypt = require('bcryptjs');
    const testEmail = `phase2.auth.${Date.now()}@busgo.cloud`;
    const testPhone = '98' + String(Date.now()).slice(-8);
    const passwordHash = bcrypt.hashSync('Password@123', 10);
    await db.run("INSERT INTO users (name, email, phone, password_hash, is_verified, role) VALUES (?, ?, ?, ?, 1, 'passenger')",
      ['Phase2 Verified User', testEmail, testPhone, passwordHash]);

    const resLogin = await dispatch(app, {
      method: 'POST',
      url: '/api/auth/login',
      body: { email: testEmail, password: 'Password@123' }
    });
    assert(resLogin.status === 200 && resLogin.body.success === true, 'Existing user login functional');
    assert(resLogin.body.token && resLogin.body.token.length > 20, 'Cryptographic session token issued');

    // 4. Cloud-Based Bus Pass System (Types & Plans)
    const resPassTypes = await dispatch(app, { method: 'GET', url: '/api/passes/types' });
    assert(resPassTypes.status === 200 && resPassTypes.body.passTypes && resPassTypes.body.passTypes.length >= 4, 'Digital Bus Passes types API functional');

    // 5. AI Transit Chatbot
    const resAi = await dispatch(app, {
      method: 'POST',
      url: '/api/ai-chat',
      body: { message: 'Tell me about student bus pass discounts and 3NF normalization' }
    });
    assert(resAi.status === 200 && resAi.body.reply && resAi.body.reply.length > 10, 'AI Transit Chatbot functional');

    // SECTION 7: Frontend Assets Verification
    console.log('\n--- SECTION 7: Frontend UI & Template Integrity ---');
    const indexHtml = fs.readFileSync('index.html', 'utf8');
    const stylesCss = fs.readFileSync('styles-app.css', 'utf8');
    const appJs = fs.readFileSync('app.js', 'utf8');

    assert(indexHtml.includes('bg-bus-layout-shell'), 'index.html contains realistic bus layout shell');
    assert(indexHtml.includes('passenger-roster-container'), 'index.html contains dynamic passenger roster container');
    assert(indexHtml.includes('booking-fare-summary'), 'index.html contains dynamic live fare summary box');

    assert(stylesCss.includes('.bg-seat-grid-realistic'), 'styles-app.css defines realistic 4-column seat grid with central aisle');
    assert(stylesCss.includes('.bg-passenger-card'), 'styles-app.css defines passenger roster form cards');
    assert(stylesCss.includes('.bg-confirmed-ticket-card'), 'styles-app.css defines multi-passenger confirmed ticket');

    assert(appJs.includes('toggleMultiSeat'), 'app.js implements toggleMultiSeat()');
    assert(appJs.includes('syncMultiSeatUI'), 'app.js implements syncMultiSeatUI()');
    assert(appJs.includes('renderRealisticSeatGrid'), 'app.js implements renderRealisticSeatGrid()');
    assert(appJs.includes('collectAndValidatePassengers'), 'app.js implements collectAndValidatePassengers()');

    console.log('\n================================================================');
    console.log(`🎯 PHASE 2 TOTAL VERIFICATION: ${passed} PASSED, ${failed} FAILED`);
    console.log('================================================================\n');

  } catch (err) {
    console.error('[FATAL ERROR IN TEST SUITE]', err);
    failed++;
  } finally {
    await db.close();
    process.exit(failed > 0 ? 1 : 0);
  }
}

runTestSuite();
