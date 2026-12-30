/**
 * test-backend-multiseat.js
 * Comprehensive Verification of BusGo Phase 2 Multi-Seat Booking System:
 * 1. Single-seat legacy backward compatibility
 * 2. 2-seat multi-passenger booking with seat map confirmation
 * 3. 4-seat family booking in one atomic transaction
 * 4. Passenger validation (name length, age bounds, valid gender)
 * 5. Duplicate seat within same payload rejection
 * 6. Server-side fare calculation & client fare tampering protection
 * 7. Duplicate seat booking prevention (409 Conflict)
 * 8. Atomic all-or-nothing rollback on partial seat collision
 * 9. PNR retrieval returning master booking and full passenger roster
 * 10. Multi-seat ticket cancellation & full seat inventory release
 * 11. Rebooking of released seats after cancellation
 */

const http = require('http');
const { PassThrough } = require('stream');
const { initIsolatedTestDb } = require('./test-helper');

const { app, db, ensureDbReady } = initIsolatedTestDb({ copyExisting: false });

function dispatch(appInstance, { method, url, body = null, headers = {} }) {
  return new Promise((resolve, reject) => {
    try {
      const parsedUrl = new URL(url, 'http://localhost:5000');
      const bodyStr = body ? JSON.stringify(body) : null;
      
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

async function runTests() {
  console.log('====================================================');
  console.log('🚀 BUSGO PHASE 2: MULTI-SEAT BOOKING BACKEND VERIFICATION');
  console.log('====================================================\n');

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
    // Unique test date far in the future
    const randMonth = String(Math.floor(1 + Math.random() * 12)).padStart(2, '0');
    const randDay = String(Math.floor(1 + Math.random() * 28)).padStart(2, '0');
    const randYear = 2029 + Math.floor(Math.random() * 5);
    const testDate = `${randYear}-${randMonth}-${randDay}`;
    const scheduleId = 1; // Pune to Mumbai (base fare is 380)

    const sch = await db.get('SELECT s.*, b.total_seats FROM schedules s JOIN buses b ON s.bus_id = b.bus_id WHERE s.schedule_id = ?', [scheduleId]);
    const baseFare = sch.base_fare;
    console.log(`[INFO] Testing on Schedule #${scheduleId}: Pune ➔ Mumbai, Base Fare = ₹${baseFare}, Capacity = ${sch.total_seats}, Travel Date = ${testDate}\n`);

    // TEST 1: Single-seat booking backward compatibility
    console.log('--- Test 1: Single-Seat Legacy Format Backward Compatibility ---');
    const res1 = await dispatch(app, {
      method: 'POST',
      url: '/api/bookings',
      body: {
        schedule_id: scheduleId,
        travel_date: testDate,
        seat_number: 1,
        passenger_name: 'Aditi Deshmukh',
        email: 'aditi.test@example.com',
        phone: '9876543210',
        fare_paid: baseFare
      }
    });
    assert(res1.status === 200, 'Single-seat booking returned status 200', res1.body || res1);
    assert(res1.body && res1.body.success === true, 'Single-seat booking marked success: true', res1.body);
    assert(res1.body.booking.total_seats === 1, 'Single-seat booking total_seats is 1');
    assert(res1.body.booking.pnr.startsWith('PNR-'), 'Single-seat booking generated valid PNR');
    assert(res1.body.booking.passengers.length === 1, 'Single-seat booking created 1 passenger record');
    const singlePnr = res1.body.booking.pnr;

    // Verify in database
    const dbSingle = await db.get('SELECT * FROM bookings WHERE pnr = ?', [singlePnr]);
    const dbSinglePassengers = await db.all('SELECT * FROM booking_passengers WHERE booking_id = ?', [dbSingle.booking_id]);
    assert(dbSingle && dbSingle.fare_paid === baseFare, 'Database master booking row stores authorized fare');
    assert(dbSinglePassengers.length === 1 && dbSinglePassengers[0].seat_number === 1, 'Database child booking_passengers row stores seat 1');

    // TEST 2: Two-seat multi-passenger booking
    console.log('\n--- Test 2: Two-Seat Multi-Passenger Booking ---');
    const res2 = await dispatch(app, {
      method: 'POST',
      url: '/api/bookings',
      body: {
        schedule_id: scheduleId,
        travel_date: testDate,
        email: 'rohit.sharma@example.com',
        phone: '9822334455',
        fare_paid: baseFare * 2,
        passengers: [
          { seat_number: 10, passenger_name: 'Rohit Sharma', age: 36, gender: 'Male' },
          { seat_number: 11, passenger_name: 'Ritika Sajdeh', age: 34, gender: 'Female' }
        ]
      }
    });
    assert(res2.status === 200, 'Two-seat booking returned status 200');
    assert(res2.body.booking.total_seats === 2, 'Two-seat booking has total_seats = 2');
    assert(res2.body.booking.fare_paid === baseFare * 2, `Total fare calculated correctly as 2 × ₹${baseFare} = ₹${baseFare * 2}`);
    assert(res2.body.booking.seats_list === '10, 11', 'Seats list accurately formatted as "10, 11"');
    assert(res2.body.booking.passengers.length === 2, 'Booking response contains both passenger entries');
    const twoSeatPnr = res2.body.booking.pnr;

    // TEST 3: Four-seat multi-passenger booking
    console.log('\n--- Test 3: Four-Seat Family Booking in One Transaction ---');
    const res3 = await dispatch(app, {
      method: 'POST',
      url: '/api/bookings',
      body: {
        schedule_id: scheduleId,
        travel_date: testDate,
        email: 'kapoor.family@example.com',
        phone: '9811223344',
        fare_paid: baseFare * 4,
        passengers: [
          { seat_number: 21, passenger_name: 'Raj Kapoor', age: 48, gender: 'Male' },
          { seat_number: 22, passenger_name: 'Neetu Kapoor', age: 45, gender: 'Female' },
          { seat_number: 23, passenger_name: 'Ranbir Kapoor', age: 24, gender: 'Male' },
          { seat_number: 24, passenger_name: 'Riddhima Kapoor', age: 22, gender: 'Female' }
        ]
      }
    });
    assert(res3.status === 200, 'Four-seat booking returned status 200');
    assert(res3.body.booking.total_seats === 4, 'Four-seat booking has total_seats = 4');
    assert(res3.body.booking.fare_paid === baseFare * 4, `Total fare is 4 × ₹${baseFare} = ₹${baseFare * 4}`);
    assert(res3.body.booking.seats_list === '21, 22, 23, 24', 'Seats list is "21, 22, 23, 24"');
    const fourSeatPnr = res3.body.booking.pnr;

    // Verify 4-seat database persistence
    const dbFour = await db.get('SELECT * FROM bookings WHERE pnr = ?', [fourSeatPnr]);
    const dbFourPassengers = await db.all('SELECT * FROM booking_passengers WHERE booking_id = ? ORDER BY seat_number ASC', [dbFour.booking_id]);
    assert(dbFourPassengers.length === 4, 'Database persists 4 distinct passenger rows under single booking ID');
    assert(dbFourPassengers.map(p => p.seat_number).join(',') === '21,22,23,24', 'All seat numbers match in database');

    // TEST 4: Validation & Rejection of Malformed Passenger Data
    console.log('\n--- Test 4: Passenger Input Validation & Rejection ---');
    // Name too short
    const resVal1 = await dispatch(app, {
      method: 'POST',
      url: '/api/bookings',
      body: {
        schedule_id: scheduleId,
        travel_date: testDate,
        email: 'valid@example.com',
        phone: '9988776655',
        passengers: [{ seat_number: 30, passenger_name: 'A', age: 25, gender: 'Male' }]
      }
    });
    assert(resVal1.status === 400 && resVal1.body.error.includes('between 2 and 80'), 'Rejects passenger name < 2 chars');

    // Invalid age
    const resVal2 = await dispatch(app, {
      method: 'POST',
      url: '/api/bookings',
      body: {
        schedule_id: scheduleId,
        travel_date: testDate,
        email: 'valid@example.com',
        phone: '9988776655',
        passengers: [{ seat_number: 30, passenger_name: 'Valid Name', age: 150, gender: 'Male' }]
      }
    });
    assert(resVal2.status === 400 && resVal2.body.error.includes('Age must be'), 'Rejects impossible age (> 120)');

    // Duplicate seat in request
    const resVal3 = await dispatch(app, {
      method: 'POST',
      url: '/api/bookings',
      body: {
        schedule_id: scheduleId,
        travel_date: testDate,
        email: 'valid@example.com',
        phone: '9988776655',
        passengers: [
          { seat_number: 30, passenger_name: 'Passenger One', age: 25, gender: 'Male' },
          { seat_number: 30, passenger_name: 'Passenger Two', age: 26, gender: 'Female' }
        ]
      }
    });
    assert(resVal3.status === 400 && resVal3.body.error.includes('selected more than once'), 'Rejects duplicate seat within same request');

    // TEST 5: Server-Side Fare Tampering Rejection
    console.log('\n--- Test 5: Server-Side Fare Tampering Defense ---');
    const resTamper = await dispatch(app, {
      method: 'POST',
      url: '/api/bookings',
      body: {
        schedule_id: scheduleId,
        travel_date: testDate,
        email: 'hacker@example.com',
        phone: '9988776655',
        fare_paid: 1.00, // Attempting to pay ₹1 for 2 seats instead of 2 * 380 = 760
        passengers: [
          { seat_number: 31, passenger_name: 'Tamper One', age: 30, gender: 'Male' },
          { seat_number: 32, passenger_name: 'Tamper Two', age: 30, gender: 'Male' }
        ]
      }
    });
    assert(resTamper.status === 400 && resTamper.body.error.includes('fare validation failed'), 'Rejects tampered client fare');

    // TEST 6: Duplicate Seat Prevention (Attempt to book already booked seat)
    console.log('\n--- Test 6: Duplicate Seat Prevention (409 Conflict) ---');
    // Seat 10 is already booked in Test 2
    const resDup = await dispatch(app, {
      method: 'POST',
      url: '/api/bookings',
      body: {
        schedule_id: scheduleId,
        travel_date: testDate,
        email: 'someone@example.com',
        phone: '9988776655',
        passengers: [{ seat_number: 10, passenger_name: 'Another Person', age: 30, gender: 'Male' }]
      }
    });
    assert(resDup.status === 409, 'Returns 409 Conflict for already reserved seat');
    assert(resDup.body.error.includes('already booked'), 'Error message informs seat 10 is taken');

    // TEST 7: Atomic Rollback on Partial Seat Collision
    console.log('\n--- Test 7: Atomic Rollback on Multi-Seat Partial Collision ---');
    // Request seats [15, 10, 16] where 10 is already booked, but 15 and 16 are currently available
    const countBefore = (await db.get('SELECT count(*) as c FROM booking_passengers WHERE schedule_id = ? AND travel_date = ?', [scheduleId, testDate])).c;
    const resCollision = await dispatch(app, {
      method: 'POST',
      url: '/api/bookings',
      body: {
        schedule_id: scheduleId,
        travel_date: testDate,
        email: 'family@example.com',
        phone: '9988776655',
        passengers: [
          { seat_number: 15, passenger_name: 'Uncle Sam', age: 40, gender: 'Male' },
          { seat_number: 10, passenger_name: 'Aunt May', age: 38, gender: 'Female' }, // TAKEN!
          { seat_number: 16, passenger_name: 'Peter Parker', age: 18, gender: 'Male' }
        ]
      }
    });
    assert(resCollision.status === 409, 'Rejects entire multi-seat request if any seat is conflicted');
    const countAfter = (await db.get('SELECT count(*) as c FROM booking_passengers WHERE schedule_id = ? AND travel_date = ?', [scheduleId, testDate])).c;
    assert(countBefore === countAfter, 'Entire transaction rolled back: seat count untouched in database');
    const checkSeat15 = await db.get('SELECT * FROM booking_passengers WHERE schedule_id = ? AND travel_date = ? AND seat_number = 15', [scheduleId, testDate]);
    assert(!checkSeat15, 'Seat 15 was NOT booked (clean atomic rollback)');

    // TEST 8: PNR Retrieval with Full Multi-Passenger Details
    console.log('\n--- Test 8: PNR Retrieval for Multi-Seat Booking ---');
    const resPnr = await dispatch(app, {
      method: 'GET',
      url: `/api/bookings/${fourSeatPnr}`
    });
    assert(resPnr.status === 200, 'PNR query returned 200');
    assert(resPnr.body.booking.pnr === fourSeatPnr, 'PNR matches requested booking');
    assert(resPnr.body.booking.total_seats === 4, 'Retrieved total_seats is 4');
    assert(resPnr.body.booking.seats_list === '21, 22, 23, 24', 'Retrieved seats_list is "21, 22, 23, 24"');
    assert(resPnr.body.booking.passengers.length === 4, 'Retrieved 4 passenger detail records');
    assert(resPnr.body.booking.passengers[0].passenger_name === 'Raj Kapoor', 'First passenger name matches');

    // TEST 9: Seat Map Inventory Update
    console.log('\n--- Test 9: Seat Map Inventory Accuracy ---');
    const resSeats = await dispatch(app, {
      method: 'GET',
      url: `/api/schedules/${scheduleId}/seats?travel_date=${testDate}`
    });
    assert(resSeats.status === 200, 'Seat map returned 200');
    const bookedSeats = resSeats.body.data.booked_seats;
    assert(bookedSeats.includes(1), 'Seat 1 is marked booked');
    assert(bookedSeats.includes(10), 'Seat 10 is marked booked');
    assert(bookedSeats.includes(11), 'Seat 11 is marked booked');
    assert(bookedSeats.includes(21), 'Seat 21 is marked booked');
    assert(bookedSeats.includes(24), 'Seat 24 is marked booked');
    assert(!bookedSeats.includes(15), 'Seat 15 is available');

    // TEST 10: Multi-Seat Ticket Cancellation and Seat Inventory Release
    console.log('\n--- Test 10: Multi-Seat Ticket Cancellation & Seat Release ---');
    const resCancel = await dispatch(app, {
      method: 'POST',
      url: `/api/bookings/${twoSeatPnr}/cancel`,
      body: {
        email: 'rohit.sharma@example.com'
      }
    });
    assert(resCancel.status === 200, 'Cancellation succeeded with status 200');
    assert(resCancel.body.cancelled_booking.status === 'CANCELLED', 'Status changed to CANCELLED');

    // Verify seats 10 and 11 are released
    const resSeatsAfterCancel = await dispatch(app, {
      method: 'GET',
      url: `/api/schedules/${scheduleId}/seats?travel_date=${testDate}`
    });
    const bookedAfter = resSeatsAfterCancel.body.data.booked_seats;
    assert(!bookedAfter.includes(10), 'Seat 10 released back to inventory');
    assert(!bookedAfter.includes(11), 'Seat 11 released back to inventory');

    // Rebook released seat 10 to confirm it is fully bookable again
    const resRebook = await dispatch(app, {
      method: 'POST',
      url: '/api/bookings',
      body: {
        schedule_id: scheduleId,
        travel_date: testDate,
        email: 'newuser@example.com',
        phone: '9900112233',
        fare_paid: baseFare,
        passengers: [{ seat_number: 10, passenger_name: 'New Passenger', age: 29, gender: 'Male' }]
      }
    });
    assert(resRebook.status === 200, 'Previously cancelled seat 10 can now be rebooked without conflict');

    console.log('\n====================================================');
    console.log(`🎯 PHASE 2 BACKEND TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
    console.log('====================================================\n');

  } catch (err) {
    console.error('[TEST FATAL ERROR]', err);
    failed++;
  } finally {
    await db.close();
    process.exit(failed > 0 ? 1 : 0);
  }
}

runTests();
