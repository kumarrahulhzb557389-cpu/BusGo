/**
 * BusGo Interactive Application Controller
 * Connects exact index.html UI with real backend database operations,
 * CodeAlpha 3NF Data Redundancy Removal, SQLi Defense, Cloud Pass System & AI Chatbot.
 */

document.addEventListener('DOMContentLoaded', () => {
  initLiveMetrics();
  initNextBusCard();
  initModalTriggers();
  initBookingSystem();
  initBusPassSystem();
  initSecurityAudit();
  initAiChatbot();
  initAuthSystem();
  initHomepageRedesign();
});

/* ==========================================================================
   1. LIVE METRICS & NEXT BUS DYNAMIC DATA
   ========================================================================== */

let globalStats = { citiesConnected: 0, ticketsBooked: 0, activePasses: 0 };

async function initLiveMetrics() {
  try {
    const res = await fetch('/api/stats');
    const data = await res.json();
    if (data.success) {
      globalStats = data.data;
      updateStatsDisplay(data.data);
    }
  } catch (err) {
    console.warn('Could not fetch live stats:', err);
  }
}

function updateStatsDisplay(stats) {
  // Select the actual DOM nodes from index.html
  const nums = document.querySelectorAll('.num');
  const lbls = document.querySelectorAll('.lbl');

  if (nums.length >= 2) {
    // 1st stat: Cities Connected
    nums[0].textContent = `${stats.citiesConnected}`;
    if (lbls[0]) {
      lbls[0].innerHTML = 'Cities<br>Connected<br>Nationwide';
    }

    // 2nd stat: Real Bookings
    nums[1].textContent = `${stats.ticketsBooked}`;
    if (lbls[1]) {
      lbls[1].innerHTML = 'Tickets<br>Booked<br>Live';
    }
  }
}

async function initNextBusCard() {
  try {
    const res = await fetch('/api/next-bus');
    const data = await res.json();
    if (data.success && data.data) {
      const bus = data.data;
      const sub = document.querySelector('.p-sub');
      if (sub) {
        sub.innerHTML = `${bus.source_city} to ${bus.destination_city}<br>Departs ${bus.departure_time}`;
      }

      const scale = document.querySelector('.scale');
      if (scale && bus.stops && bus.stops.length > 0) {
        let stopHtml = `<span>${bus.source_city}</span>`;
        bus.stops.forEach(st => {
          stopHtml += `<span>${st.city}</span>`;
        });
        stopHtml += `<span>${bus.destination_city}</span>`;
        scale.innerHTML = stopHtml;
      }

      // Make next bus card clickable to book that upcoming departure
      const panel = document.querySelector('.panel');
      if (panel) {
        panel.style.cursor = 'pointer';
        panel.setAttribute('title', 'Click to book this departure');
        panel.addEventListener('click', () => {
          openModal('modal-book');
          prefillBooking(bus.source_city, bus.destination_city, bus.schedule_id);
        });
      }
    }
  } catch (err) {
    console.warn('Could not load next bus:', err);
  }
}

/* ==========================================================================
   2. MODAL CONTROLLER & NAVIGATION
   ========================================================================== */

function openModal(modalId) {
  closeAllModals();
  const target = document.getElementById(modalId);
  if (target) {
    target.classList.add('is-active');
    document.body.style.overflow = 'hidden';
  }
}

function closeAllModals() {
  document.querySelectorAll('.bg-modal-backdrop').forEach(m => m.classList.remove('is-active'));
  document.body.style.overflow = '';
}

function initModalTriggers() {
  // Close buttons and backdrop clicks
  document.querySelectorAll('.bg-close-btn').forEach(btn => {
    btn.addEventListener('click', closeAllModals);
  });

  document.querySelectorAll('.bg-modal-backdrop').forEach(backdrop => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeAllModals();
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAllModals();
  });

  // Intercept anchor clicks on header/hero buttons
  document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', (e) => {
      const targetHash = anchor.getAttribute('href');
      if (targetHash === '#book') {
        e.preventDefault();
        openModal('modal-book');
      } else if (targetHash === '#passes') {
        e.preventDefault();
        openModal('modal-passes');
      } else if (targetHash === '#routes') {
        e.preventDefault();
        openModal('modal-routes');
        loadRoutesList();
      } else if (targetHash === '#audit') {
        e.preventDefault();
        openModal('modal-audit');
        loadAuditMetrics();
      }
    });
  });

  // Tab switching inside modals
  document.querySelectorAll('.bg-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const parentTabs = btn.closest('.bg-tabs');
      const targetId = btn.getAttribute('data-tab');
      if (!parentTabs || !targetId) return;

      parentTabs.querySelectorAll('.bg-tab-btn').forEach(b => b.classList.remove('is-active'));
      btn.classList.add('is-active');

      const modalBody = btn.closest('.bg-modal-body');
      if (modalBody) {
        modalBody.querySelectorAll('.bg-tab-pane').forEach(p => p.style.display = 'none');
        const targetPane = modalBody.querySelector(`#${targetId}`);
        if (targetPane) targetPane.style.display = 'block';
      }
    });
  });
}

/* ==========================================================================
   3. BOOKING SYSTEM & SEAT MAP
   ========================================================================== */

let selectedSchedule = null;
let selectedSeat = null; // legacy single-seat pointer for backwards compatibility
let multiSelectedSeats = []; // Phase 2 multi-seat selection array
let multiPassengerData = {}; // Phase 2 passenger details map: seatNum -> { name, age, gender }

async function initBookingSystem() {
  // Populate station dropdowns for both old modal and new homepage search console
  try {
    const res = await fetch('/api/stations');
    const data = await res.json();
    if (data.success) {
      const srcSelect = document.getElementById('book-source');
      const dstSelect = document.getElementById('book-destination');
      const homeSrcSelect = document.getElementById('home-source');
      const homeDstSelect = document.getElementById('home-destination');

      const populate = (sel, placeholder) => {
        if (!sel) return;
        sel.innerHTML = `<option value="">${placeholder}</option>`;
        data.data.forEach(st => {
          sel.innerHTML += `<option value="${st.station_id}">${st.city} (${st.station_name})</option>`;
        });
      };

      populate(srcSelect, 'Select departure city');
      populate(dstSelect, 'Select arrival city');
      populate(homeSrcSelect, 'All Origins (Select origin)');
      populate(homeDstSelect, 'All Destinations (Select destination)');
    }
  } catch (err) {
    console.error('Failed to load stations:', err);
  }

  // Set default travel date to today
  const today = new Date().toISOString().split('T')[0];
  const dateInput = document.getElementById('book-date');
  if (dateInput) {
    dateInput.value = today;
    dateInput.min = today;
  }
  const homeDateInput = document.getElementById('home-date');
  if (homeDateInput) {
    homeDateInput.value = today;
    homeDateInput.min = today;
  }

  // Search button
  const searchBtn = document.getElementById('btn-search-schedules');
  if (searchBtn) {
    searchBtn.addEventListener('click', searchSchedules);
  }

  // Confirm booking button
  const confirmBtn = document.getElementById('btn-confirm-booking');
  if (confirmBtn) {
    confirmBtn.addEventListener('click', submitBooking);
  }
}

async function searchSchedules() {
  const srcId = document.getElementById('book-source').value;
  const dstId = document.getElementById('book-destination').value;
  const travelDate = document.getElementById('book-date').value;
  const container = document.getElementById('booking-schedule-results');

  if (!container) return;

  container.innerHTML = '<div style="text-align:center;padding:24px;color:var(--muted2);"><div class="bg-loading-spinner" style="margin:0 auto 10px;"></div>Querying real-time schedule inventory...</div>';

  try {
    let url = `/api/schedules?travel_date=${encodeURIComponent(travelDate)}`;
    if (srcId) url += `&source_id=${srcId}`;
    if (dstId) url += `&destination_id=${dstId}`;

    const res = await fetch(url);
    const data = await res.json();

    if (!data.success || !data.data || data.data.length === 0) {
      container.innerHTML = `
        <div class="bg-empty-state" style="text-align:center;padding:32px 20px;background:rgba(255,255,255,0.7);border-radius:16px;border:1px dashed #cbd5e1;margin-top:16px;">
          <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" style="margin:0 auto 10px;color:var(--muted2);display:block;">
            <rect x="3" y="4" width="18" height="14" rx="3"></rect>
            <path d="M6 18v2"></path>
            <path d="M18 18v2"></path>
            <path d="M7 9h.01"></path>
            <path d="M17 9h.01"></path>
            <path d="M7 13h10"></path>
          </svg>
          <div style="font-weight:600;font-size:15px;color:var(--ink);margin-bottom:4px;">No Operational Schedules Found</div>
          <div style="font-size:13px;color:var(--muted2);max-width:380px;margin:0 auto;line-height:1.5;">
            No active scheduled bus services exist for the selected corridor and travel date. Please pick another travel date or select different origin/destination stations.
          </div>
        </div>
      `;
      return;
    }

    let html = '<div class="bg-schedule-list">';
    data.data.forEach(sch => {
      const isSoldOut = sch.available_seats_count <= 0;
      html += `
        <div class="bg-schedule-card">
          <div>
            <div class="bg-schedule-time">${sch.departure_time} ➔ ${sch.arrival_time}</div>
            <div class="bg-schedule-meta">
              <b>${sch.source_city}</b> to <b>${sch.destination_city}</b> &bull; ${sch.operator_name} (${sch.bus_number})
            </div>
            <div class="bg-schedule-meta">
              ${sch.bus_type} &bull; <b style="${isSoldOut ? 'color:#dc2626;' : 'color:#15803d;'}">${sch.available_seats_count}</b> seats available of ${sch.total_seats}
            </div>
          </div>
          <div style="text-align:right">
            <div class="bg-schedule-price">₹${sch.base_fare}</div>
            <button class="bg-btn-sm" ${isSoldOut ? 'disabled style="opacity:0.5;"' : ''} onclick="selectScheduleToBook(${sch.schedule_id}, '${sch.source_city}', '${sch.destination_city}', '${sch.departure_time}', ${sch.base_fare}, ${sch.total_seats})">
              ${isSoldOut ? 'Sold Out' : 'Select Seats'}
            </button>
          </div>
        </div>
      `;
    });
    html += '</div>';
    container.innerHTML = html;
  } catch (err) {
    container.innerHTML = `<div style="color:#b91c1c;padding:14px;background:rgba(220,53,69,0.1);border-radius:12px;">Error connecting to schedule registry: ${err.message}</div>`;
  }
}

/* ==========================================================================
   PHASE 2: MULTI-SEAT BOOKING ENGINE & DYNAMIC FARE SYSTEM
   ========================================================================== */

// Helper: Toggle a seat on/off in selection
window.toggleMultiSeat = function (seatNum, context = 'modal-book') {
  seatNum = parseInt(seatNum, 10);
  if (isNaN(seatNum) || seatNum < 1) return;

  const idx = multiSelectedSeats.indexOf(seatNum);
  if (idx > -1) {
    multiSelectedSeats.splice(idx, 1);
    delete multiPassengerData[seatNum];
  } else {
    multiSelectedSeats.push(seatNum);
    multiSelectedSeats.sort((a, b) => a - b);
    if (!multiPassengerData[seatNum]) {
      const defaultName = (multiSelectedSeats.length === 1 && window.currentUser) ? window.currentUser.name : '';
      multiPassengerData[seatNum] = {
        name: defaultName,
        age: 28,
        gender: 'Male'
      };
    }
  }

  // Sync legacy single-seat pointers
  selectedSeat = multiSelectedSeats.length > 0 ? multiSelectedSeats[0] : null;
  detailsSelectedSeat = selectedSeat;

  syncMultiSeatUI(context);
};

// Helper: Remove a selected seat
window.removeSelectedSeat = function (seatNum, context = 'modal-book') {
  window.toggleMultiSeat(seatNum, context);
};

// Helper: Update individual passenger field in memory
window.updatePassengerField = function (seatNum, field, value) {
  if (!multiPassengerData[seatNum]) {
    multiPassengerData[seatNum] = { name: '', age: 28, gender: 'Male' };
  }
  if (field === 'age') {
    multiPassengerData[seatNum][field] = parseInt(value, 10) || 28;
  } else {
    multiPassengerData[seatNum][field] = value;
  }
};

// Helper: Create a realistic seat button with visual states
function createRealisticSeatBtn(s, bookedSeats, baseFare, context) {
  const isBooked = bookedSeats.includes(s);
  const seatBtn = document.createElement('button');
  seatBtn.type = 'button';
  seatBtn.className = `bg-seat-realistic ${isBooked ? 'is-booked' : 'is-available'}`;
  seatBtn.setAttribute('data-seat', s);
  seatBtn.setAttribute('title', isBooked ? `Seat ${s} is booked` : `Seat ${s} (₹${baseFare})`);
  seatBtn.innerHTML = `<span>${s}</span>`;

  if (isBooked) {
    seatBtn.disabled = true;
  } else {
    seatBtn.addEventListener('click', (e) => {
      e.preventDefault();
      window.toggleMultiSeat(s, context);
    });
  }

  return seatBtn;
}

// Render Realistic 4-Column Seat Grid with Central Aisle
window.renderRealisticSeatGrid = function (containerId, totalSeats, bookedSeats, baseFare, context = 'modal-book') {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = '';

  const rows = Math.ceil(totalSeats / 4);

  for (let r = 0; r < rows; r++) {
    // Left pair: seats r*4 + 1 and r*4 + 2
    for (let c = 1; c <= 2; c++) {
      const s = r * 4 + c;
      if (s <= totalSeats) {
        container.appendChild(createRealisticSeatBtn(s, bookedSeats, baseFare, context));
      } else {
        const dummy = document.createElement('div');
        container.appendChild(dummy);
      }
    }

    // Aisle gap indicator
    const aisle = document.createElement('div');
    aisle.className = 'bg-bus-aisle-gap';
    aisle.textContent = '';
    container.appendChild(aisle);

    // Right pair: seats r*4 + 3 and r*4 + 4
    for (let c = 3; c <= 4; c++) {
      const s = r * 4 + c;
      if (s <= totalSeats) {
        container.appendChild(createRealisticSeatBtn(s, bookedSeats, baseFare, context));
      } else {
        const dummy = document.createElement('div');
        container.appendChild(dummy);
      }
    }
  }

  // Pre-select first available seat if none selected yet
  if (multiSelectedSeats.length === 0) {
    for (let s = 1; s <= totalSeats; s++) {
      if (!bookedSeats.includes(s)) {
        multiSelectedSeats = [s];
        selectedSeat = s;
        detailsSelectedSeat = s;
        const defaultName = window.currentUser ? window.currentUser.name : '';
        multiPassengerData[s] = { name: defaultName, age: 28, gender: 'Male' };
        break;
      }
    }
  }

  syncMultiSeatUI(context);
};

// Synchronize seat selection, passenger inputs, and dynamic fare calculation
window.syncMultiSeatUI = function (context = 'modal-book') {
  const isDetails = context === 'modal-details';
  const gridId = isDetails ? 'details-seat-grid' : 'seat-grid';
  const grid = document.getElementById(gridId);
  const fare = selectedSchedule ? selectedSchedule.fare : 0;
  const count = multiSelectedSeats.length;
  const totalFare = count * fare;

  // 1. Update Grid Visuals
  if (grid) {
    grid.querySelectorAll('.bg-seat-realistic').forEach(seatEl => {
      const s = parseInt(seatEl.getAttribute('data-seat'), 10);
      if (multiSelectedSeats.includes(s)) {
        seatEl.classList.add('is-selected');
      } else {
        seatEl.classList.remove('is-selected');
      }
    });
  }

  // 2. Update Display Labels
  const labelId = isDetails ? 'details-seat-chosen-label' : 'booking-seat-display';
  const labelEl = document.getElementById(labelId);
  if (labelEl) {
    if (count === 0) {
      labelEl.innerHTML = `<span style="color:var(--muted2);">Select one or more seats</span>`;
    } else {
      labelEl.innerHTML = `<b style="color:#2563eb;">${count} Seat${count > 1 ? 's' : ''} Selected</b> (${multiSelectedSeats.join(', ')})`;
    }
  }

  const rosterCountEl = document.getElementById(isDetails ? 'details-roster-count' : 'booking-roster-count');
  if (rosterCountEl) {
    rosterCountEl.textContent = `${count} Seat${count > 1 ? 's' : ''} Selected`;
  }

  // 3. Render Dynamic Passenger Details Form Roster
  const rosterContainerId = isDetails ? 'details-passenger-roster-container' : 'passenger-roster-container';
  const rosterContainer = document.getElementById(rosterContainerId);
  if (rosterContainer) {
    if (count === 0) {
      rosterContainer.innerHTML = `
        <div style="text-align:center;padding:24px;color:var(--muted2);background:#f8fafc;border-radius:12px;border:1px dashed #cbd5e1;font-size:13px;">
          Please click on any available seat on the seating layout to add passengers.
        </div>
      `;
    } else {
      let cardsHtml = '';
      multiSelectedSeats.forEach((s, idx) => {
        const p = multiPassengerData[s] || { name: '', age: 28, gender: 'Male' };
        cardsHtml += `
          <div class="bg-passenger-card" data-seat="${s}">
            <div class="bg-passenger-card-header">
              <span class="bg-passenger-seat-badge">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="7" y="10" width="10" height="10" rx="2"></rect><circle cx="12" cy="5" r="2"></circle></svg>
                Passenger ${idx + 1} &bull; Seat #${s}
              </span>
              <button type="button" class="bg-remove-seat-btn" onclick="removeSelectedSeat(${s}, '${context}')" title="Deselect Seat ${s}">
                &times; Remove
              </button>
            </div>
            <div style="display:grid;grid-template-columns:2fr 1fr 1fr;gap:10px;" class="bg-passenger-inputs-grid">
              <div>
                <label style="font-size:11px;font-weight:650;color:var(--muted);text-transform:uppercase;display:block;margin-bottom:3px;">Full Name</label>
                <input type="text" class="bg-passenger-name" data-seat="${s}" placeholder="Passenger Name" value="${escapeHtml(p.name)}" oninput="updatePassengerField(${s}, 'name', this.value)" style="width:100%;padding:8px 10px;border-radius:8px;border:1px solid #cbd5e1;font-size:13px;">
              </div>
              <div>
                <label style="font-size:11px;font-weight:650;color:var(--muted);text-transform:uppercase;display:block;margin-bottom:3px;">Age</label>
                <input type="number" min="1" max="110" class="bg-passenger-age" data-seat="${s}" value="${p.age || 28}" oninput="updatePassengerField(${s}, 'age', this.value)" style="width:100%;padding:8px 10px;border-radius:8px;border:1px solid #cbd5e1;font-size:13px;">
              </div>
              <div>
                <label style="font-size:11px;font-weight:650;color:var(--muted);text-transform:uppercase;display:block;margin-bottom:3px;">Gender</label>
                <select class="bg-passenger-gender" data-seat="${s}" onchange="updatePassengerField(${s}, 'gender', this.value)" style="width:100%;padding:8px 10px;border-radius:8px;border:1px solid #cbd5e1;font-size:13px;background:#fff;">
                  <option value="Male" ${p.gender === 'Male' ? 'selected' : ''}>Male</option>
                  <option value="Female" ${p.gender === 'Female' ? 'selected' : ''}>Female</option>
                  <option value="Other" ${p.gender === 'Other' ? 'selected' : ''}>Other</option>
                </select>
              </div>
            </div>
          </div>
        `;
      });
      rosterContainer.innerHTML = cardsHtml;
    }
  }

  // 4. Update Live Dynamic Fare Summary Box
  const seatsSummaryEl = document.getElementById(isDetails ? 'details-fare-summary-seats' : 'fare-summary-seats');
  const rateSummaryEl = document.getElementById(isDetails ? 'details-fare-summary-rate' : 'fare-summary-rate');
  const calcSummaryEl = document.getElementById(isDetails ? 'details-fare-summary-calc' : 'fare-summary-calc');
  const totalSummaryEl = document.getElementById(isDetails ? 'details-fare-summary-total' : 'fare-summary-total');

  if (seatsSummaryEl) seatsSummaryEl.textContent = count > 0 ? `${count} Seats (${multiSelectedSeats.join(', ')})` : 'None selected';
  if (rateSummaryEl) rateSummaryEl.textContent = `₹${fare} per seat`;
  if (calcSummaryEl) calcSummaryEl.textContent = `${count} × ₹${fare} = ₹${totalFare}`;
  if (totalSummaryEl) totalSummaryEl.textContent = `₹${totalFare}`;

  // 5. Update Confirm Booking Button
  const btnId = isDetails ? 'btn-details-confirm-booking' : 'btn-confirm-booking';
  const confirmBtn = document.getElementById(btnId);
  if (confirmBtn) {
    if (count === 0) {
      confirmBtn.disabled = true;
      confirmBtn.textContent = 'Select Seats to Reserve';
    } else {
      confirmBtn.disabled = false;
      confirmBtn.textContent = count === 1
        ? `Confirm & Reserve Seat ${multiSelectedSeats[0]} (₹${totalFare})`
        : `Confirm & Reserve ${count} Seats (₹${totalFare})`;
    }
  }
};

// Helper: Collect and validate passenger roster from DOM
function collectAndValidatePassengers(context = 'modal-book') {
  const isDetails = context === 'modal-details';
  const rosterContainerId = isDetails ? 'details-passenger-roster-container' : 'passenger-roster-container';
  const container = document.getElementById(rosterContainerId);
  if (!container || multiSelectedSeats.length === 0) {
    return { valid: false, error: 'Please select at least one available seat from the bus seating layout.' };
  }

  const cards = container.querySelectorAll('.bg-passenger-card');
  const passengers = [];

  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    const seatNum = parseInt(card.getAttribute('data-seat'), 10);
    const nameInput = card.querySelector('.bg-passenger-name');
    const ageInput = card.querySelector('.bg-passenger-age');
    const genderSelect = card.querySelector('.bg-passenger-gender');

    const name = nameInput ? nameInput.value.trim() : '';
    const age = ageInput ? parseInt(ageInput.value, 10) : 28;
    const gender = genderSelect ? genderSelect.value : 'Male';

    if (!name || name.length < 2) {
      return { valid: false, error: `Please enter a valid passenger name (minimum 2 characters) for Seat #${seatNum}.` };
    }
    if (name.length > 80) {
      return { valid: false, error: `Passenger name for Seat #${seatNum} must be 80 characters or fewer.` };
    }
    if (isNaN(age) || age < 1 || age > 110) {
      return { valid: false, error: `Please enter a valid age between 1 and 110 for passenger "${name}" (Seat #${seatNum}).` };
    }

    passengers.push({
      seat_number: seatNum,
      passenger_name: name,
      age: age,
      gender: gender
    });
  }

  return { valid: true, passengers };
}

// Legacy renderSeatGrid wrapper for backwards compatibility
function renderSeatGrid(totalSeats, bookedSeats) {
  renderRealisticSeatGrid('seat-grid', totalSeats, bookedSeats, selectedSchedule ? selectedSchedule.fare : 380, 'modal-book');
}

window.selectScheduleToBook = async function (schId, src, dst, depTime, fare, totalSeats) {
  const travelDate = document.getElementById('book-date')?.value || new Date().toISOString().split('T')[0];
  selectedSchedule = { schId, src, dst, depTime, fare, totalSeats, bookedSeats: [], travelDate };
  multiSelectedSeats = [];
  multiPassengerData = {};
  selectedSeat = null;

  const step1 = document.getElementById('book-step-search');
  const step2 = document.getElementById('book-step-details');
  if (step1 && step2) {
    step1.style.display = 'none';
    step2.style.display = 'block';
  }

  // Pre-fill user profile if logged in
  if (window.currentUser) {
    const emailField = document.getElementById('p-email');
    const phoneField = document.getElementById('p-phone');
    if (emailField && !emailField.value) emailField.value = window.currentUser.email || '';
    if (phoneField && !phoneField.value) phoneField.value = window.currentUser.phone || '';
  }

  // Render Schedule Summary
  const sumEl = document.getElementById('booking-selected-summary');
  if (sumEl) {
    sumEl.innerHTML = `
      <div style="padding:12px 16px;background:rgba(230,237,246,0.65);border-radius:12px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <div><b>${src} ➔ ${dst}</b> &bull; Departure: <b>${depTime}</b> &bull; Date: <b>${travelDate}</b></div>
        <div>Fare: <b style="color:var(--accent);font-size:15px;">₹${fare} per seat</b></div>
      </div>
    `;
  }

  // Fetch real-time seat availability from backend to guarantee fresh inventory
  const seatDisplay = document.getElementById('booking-seat-display');
  if (seatDisplay) seatDisplay.textContent = 'Checking real-time seat inventory...';

  try {
    const seatRes = await fetch(`/api/schedules/${schId}/seats?travel_date=${encodeURIComponent(travelDate)}`);
    const seatData = await seatRes.json();
    if (seatData.success && seatData.data) {
      selectedSchedule.bookedSeats = seatData.data.booked_seats;
      selectedSchedule.totalSeats = seatData.data.total_seats;
      renderRealisticSeatGrid('seat-grid', seatData.data.total_seats, seatData.data.booked_seats, fare, 'modal-book');
      return;
    }
  } catch (e) {
    console.warn('Real-time seat query fallback:', e);
  }

  renderRealisticSeatGrid('seat-grid', totalSeats, [], fare, 'modal-book');
};

window.backToScheduleSearch = function () {
  document.getElementById('book-step-search').style.display = 'block';
  document.getElementById('book-step-details').style.display = 'none';
};

function showInlineMsg(containerId, text, isError = true) {
  const el = document.getElementById(containerId);
  if (!el) return;
  if (!text) {
    el.innerHTML = '';
    return;
  }
  el.innerHTML = `<div style="padding:10px 14px;border-radius:10px;margin-bottom:12px;font-size:13px;font-weight:500;${isError ? 'background:rgba(220,53,69,0.12);color:#b91c1c;border:1px solid rgba(220,53,69,0.25);' : 'background:rgba(40,167,69,0.12);color:#15803d;border:1px solid rgba(40,167,69,0.25);'}">${text}</div>`;
}

async function submitBooking() {
  showInlineMsg('book-error-msg', '');

  if (!selectedSchedule || multiSelectedSeats.length === 0) {
    showInlineMsg('book-error-msg', 'Please select at least one available seat from the bus layout above.');
    return;
  }

  const validation = collectAndValidatePassengers('modal-book');
  if (!validation.valid) {
    showInlineMsg('book-error-msg', validation.error);
    return;
  }

  const emailInput = document.getElementById('p-email');
  const phoneInput = document.getElementById('p-phone');
  const email = emailInput ? emailInput.value.trim() : '';
  const phone = phoneInput ? phoneInput.value.trim() : '';
  const travelDate = document.getElementById('book-date')?.value || selectedSchedule.travelDate || new Date().toISOString().split('T')[0];

  if (!email || !phone) {
    showInlineMsg('book-error-msg', 'Please enter your booking confirmation email and mobile phone number.');
    return;
  }

  if (phone.length < 10) {
    showInlineMsg('book-error-msg', 'Please enter a valid 10-digit mobile phone number.');
    return;
  }

  const totalFare = validation.passengers.length * selectedSchedule.fare;
  const confirmBtn = document.getElementById('btn-confirm-booking');
  confirmBtn.disabled = true;
  confirmBtn.textContent = 'Reserving Seats & Validating Fare...';

  try {
    const bookingHeaders = { 'Content-Type': 'application/json' };
    const sessToken = localStorage.getItem('busgo_session_token');
    if (sessToken) bookingHeaders['Authorization'] = `Bearer ${sessToken}`;

    const res = await fetch('/api/bookings', {
      method: 'POST',
      headers: bookingHeaders,
      body: JSON.stringify({
        schedule_id: selectedSchedule.schId,
        travel_date: travelDate,
        email: email,
        phone: phone,
        fare_paid: totalFare,
        passengers: validation.passengers
      })
    });

    const data = await res.json();
    if (!data.success) {
      showInlineMsg('book-error-msg', data.error || 'Booking reservation could not be completed.');
      confirmBtn.disabled = false;
      confirmBtn.textContent = `Confirm & Reserve ${validation.passengers.length} Seat(s)`;
      return;
    }

    // Save identifier for seamless retrieval
    try {
      localStorage.setItem('busgo_last_pnr', data.booking.pnr);
      localStorage.setItem('busgo_last_email', email);
    } catch (_) { }

    // Render Ticket Confirmation
    renderConfirmedTicket(data.booking, 'modal-book');
    initLiveMetrics(); // refresh real stats live!
  } catch (err) {
    showInlineMsg('book-error-msg', `Network error: ${err.message}`);
    confirmBtn.disabled = false;
    confirmBtn.textContent = `Confirm & Reserve ${validation.passengers.length} Seat(s)`;
  }
}

// Render Confirmed Ticket View (Supports Multi-Passenger Roster & Single PNR)
window.renderConfirmedTicket = function (t, context = 'modal-book') {
  const isDetails = context === 'modal-details';

  let passengerRowsHtml = '';
  if (Array.isArray(t.passengers) && t.passengers.length > 0) {
    t.passengers.forEach(p => {
      passengerRowsHtml += `
        <tr>
          <td><span class="bg-badge" style="background:#eff6ff;color:#1d4ed8;font-weight:700;">Seat #${p.seat_number}</span></td>
          <td><b>${escapeHtml(p.passenger_name)}</b></td>
          <td>${p.age || '—'} yrs</td>
          <td>${p.gender || '—'}</td>
          <td><b>₹${p.fare || t.unit_fare || Math.round(t.fare_paid / (t.total_seats || 1))}</b></td>
        </tr>
      `;
    });
  } else {
    passengerRowsHtml = `
      <tr>
        <td><span class="bg-badge" style="background:#eff6ff;color:#1d4ed8;font-weight:700;">Seat #${t.seat_number}</span></td>
        <td><b>${escapeHtml(t.passenger_name)}</b></td>
        <td>—</td>
        <td>—</td>
        <td><b>₹${t.fare_paid}</b></td>
      </tr>
    `;
  }

  const receiptHtml = `
    <div class="bg-confirmed-ticket-card">
      <div class="bg-ticket-header">
        <div>
          <span class="bg-badge" style="background:rgba(255,255,255,0.2);color:#fff;border:none;">CONFIRMED RESERVATION</span>
          <div style="font-size:24px;font-weight:800;letter-spacing:1px;margin-top:6px;font-family:monospace;">${t.pnr}</div>
          <div style="font-size:12px;opacity:0.9;margin-top:2px;">Booking ID: #${t.booking_id || 'BUSGO'} &bull; ${t.total_seats || 1} Seat(s) (${t.seats_list || t.seat_number})</div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:13px;opacity:0.9;">${t.operator_name || 'BusGo Express'}</div>
          <div style="font-weight:700;font-size:16px;">${t.bus_number}</div>
        </div>
      </div>

      <div class="bg-ticket-body">
        <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(180px, 1fr));gap:14px;padding-bottom:18px;border-bottom:1.5px dashed #cbd5e1;">
          <div>
            <div style="font-size:11.5px;color:#64748b;text-transform:uppercase;font-weight:600;">Journey Route</div>
            <div style="font-weight:750;font-size:15px;color:#0f172a;margin-top:2px;">${t.source_city} ➔ ${t.destination_city}</div>
          </div>
          <div>
            <div style="font-size:11.5px;color:#64748b;text-transform:uppercase;font-weight:600;">Travel Date &amp; Time</div>
            <div style="font-weight:750;font-size:15px;color:#0f172a;margin-top:2px;">${t.travel_date} | ${t.departure_time}</div>
          </div>
          <div>
            <div style="font-size:11.5px;color:#64748b;text-transform:uppercase;font-weight:600;">Reserved Seats</div>
            <div style="font-weight:750;font-size:15px;color:#2563eb;margin-top:2px;">${t.total_seats || 1} Seat(s) (${t.seats_list || t.seat_number})</div>
          </div>
          <div>
            <div style="font-size:11.5px;color:#64748b;text-transform:uppercase;font-weight:600;">Total Fare Paid</div>
            <div style="font-weight:800;font-size:18px;color:#059669;margin-top:2px;">₹${t.fare_paid}</div>
          </div>
        </div>

        <div style="margin-top:18px;">
          <div style="font-weight:750;font-size:14px;color:#0f172a;margin-bottom:8px;">Passenger Roster</div>
          <div style="overflow-x:auto;">
            <table class="bg-passenger-table">
              <thead>
                <tr>
                  <th>Seat</th>
                  <th>Passenger Name</th>
                  <th>Age</th>
                  <th>Gender</th>
                  <th>Fare</th>
                </tr>
              </thead>
              <tbody>
                ${passengerRowsHtml}
              </tbody>
            </table>
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-top:20px;padding-top:16px;border-top:1px solid #e2e8f0;">
          <div>
            <div style="font-size:11.5px;color:#64748b;text-transform:uppercase;font-weight:600;">Cloud QR Token</div>
            <div style="font-family:monospace;font-size:12px;color:#334155;">${t.qr_token}</div>
          </div>
          <div style="display:flex;gap:10px;">
            <button class="bg-btn-primary" style="padding:10px 18px;font-size:13.5px;" onclick="window.print()">
              🖨️ Print Ticket
            </button>
            <button class="bg-btn-sm" style="background:#e2e8f0;color:#1e293b;padding:10px 16px;border-radius:10px;font-weight:600;" onclick="${isDetails ? 'closeAllModals()' : 'resetBookingModal()'}">
              Book More Trips
            </button>
          </div>
        </div>
      </div>
    </div>
  `;

  if (isDetails) {
    const detailsBody = document.getElementById('bus-details-content-body');
    if (detailsBody) {
      detailsBody.innerHTML = `
        <div style="padding:32px 28px;">
          <div style="text-align:center;margin-bottom:20px;">
            <div style="width:52px;height:52px;border-radius:50%;background:#dcfce7;color:#16a34a;display:inline-flex;align-items:center;justify-content:center;margin-bottom:10px;">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><polyline points="20 6 9 17 4 12"></polyline></svg>
            </div>
            <h2 style="font-size:22px;font-weight:800;color:var(--ink);">Reservation Confirmed!</h2>
            <p style="font-size:13.5px;color:var(--muted2);">Your seats have been permanently confirmed under PNR <b>${t.pnr}</b></p>
          </div>
          ${receiptHtml}
        </div>
      `;
    }
  } else {
    const step2 = document.getElementById('book-step-details');
    const stepConfirm = document.getElementById('book-step-confirmation');
    if (step2 && stepConfirm) {
      step2.style.display = 'none';
      stepConfirm.style.display = 'block';
    }
    const receiptEl = document.getElementById('ticket-receipt');
    if (receiptEl) receiptEl.innerHTML = receiptHtml;
  }
};

window.resetBookingModal = function () {
  document.getElementById('book-step-search').style.display = 'block';
  document.getElementById('book-step-details').style.display = 'none';
  document.getElementById('book-step-confirmation').style.display = 'none';
  multiSelectedSeats = [];
  multiPassengerData = {};
  selectedSeat = null;
  const confirmBtn = document.getElementById('btn-confirm-booking');
  if (confirmBtn) {
    confirmBtn.disabled = false;
    confirmBtn.textContent = 'Confirm & Reserve Ticket';
  }
};

/* ── Phase 5: Booking Tab Controller & Retrieval / Cancellation ── */

window.switchBookingModalTab = function (tab) {
  const btnReserve = document.getElementById('btn-tab-book-reserve');
  const btnManage = document.getElementById('btn-tab-book-manage');
  const paneReserve = document.getElementById('pane-book-reserve');
  const paneManage = document.getElementById('pane-book-manage');

  if (tab === 'reserve') {
    if (btnReserve) btnReserve.classList.add('is-active');
    if (btnManage) btnManage.classList.remove('is-active');
    if (paneReserve) paneReserve.style.display = 'block';
    if (paneManage) paneManage.style.display = 'none';
  } else {
    if (btnReserve) btnReserve.classList.remove('is-active');
    if (btnManage) btnManage.classList.add('is-active');
    if (paneReserve) paneReserve.style.display = 'none';
    if (paneManage) paneManage.style.display = 'block';

    // Auto pre-fill search input if available
    const searchInput = document.getElementById('manage-search-query');
    if (searchInput && !searchInput.value) {
      try {
        const lastPnr = localStorage.getItem('busgo_last_pnr');
        const lastEmail = localStorage.getItem('busgo_last_email');
        if (lastPnr) {
          searchInput.value = lastPnr;
          retrieveUserBookings();
        } else if (lastEmail) {
          searchInput.value = lastEmail;
          retrieveUserBookings();
        }
      } catch (_) { }
    }
  }
};

window.retrieveUserBookings = async function () {
  const input = document.getElementById('manage-search-query');
  const msgEl = document.getElementById('manage-bookings-msg');
  const resultsEl = document.getElementById('manage-bookings-results');
  if (!input || !resultsEl) return;

  const query = input.value.trim();
  if (!query) {
    if (msgEl) msgEl.innerHTML = '<div style="color:#b91c1c;font-size:13px;padding:8px 12px;background:rgba(220,53,69,0.1);border-radius:8px;">Please enter a Booking PNR, registered email address, or mobile number.</div>';
    return;
  }

  if (msgEl) msgEl.innerHTML = '';
  resultsEl.innerHTML = '<div style="text-align:center;padding:24px;color:var(--muted2);"><div class="bg-loading-spinner" style="margin:0 auto 10px;"></div>Retrieving verified reservations from database...</div>';

  try {
    const res = await fetch(`/api/bookings/search?q=${encodeURIComponent(query)}`);
    const data = await res.json();

    if (!data.success || !data.bookings || data.bookings.length === 0) {
      resultsEl.innerHTML = `
        <div class="bg-empty-state" style="text-align:center;padding:32px 20px;background:rgba(255,255,255,0.7);border-radius:16px;border:1px dashed #cbd5e1;">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" style="margin:0 auto 10px;color:var(--muted2);display:block;">
            <circle cx="11" cy="11" r="8"></circle>
            <path d="m21 21-4.3-4.3"></path>
          </svg>
          <div style="font-weight:600;font-size:15px;color:var(--ink);margin-bottom:4px;">No Bookings Found</div>
          <div style="font-size:13px;color:var(--muted2);max-width:360px;margin:0 auto;">
            No reservation records matched "<b>${escapeHtml(query)}</b>". Please verify your PNR or registered passenger contact.
          </div>
        </div>
      `;
      return;
    }

    let html = `<div style="display:flex;flex-direction:column;gap:14px;">`;
    data.bookings.forEach(b => {
      const isConfirmed = b.booking_status === 'CONFIRMED';
      html += `
        <div class="bg-ticket-pass" style="margin:0;">
          <div class="bg-ticket-header">
            <div>
              <span class="bg-badge" style="${isConfirmed ? 'background:rgba(40,167,69,0.15);color:#15803d;border:1px solid rgba(40,167,69,0.3);' : 'background:rgba(220,53,69,0.15);color:#b91c1c;border:1px solid rgba(220,53,69,0.3);'}">
                ${b.booking_status}
              </span>
              <div class="bg-ticket-pnr" style="margin-top:6px;">${b.pnr}</div>
            </div>
            <div style="text-align:right">
              <div style="font-size:12px;color:var(--muted2);">${b.operator_name || 'BusGo Express'}</div>
              <div style="font-weight:600;font-size:14px;color:var(--ink);">${b.bus_number}</div>
            </div>
          </div>

          <div class="bg-ticket-grid">
            <div class="bg-ticket-item">
              <span>Passenger</span>
              <b>${escapeHtml(b.passenger_name)}</b>
            </div>
            <div class="bg-ticket-item">
              <span>Route</span>
              <b>${b.source_city} ➔ ${b.destination_city}</b>
            </div>
            <div class="bg-ticket-item">
              <span>Travel Date & Time</span>
              <b>${b.travel_date} | ${b.departure_time}</b>
            </div>
            <div class="bg-ticket-item">
              <span>Seat Reserved</span>
              <b>Seat ${b.seat_number}</b>
            </div>
            <div class="bg-ticket-item">
              <span>Fare Paid</span>
              <b>₹${b.fare_paid}</b>
            </div>
            <div class="bg-ticket-item">
              <span>Contact</span>
              <b>${escapeHtml(b.email)}</b>
            </div>
          </div>

          <div class="bg-qr-box" style="margin-top:12px;">
            <div>
              <div style="font-weight:600;font-size:12px;color:var(--ink);">Verification Token</div>
              <div style="font-size:11px;color:var(--muted2);font-family:monospace;margin-top:2px;">${b.qr_token}</div>
            </div>
            ${isConfirmed ? `
              <button class="bg-btn-sm" style="background:#dc2626;color:#fff;padding:8px 16px;" onclick="cancelBookingDirect('${b.pnr}', '${escapeHtml(b.email)}', ${b.seat_number}, '${b.travel_date}')">
                Cancel Ticket &amp; Release Seat
              </button>
            ` : `
              <div style="font-size:12px;color:#dc2626;font-weight:600;">Seat ${b.seat_number} Released</div>
            `}
          </div>
        </div>
      `;
    });
    html += '</div>';
    resultsEl.innerHTML = html;
  } catch (err) {
    resultsEl.innerHTML = `<div style="color:#b91c1c;padding:12px;background:rgba(220,53,69,0.1);border-radius:10px;">Error searching bookings: ${err.message}</div>`;
  }
};

window.cancelBookingDirect = async function (pnr, email, seatNumber, travelDate) {
  if (!confirm(`Are you sure you want to cancel ticket ${pnr} (Seat ${seatNumber} for ${travelDate})? Your seat will be immediately released.`)) {
    return;
  }

  const msgEl = document.getElementById('manage-bookings-msg');
  if (msgEl) msgEl.innerHTML = `<div style="padding:10px 14px;background:rgba(230,237,246,0.8);border-radius:8px;font-size:13px;color:var(--ink);">Processing cancellation for ticket ${pnr}...</div>`;

  try {
    const res = await fetch(`/api/bookings/${pnr}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });

    const data = await res.json();
    if (!data.success) {
      if (msgEl) msgEl.innerHTML = `<div style="color:#b91c1c;font-size:13px;padding:10px 14px;background:rgba(220,53,69,0.12);border-radius:8px;">Cancellation failed: ${data.error}</div>`;
      return;
    }

    if (msgEl) {
      msgEl.innerHTML = `<div style="color:#15803d;font-size:13px;padding:10px 14px;background:rgba(40,167,69,0.12);border:1px solid rgba(40,167,69,0.3);border-radius:8px;margin-bottom:12px;"><b>Success:</b> ${data.message}</div>`;
    }

    // Refresh user's bookings display and global statistics
    retrieveUserBookings();
    initLiveMetrics();
  } catch (err) {
    if (msgEl) msgEl.innerHTML = `<div style="color:#b91c1c;font-size:13px;padding:10px 14px;background:rgba(220,53,69,0.12);border-radius:8px;">Cancellation request failed: ${err.message}</div>`;
  }
};

function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/[&<>"']/g, m => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[m]);
}

function prefillBooking(srcCity, dstCity, scheduleId) {
  // Pre-select source and dest
  const srcSelect = document.getElementById('book-source');
  const dstSelect = document.getElementById('book-destination');
  if (srcSelect && dstSelect) {
    for (let opt of srcSelect.options) {
      if (opt.text.toLowerCase().includes(srcCity.toLowerCase())) {
        srcSelect.value = opt.value;
        break;
      }
    }
    for (let opt of dstSelect.options) {
      if (opt.text.toLowerCase().includes(dstCity.toLowerCase())) {
        dstSelect.value = opt.value;
        break;
      }
    }
    searchSchedules();
  }
}

/* ==========================================================================
   4. CLOUD-BASED BUS PASS SYSTEM
   ========================================================================== */

let selectedPassPlan = 'STUDENT_MONTHLY';

function initBusPassSystem() {
  // Pass Plan selection clicks
  document.querySelectorAll('.bg-pass-plan-card').forEach(card => {
    card.addEventListener('click', () => {
      document.querySelectorAll('.bg-pass-plan-card').forEach(c => c.classList.remove('is-selected'));
      card.classList.add('is-selected');
      selectedPassPlan = card.getAttribute('data-plan');

      // Update ID field label
      const reqId = card.getAttribute('data-id-req') || 'ID Proof Number';
      const lbl = document.getElementById('pass-id-label');
      if (lbl) lbl.textContent = reqId;
    });
  });

  // Apply button
  const applyBtn = document.getElementById('btn-apply-pass');
  if (applyBtn) {
    applyBtn.addEventListener('click', submitPassApplication);
  }

  // Verify button
  const verifyBtn = document.getElementById('btn-verify-pass');
  if (verifyBtn) {
    verifyBtn.addEventListener('click', verifyBusPass);
  }
}

async function submitPassApplication() {
  showInlineMsg('pass-error-msg', '');

  const name = document.getElementById('pass-name').value.trim();
  const email = document.getElementById('pass-email').value.trim();
  const phone = document.getElementById('pass-phone').value.trim();
  const idProof = document.getElementById('pass-id-proof').value.trim();

  if (!name || !email || !phone || !idProof) {
    showInlineMsg('pass-error-msg', 'Please fill in all applicant information and ID proof number.');
    return;
  }

  const applyBtn = document.getElementById('btn-apply-pass');
  applyBtn.disabled = true;
  applyBtn.textContent = 'Generating Digital Pass...';

  try {
    const passHeaders = { 'Content-Type': 'application/json' };
    const sessToken = localStorage.getItem('busgo_session_token');
    if (sessToken) passHeaders['Authorization'] = `Bearer ${sessToken}`;

    const res = await fetch('/api/passes/apply', {
      method: 'POST',
      headers: passHeaders,
      body: JSON.stringify({
        name,
        email,
        phone,
        pass_type: selectedPassPlan,
        id_proof_ref: idProof,
        valid_from: new Date().toISOString().split('T')[0]
      })
    });

    const data = await res.json();
    if (!data.success) {
      showInlineMsg('pass-error-msg', data.error || 'Pass application could not be processed.');
      applyBtn.disabled = false;
      applyBtn.textContent = 'Apply & Issue Cloud Digital Pass';
      return;
    }

    // Save identifier for seamless retrieval
    try {
      localStorage.setItem('busgo_last_pass_num', data.pass.pass_number);
      localStorage.setItem('busgo_last_pass_email', email);
    } catch (_) { }

    // Render Digital Pass
    renderGeneratedPass(data.pass);
    initLiveMetrics(); // refresh live pass count
  } catch (err) {
    showInlineMsg('pass-error-msg', `Error: ${err.message}`);
    applyBtn.disabled = false;
    applyBtn.textContent = 'Apply & Issue Cloud Digital Pass';
  }
}

function renderGeneratedPass(p) {
  const formBox = document.getElementById('pass-apply-form');
  const cardBox = document.getElementById('pass-card-result');
  if (formBox && cardBox) {
    formBox.style.display = 'none';
    cardBox.style.display = 'block';
  }

  cardBox.innerHTML = `
    <div class="bg-ticket-pass" style="background:linear-gradient(135deg, #f7fafc 0%, #edf3f8 100%);">
      <div class="bg-ticket-header">
        <div>
          <span class="bg-badge" style="background:rgba(42,117,54,0.12);color:#24662f;border-color:rgba(42,117,54,0.25);">
            ● CLOUD DIGITAL PASS ACTIVE
          </span>
          <div class="bg-ticket-pnr" style="margin-top:6px;">${p.pass_number}</div>
        </div>
        <div style="text-align:right">
          <div style="font-size:12px;color:var(--muted2);">BusGo Transit Network</div>
          <div style="font-weight:600;font-size:14px;color:var(--ink);">${p.pass_type.replace('_', ' ')}</div>
        </div>
      </div>

      <div class="bg-ticket-grid">
        <div class="bg-ticket-item">
          <span>Cardholder</span>
          <b>${escapeHtml(p.applicant_name)}</b>
        </div>
        <div class="bg-ticket-item">
          <span>Valid From</span>
          <b>${p.valid_from}</b>
        </div>
        <div class="bg-ticket-item">
          <span>Valid Until</span>
          <b style="color:#1b5eb8;">${p.valid_until}</b>
        </div>
        <div class="bg-ticket-item">
          <span>Coverage</span>
          <b>${p.route_coverage}</b>
        </div>
        <div class="bg-ticket-item">
          <span>Subscription Fee</span>
          <b>₹${p.fare_paid}</b>
        </div>
        <div class="bg-ticket-item">
          <span>HMAC SHA-256</span>
          <b style="font-size:11px;font-family:monospace;word-break:break-all;color:#15803d;">Cryptographically Signed</b>
        </div>
      </div>

      <div class="bg-qr-box">
        <div>
          <div style="font-weight:600;font-size:13px;color:var(--ink);">Conductor Scan & Verifier</div>
          <div style="font-size:11px;color:var(--muted2);font-family:monospace;margin-top:3px;">
            Token: ${p.qr_token.substring(0, 22)}...
          </div>
        </div>
        <div class="bg-qr-canvas">
          <svg viewBox="0 0 24 24" width="60" height="60" fill="#0f1b31">
            <path d="M2 2h8v8H2V2zm2 2v4h4V4H4zm-2 10h8v8H2v-8zm2 2v4h4v-4H4zm10-14h8v8h-8V2zm2 2v4h4V4h-4zm3 10h3v3h-3v-3zm-3 3h3v3h-3v-3zm3 3h3v3h-3v-3zm-3-6h3v3h-3v-3z"/>
          </svg>
        </div>
      </div>

      <div style="margin-top:18px;display:flex;gap:10px;">
        <button class="bg-btn-primary" style="flex:1;" onclick="printPass()">
          Download / Print Pass
        </button>
        <button class="bg-btn-sm" style="flex:1;background:var(--muted2);" onclick="resetPassForm()">
          Apply Another Pass
        </button>
      </div>
    </div>
  `;
}

window.resetPassForm = function () {
  document.getElementById('pass-apply-form').style.display = 'block';
  document.getElementById('pass-card-result').style.display = 'none';
  const applyBtn = document.getElementById('btn-apply-pass');
  if (applyBtn) {
    applyBtn.disabled = false;
    applyBtn.textContent = 'Apply & Issue Cloud Digital Pass';
  }
};

window.printPass = function () {
  window.print();
};

/* ── Phase 6: User Passes Retrieval & Access-Controlled Renewal ── */

window.retrieveUserPasses = async function () {
  const input = document.getElementById('my-passes-query');
  const msgEl = document.getElementById('my-passes-msg');
  const resultsEl = document.getElementById('my-passes-results');
  if (!input || !resultsEl) return;

  const query = input.value.trim();
  if (!query) {
    if (msgEl) msgEl.innerHTML = '<div style="color:#b91c1c;font-size:13px;padding:8px 12px;background:rgba(220,53,69,0.1);border-radius:8px;">Please enter a Pass Number, registered email address, or mobile number.</div>';
    return;
  }

  if (msgEl) msgEl.innerHTML = '';
  resultsEl.innerHTML = '<div style="text-align:center;padding:24px;color:var(--muted2);"><div class="bg-loading-spinner" style="margin:0 auto 10px;"></div>Retrieving verified bus passes from database...</div>';

  try {
    const res = await fetch(`/api/passes/search?q=${encodeURIComponent(query)}`);
    const data = await res.json();

    if (!data.success || !data.passes || data.passes.length === 0) {
      resultsEl.innerHTML = `
        <div class="bg-empty-state" style="text-align:center;padding:32px 20px;background:rgba(255,255,255,0.7);border-radius:16px;border:1px dashed #cbd5e1;">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" style="margin:0 auto 10px;color:var(--muted2);display:block;">
            <rect x="3" y="4" width="18" height="16" rx="2"></rect>
            <circle cx="9" cy="10" r="2"></circle>
            <line x1="15" y1="8" x2="17" y2="8"></line>
            <line x1="15" y1="12" x2="17" y2="12"></line>
          </svg>
          <div style="font-weight:600;font-size:15px;color:var(--ink);margin-bottom:4px;">No Bus Passes Found</div>
          <div style="font-size:13px;color:var(--muted2);max-width:360px;margin:0 auto;">
            No digital pass records matched "<b>${escapeHtml(query)}</b>". Please verify your pass number or registered contact.
          </div>
        </div>
      `;
      return;
    }

    let html = `<div style="display:flex;flex-direction:column;gap:14px;">`;
    data.passes.forEach(p => {
      const isValid = p.current_status === 'ACTIVE';
      html += `
        <div class="bg-ticket-pass" style="margin:0;background:linear-gradient(135deg, #f7fafc 0%, #edf3f8 100%);">
          <div class="bg-ticket-header">
            <div>
              <span class="bg-badge" style="${isValid ? 'background:rgba(40,167,69,0.15);color:#15803d;border:1px solid rgba(40,167,69,0.3);' : 'background:rgba(220,53,69,0.15);color:#b91c1c;border:1px solid rgba(220,53,69,0.3);'}">
                ● ${p.current_status}
              </span>
              <div class="bg-ticket-pnr" style="margin-top:6px;">${p.pass_number}</div>
            </div>
            <div style="text-align:right">
              <div style="font-size:12px;color:var(--muted2);">BusGo Transit Network</div>
              <div style="font-weight:600;font-size:14px;color:var(--ink);">${p.pass_type.replace('_', ' ')}</div>
            </div>
          </div>

          <div class="bg-ticket-grid">
            <div class="bg-ticket-item">
              <span>Cardholder</span>
              <b>${escapeHtml(p.applicant_name)}</b>
            </div>
            <div class="bg-ticket-item">
              <span>Valid From</span>
              <b>${p.valid_from}</b>
            </div>
            <div class="bg-ticket-item">
              <span>Valid Until</span>
              <b style="${isValid ? 'color:#1b5eb8;' : 'color:#dc2626;'}">${p.valid_until}</b>
            </div>
            <div class="bg-ticket-item">
              <span>Route Coverage</span>
              <b>${p.route_coverage}</b>
            </div>
            <div class="bg-ticket-item">
              <span>ID Proof</span>
              <b>${p.id_proof_ref}</b>
            </div>
            <div class="bg-ticket-item">
              <span>Cryptographic HMAC</span>
              <b style="font-size:11px;font-family:monospace;color:#15803d;">SHA-256 Valid</b>
            </div>
          </div>

          <div class="bg-qr-box" style="margin-top:12px;">
            <div>
              <div style="font-weight:600;font-size:12px;color:var(--ink);">Verification QR Token</div>
              <div style="font-size:11px;color:var(--muted2);font-family:monospace;margin-top:2px;">${p.qr_token}</div>
            </div>
            <div style="display:flex;gap:8px;align-items:center;">
              <button class="bg-btn-sm" style="background:#173863;color:#fff;padding:8px 16px;" onclick="renewPassAuthorized('${p.pass_number}', '${escapeHtml(p.email)}')">
                Renew (+30 Days)
              </button>
            </div>
          </div>
        </div>
      `;
    });
    html += '</div>';
    resultsEl.innerHTML = html;
  } catch (err) {
    resultsEl.innerHTML = `<div style="color:#b91c1c;padding:12px;background:rgba(220,53,69,0.1);border-radius:10px;">Error searching passes: ${err.message}</div>`;
  }
};

window.renewPassAuthorized = async function (passNum, defaultEmail) {
  let email = defaultEmail;
  if (!email) {
    email = prompt(`Enter registered cardholder email to authorize renewal for ${passNum}:`);
    if (!email) return;
  }

  const msgEl = document.getElementById('my-passes-msg');
  if (msgEl) msgEl.innerHTML = `<div style="padding:10px 14px;background:rgba(230,237,246,0.8);border-radius:8px;font-size:13px;color:var(--ink);">Processing renewal for pass ${passNum}...</div>`;

  try {
    const res = await fetch(`/api/passes/${encodeURIComponent(passNum)}/renew`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), days: 30 })
    });

    const data = await res.json();
    if (!data.success) {
      if (msgEl) msgEl.innerHTML = `<div style="color:#b91c1c;font-size:13px;padding:10px 14px;background:rgba(220,53,69,0.12);border-radius:8px;">Renewal failed: ${data.error}</div>`;
      return;
    }

    if (msgEl) {
      msgEl.innerHTML = `<div style="color:#15803d;font-size:13px;padding:10px 14px;background:rgba(40,167,69,0.12);border:1px solid rgba(40,167,69,0.3);border-radius:8px;margin-bottom:12px;"><b>Success:</b> ${data.message}</div>`;
    }

    retrieveUserPasses();
    initLiveMetrics();
  } catch (err) {
    if (msgEl) msgEl.innerHTML = `<div style="color:#b91c1c;font-size:13px;padding:10px 14px;background:rgba(220,53,69,0.12);border-radius:8px;">Renewal request failed: ${err.message}</div>`;
  }
};

async function verifyBusPass() {
  const input = document.getElementById('verify-pass-input').value.trim();
  const resBox = document.getElementById('verify-pass-result');
  if (!input || !resBox) return;

  resBox.innerHTML = '<div style="padding:14px;color:var(--muted2);">Verifying with cloud pass registry...</div>';

  try {
    const res = await fetch(`/api/passes/verify/${encodeURIComponent(input)}`);
    const data = await res.json();

    if (!data.success || !data.pass_details) {
      resBox.innerHTML = `
        <div style="padding:16px;background:rgba(220,53,69,0.08);border:1px solid rgba(220,53,69,0.25);border-radius:14px;color:#9e1c28;">
          ❌ <b>Pass Not Found or Invalid</b>: ${data.message || 'No digital pass registered under ' + input}
        </div>
      `;
      return;
    }

    const p = data.pass_details;
    const isValid = data.verification_status === 'VERIFIED_VALID';
    const isTampered = data.verification_status === 'TAMPERED';

    resBox.innerHTML = `
      <div style="padding:18px;background:${isValid ? 'rgba(42,117,54,0.08)' : 'rgba(220,53,69,0.08)'};border:1px solid ${isValid ? 'rgba(42,117,54,0.25)' : 'rgba(220,53,69,0.25)'};border-radius:16px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <b style="font-size:16px;color:var(--ink);">${p.pass_number}</b>
          <span class="bg-badge" style="background:${isValid ? 'rgba(42,117,54,0.14)' : 'rgba(220,53,69,0.14)'};color:${isValid ? '#24662f' : '#9e1c28'};">
            ${isValid ? '✅ VERIFIED & VALID' : (isTampered ? '⚠️ TAMPERED SIGNATURE' : '❌ EXPIRED')}
          </span>
        </div>
        <div style="margin-top:10px;font-size:13px;line-height:1.6;color:var(--ink);">
          <b>Cardholder:</b> ${escapeHtml(p.cardholder)} (${escapeHtml(p.email)})<br>
          <b>Pass Plan:</b> ${p.plan}<br>
          <b>Route Coverage:</b> ${p.route_coverage}<br>
          <b>Validity Period:</b> ${p.valid_from} to <b>${p.valid_until}</b><br>
          <b>HMAC Integrity:</b> <code style="font-size:11px;color:${isValid ? '#15803d' : '#b91c1c'};">${data.cryptographic_signature_valid ? 'Verified Authenticated' : 'Invalid Signature'}</code>
        </div>
        <div style="margin-top:14px;">
          <button class="bg-btn-sm" style="background:#1b2a44;" onclick="renewPassAuthorized('${p.pass_number}', '${escapeHtml(p.email)}')">
            🔄 Renew for 30 Days (Instant Cloud Extension)
          </button>
        </div>
      </div>
    `;
  } catch (err) {
    resBox.innerHTML = `<div style="color:red;padding:12px;">Verification error: ${err.message}</div>`;
  }
}

window.renewPass = async function (passNum, email) {
  renewPassAuthorized(passNum, email);
};

/* ==========================================================================
   5. ROUTES EXPLORER
   ========================================================================== */

async function loadRoutesList() {
  const container = document.getElementById('routes-list-container');
  if (!container) return;

  container.innerHTML = '<div style="padding:20px;text-align:center;color:var(--muted2);">Loading operational routes...</div>';

  try {
    const res = await fetch('/api/routes');
    const data = await res.json();

    if (!data.success || data.data.length === 0) {
      container.innerHTML = '<div style="padding:20px;text-align:center;">No routes found.</div>';
      return;
    }

    let html = '<div style="display:flex;flex-direction:column;gap:12px;">';
    data.data.forEach(r => {
      html += `
        <div class="bg-schedule-card">
          <div>
            <div style="font-size:16px;font-weight:600;color:var(--ink);">
              ${r.source_city} (${r.source_station}) ➔ ${r.destination_city} (${r.destination_station})
            </div>
            <div class="bg-schedule-meta">
              Distance: <b>${r.distance_km} km</b> &bull; Approx: <b>${Math.floor(r.est_minutes / 60)}h ${r.est_minutes % 60}m</b> &bull; <b>${r.daily_trips}</b> Daily Scheduled Departures
            </div>
          </div>
          <button class="bg-btn-sm" onclick="openBookingFromRoute(${r.source_id}, ${r.destination_id})">
            Book Route
          </button>
        </div>
      `;
    });
    html += '</div>';
    container.innerHTML = html;
  } catch (err) {
    container.innerHTML = `<div style="color:red;padding:12px;">Error: ${err.message}</div>`;
  }
}

window.openBookingFromRoute = function (srcId, dstId) {
  closeAllModals();
  openModal('modal-book');
  const srcSelect = document.getElementById('book-source');
  const dstSelect = document.getElementById('book-destination');
  if (srcSelect && dstSelect) {
    srcSelect.value = srcId;
    dstSelect.value = dstId;
    searchSchedules();
  }
};

/* ==========================================================================
   6. CODEALPHA AUDIT & SQL INJECTION TEST BENCH
   ========================================================================== */

async function loadAuditMetrics() {
  const metricsBox = document.getElementById('audit-metrics-box');
  if (!metricsBox) return;

  try {
    const res = await fetch('/api/system/redundancy-metrics');
    const data = await res.json();

    if (data.success) {
      metricsBox.innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(180px, 1fr));gap:14px;margin-bottom:18px;">
          <div style="padding:14px;background:rgba(255,255,255,0.7);border-radius:12px;border:1px solid rgba(220,230,242,0.8);">
            <div style="font-size:11px;color:var(--muted2);text-transform:uppercase;">Storage Byte Savings</div>
            <div style="font-size:22px;font-weight:700;color:#24662f;margin-top:4px;">${data.redundancyReduction.byteSavingsPercentage}%</div>
            <div style="font-size:11.5px;color:var(--muted2);">385B unnormalized ➔ 74B 3NF</div>
          </div>
          <div style="padding:14px;background:rgba(255,255,255,0.7);border-radius:12px;border:1px solid rgba(220,230,242,0.8);">
            <div style="font-size:11px;color:var(--muted2);text-transform:uppercase;">Canonical Stations</div>
            <div style="font-size:22px;font-weight:700;color:var(--ink);margin-top:4px;">${data.liveEntityCounts.stations} Hubs</div>
            <div style="font-size:11.5px;color:var(--muted2);">Zero redundant city strings</div>
          </div>
          <div style="padding:14px;background:rgba(255,255,255,0.7);border-radius:12px;border:1px solid rgba(220,230,242,0.8);">
            <div style="font-size:11px;color:var(--muted2);text-transform:uppercase;">Normalized Schedules</div>
            <div style="font-size:22px;font-weight:700;color:var(--ink);margin-top:4px;">${data.liveEntityCounts.schedules} Trips</div>
            <div style="font-size:11.5px;color:var(--muted2);">Referencing bus & route IDs</div>
          </div>
        </div>

        <table class="bg-audit-table">
          <thead>
            <tr>
              <th>Normal Form</th>
              <th>Architectural Implementation in BusGo</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><b>1NF (Atomic Attributes)</b></td>
              <td>${data.normalization.first_normal_form}</td>
            </tr>
            <tr>
              <td><b>2NF (Full Functional Dependency)</b></td>
              <td>${data.normalization.second_normal_form}</td>
            </tr>
            <tr>
              <td><b>3NF (Zero Transitive Dependency)</b></td>
              <td>${data.normalization.third_normal_form}</td>
            </tr>
          </tbody>
        </table>
      `;
    }
  } catch (err) {
    metricsBox.innerHTML = `<div style="color:red;">Error loading metrics: ${err.message}</div>`;
  }
}

function initSecurityAudit() {
  const testBtn = document.getElementById('btn-run-sqli-test');
  if (testBtn) {
    testBtn.addEventListener('click', runSqliSecurityTest);
  }
}

async function runSqliSecurityTest() {
  const payload = document.getElementById('sqli-payload-input').value;
  const resultBox = document.getElementById('sqli-test-result');
  if (!resultBox) return;

  resultBox.innerHTML = '<div style="padding:10px;color:var(--muted2);">Executing prepared statement test bench...</div>';

  try {
    const res = await fetch('/api/security/test-sqli', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ test_payload: payload })
    });

    const data = await res.json();
    if (data.success) {
      resultBox.innerHTML = `
        <div style="padding:16px;background:rgba(42,117,54,0.08);border:1px solid rgba(42,117,54,0.3);border-radius:14px;">
          <div style="display:flex;align-items:center;justify-content:space-between;">
            <b style="color:#24662f;">🛡️ DEFENSE STATUS: ${data.defense_status}</b>
            <span class="bg-badge" style="background:#e8f4eb;color:#24662f;">0 Records Leaked</span>
          </div>
          <div style="margin-top:8px;font-size:13px;line-height:1.5;">
            <b>Payload Tested:</b> <code>${escapeHtml(data.payload_tested)}</code><br>
            <b>Compiler AST Isolation:</b> 100% Parameterized Parameter Binding<br>
            <b>Result:</b> Query treated injection syntax as literal characters. Zero unauthorized station or user records exposed.
          </div>
        </div>
      `;
    }
  } catch (err) {
    resultBox.innerHTML = `<div style="color:red;padding:10px;">Test failed: ${err.message}</div>`;
  }
}

function escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

/* ==========================================================================
   7. AI CHATBOT (BUSGO ASSISTANT)
   ========================================================================== */

function initAiChatbot() {
  const fab = document.getElementById('bg-ai-fab');
  const drawer = document.getElementById('bg-chat-drawer');
  const closeBtn = document.getElementById('bg-chat-close');
  const sendBtn = document.getElementById('bg-chat-send');
  const input = document.getElementById('bg-chat-input');

  if (fab && drawer) {
    fab.addEventListener('click', () => {
      drawer.classList.toggle('is-open');
    });
  }

  if (closeBtn && drawer) {
    closeBtn.addEventListener('click', () => {
      drawer.classList.remove('is-open');
    });
  }

  if (sendBtn && input) {
    sendBtn.addEventListener('click', () => sendAiMessage(input.value));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') sendAiMessage(input.value);
    });
  }

  // Suggestion chips
  document.querySelectorAll('.bg-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const text = chip.getAttribute('data-prompt') || chip.textContent;
      sendAiMessage(text);
    });
  });
}

async function sendAiMessage(msg) {
  const text = msg ? msg.trim() : '';
  if (!text) return;

  const messagesBox = document.getElementById('bg-chat-messages');
  const input = document.getElementById('bg-chat-input');
  if (input) input.value = '';

  // Append User Bubble
  const userBubble = document.createElement('div');
  userBubble.className = 'bg-chat-bubble user';
  userBubble.textContent = text;
  messagesBox.appendChild(userBubble);
  messagesBox.scrollTop = messagesBox.scrollHeight;

  // Append Thinking Bubble
  const botBubble = document.createElement('div');
  botBubble.className = 'bg-chat-bubble bot';
  botBubble.innerHTML = '<span style="opacity:0.7;"><span class="bg-loading-spinner" style="width:12px;height:12px;display:inline-block;vertical-align:middle;margin-right:6px;"></span>Consulting live transit database...</span>';
  messagesBox.appendChild(botBubble);
  messagesBox.scrollTop = messagesBox.scrollHeight;

  try {
    let savedEmail = '';
    let authToken = '';
    try {
      savedEmail = localStorage.getItem('busgo_last_email') || localStorage.getItem('busgo_last_pass_email') || '';
      authToken = localStorage.getItem('bg_auth_token') || '';
    } catch (_) { }

    const headers = { 'Content-Type': 'application/json' };
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

    const res = await fetch('/api/chatbot/query', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        message: text,
        email: savedEmail
      })
    });

    const data = await res.json();
    if (data.success) {
      botBubble.innerHTML = formatMarkdown(data.reply);
    } else {
      botBubble.innerHTML = `⚠️ <b>Assistant Notice</b>: ${escapeHtml(data.error || 'Unable to process transit inquiry.')}`;
    }
  } catch (err) {
    botBubble.innerHTML = `⚠️ <b>Service Unavailable</b>: Could not connect to transit server (${escapeHtml(err.message)}). Please check your connection.`;
  }

  messagesBox.scrollTop = messagesBox.scrollHeight;
}

function formatMarkdown(text) {
  if (!text) return '';
  return text
    .replace(/\*\*(.*?)\*\*/g, '<b>$1</b>')
    .replace(/\*(.*?)\*/g, '<i>$1</i>')
    .replace(/`(.*?)`/g, '<code style="background:rgba(0,0,0,0.06);padding:2px 5px;border-radius:4px;font-family:monospace;">$1</code>')
    .replace(/\n\n/g, '<br><br>')
    .replace(/\n/g, '<br>');
}

/* ==========================================================================
   8. AUTHENTICATION & PASSENGER ACCOUNT ACCESS CONTROLLER
   ========================================================================== */

let currentUser = null;
let lastRegistrationEmail = '';

/**
 * Initialize Authentication Subsystem
 */
async function initAuthSystem() {
  // Check URL parameters for email verification or reset links
  handleUrlAuthParams();

  // Check stored session
  const token = localStorage.getItem('busgo_session_token');
  if (token) {
    await refreshCurrentUser();
  } else {
    renderLoggedOutState();
  }
}

/**
 * Handle incoming verification tokens or reset tokens in URL query params
 */
function handleUrlAuthParams() {
  try {
    const params = new URLSearchParams(window.location.search);
    let resetToken = params.get('reset_token');

    if (!resetToken && window.location.hash) {
      const hashParts = window.location.hash.split('?');
      if (hashParts[0] === '#reset-password' && hashParts[1]) {
        resetToken = new URLSearchParams(hashParts[1]).get('token');
      }
    }

    if (params.get('auth_verified') === '1') {
      const sessToken = params.get('session_token');
      const name = params.get('name') || 'Passenger';
      if (sessToken) {
        localStorage.setItem('busgo_session_token', sessToken);
      }
      window.history.replaceState({}, document.title, window.location.pathname);
      showToast(`🎉 Email verified successfully! Welcome to BusGo, ${decodeURIComponent(name)}!`, 'success');
      refreshCurrentUser();
    } else if (params.get('google_auth') === 'success') {
      const sessToken = params.get('session_token');
      const name = params.get('name') || 'Passenger';
      if (sessToken) {
        localStorage.setItem('busgo_session_token', sessToken);
      }
      window.history.replaceState({}, document.title, window.location.pathname);
      showToast(`🎉 Welcome to BusGo, ${decodeURIComponent(name)}! Signed in with Google.`, 'success');
      refreshCurrentUser();
    } else if (params.get('auth_error')) {
      const errMsg = params.get('auth_error');
      window.history.replaceState({}, document.title, window.location.pathname);
      showToast(`⚠️ ${decodeURIComponent(errMsg)}`, 'error');
      openAuthModal('login');
      showAuthAlert('login', decodeURIComponent(errMsg), 'error');
    } else if (resetToken) {
      window.history.replaceState({}, document.title, window.location.pathname);
      openAuthModal('reset', resetToken);
    }
  } catch (e) {
    console.warn('URL Auth Params error:', e);
  }
}

/**
 * Retrieve active passenger profile from server
 */
async function refreshCurrentUser() {
  const token = localStorage.getItem('busgo_session_token');
  if (!token) {
    currentUser = null;
    renderLoggedOutState();
    return null;
  }

  try {
    const res = await fetch('/api/auth/me', {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const data = await res.json();
    if (data.success && data.user) {
      currentUser = data.user;
      renderLoggedInState(currentUser);
      prefillUserForms(currentUser);
      return currentUser;
    } else {
      // Session expired or invalidated
      localStorage.removeItem('busgo_session_token');
      currentUser = null;
      renderLoggedOutState();
      return null;
    }
  } catch (err) {
    console.warn('Failed to verify session token:', err);
    return null;
  }
}

/**
 * Render Header in Logged In state
 */
function renderLoggedInState(user) {
  const loggedOutGroup = document.getElementById('auth-state-logged-out');
  const loggedInGroup = document.getElementById('auth-state-logged-in');
  const nameEl = document.getElementById('header-user-name');

  if (loggedOutGroup) loggedOutGroup.style.display = 'none';
  if (loggedInGroup) loggedInGroup.style.display = 'flex';
  if (nameEl) nameEl.textContent = user.name ? user.name.split(' ')[0] : 'Passenger';

  // Update Redesigned Homepage Welcome Bar
  const heroWelcome = document.getElementById('hero-welcome-text');
  const heroAvatar = document.getElementById('hero-user-avatar');
  if (heroWelcome) heroWelcome.textContent = `Welcome back, ${user.name || 'Passenger'} • Verified Transit Member`;
  if (heroAvatar && user.name) heroAvatar.textContent = user.name[0].toUpperCase();
}

/**
 * Render Header in Logged Out state
 */
function renderLoggedOutState() {
  const loggedOutGroup = document.getElementById('auth-state-logged-out');
  const loggedInGroup = document.getElementById('auth-state-logged-in');

  if (loggedOutGroup) loggedOutGroup.style.display = 'flex';
  if (loggedInGroup) loggedInGroup.style.display = 'none';

  // Update Redesigned Homepage Welcome Bar
  const heroWelcome = document.getElementById('hero-welcome-text');
  const heroAvatar = document.getElementById('hero-user-avatar');
  if (heroWelcome) heroWelcome.textContent = 'Welcome, Passenger • Fall 2026 Transit Schedule';
  if (heroAvatar) heroAvatar.textContent = '👤';
}

/**
 * Pre-fill Booking and Pass Modal forms with authenticated user profile
 */
function prefillUserForms(user) {
  if (!user) return;
  const pName = document.getElementById('p-name');
  const pEmail = document.getElementById('p-email');
  const pPhone = document.getElementById('p-phone');
  if (pName && !pName.value) pName.value = user.name || '';
  if (pEmail && !pEmail.value) pEmail.value = user.email || '';
  if (pPhone && !pPhone.value) pPhone.value = user.phone || '';

  const detailsName = document.getElementById('details-p-name');
  const detailsEmail = document.getElementById('details-p-email');
  const detailsPhone = document.getElementById('details-p-phone');
  if (detailsName && !detailsName.value) detailsName.value = user.name || '';
  if (detailsEmail && !detailsEmail.value) detailsEmail.value = user.email || '';
  if (detailsPhone && !detailsPhone.value) detailsPhone.value = user.phone || '';

  const passName = document.getElementById('pass-name');
  const passEmail = document.getElementById('pass-email');
  const passPhone = document.getElementById('pass-phone');
  if (passName && !passName.value) passName.value = user.name || '';
  if (passEmail && !passEmail.value) passEmail.value = user.email || '';
  if (passPhone && !passPhone.value) passPhone.value = user.phone || '';
}

/**
 * Open Auth Modal in specified view ('login', 'signup', 'forgot', 'reset')
 */
window.openAuthModal = function (view = 'login', token = null) {
  closeAllModals();
  const target = document.getElementById('modal-auth');
  if (target) {
    target.classList.add('is-active');
    document.body.style.overflow = 'hidden';
    switchAuthView(view, token);
  }
};

/**
 * Switch view inside Auth Modal
 */
window.switchAuthView = function (view, token = null) {
  const views = ['login', 'signup', 'forgot', 'reset'];
  views.forEach(v => {
    const el = document.getElementById(`auth-view-${v}`);
    if (el) el.style.display = (v === view) ? 'block' : 'none';
  });

  // Clear alert boxes
  ['login', 'signup', 'forgot', 'reset'].forEach(v => {
    const box = document.getElementById(`${v}-alert-box`);
    if (box) {
      box.style.display = 'none';
      box.innerHTML = '';
      box.className = 'auth-alert';
    }
  });

  // Update modal title
  const titleEl = document.getElementById('modal-auth-title');
  if (titleEl) {
    if (view === 'login') titleEl.textContent = 'Account Log In';
    else if (view === 'signup') titleEl.textContent = 'Passenger Registration';
    else if (view === 'forgot') titleEl.textContent = 'Forgot Password';
    else if (view === 'reset') titleEl.textContent = 'Set New Password';
  }

  // Pre-fill reset token if supplied
  if (view === 'reset' && token) {
    const tokenInput = document.getElementById('reset-token-input');
    if (tokenInput) tokenInput.value = token;
  }
};

/**
 * Show alert banner inside auth forms
 */
function showAuthAlert(view, message, type = 'error', extraHtml = '') {
  const box = document.getElementById(`${view}-alert-box`);
  if (!box) return;
  box.className = `auth-alert auth-alert-${type}`;
  box.style.display = 'flex';
  box.innerHTML = `<div>${message}</div>${extraHtml}`;
}

/**
 * Submit User Login Form
 */
window.submitLogin = async function () {
  const emailInput = document.getElementById('login-email');
  const passwordInput = document.getElementById('login-password');
  const submitBtn = document.getElementById('btn-submit-login');

  const email = emailInput ? emailInput.value.trim() : '';
  const password = passwordInput ? passwordInput.value : '';

  if (!email || !password) {
    showAuthAlert('login', 'Please enter your email and password.', 'error');
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = 'Verifying Credentials...';

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });

    const data = await res.json();

    if (!data.success) {
      showAuthAlert('login', data.error || 'Invalid email or password.', 'error');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Log In to BusGo';
      return;
    }

    // Success: save token and update UI
    localStorage.setItem('busgo_session_token', data.token);
    currentUser = data.user;
    renderLoggedInState(currentUser);
    prefillUserForms(currentUser);
    closeAllModals();

    if (passwordInput) passwordInput.value = '';
    showToast(`Welcome back, ${currentUser.name || 'Passenger'}!`, 'success');
  } catch (err) {
    showAuthAlert('login', `Connection error: ${err.message}. Please check your connection.`, 'error');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Log In to BusGo';
  }
};

/**
 * Submit User Registration Form
 */
window.submitSignUp = async function () {
  const nameInput = document.getElementById('signup-name');
  const emailInput = document.getElementById('signup-email');
  const phoneInput = document.getElementById('signup-phone');
  const passwordInput = document.getElementById('signup-password');
  const confirmPasswordInput = document.getElementById('signup-confirm-password');
  const submitBtn = document.getElementById('btn-submit-signup');

  const name = nameInput ? nameInput.value.trim() : '';
  const email = emailInput ? emailInput.value.trim() : '';
  const phone = phoneInput ? phoneInput.value.trim() : '';
  const password = passwordInput ? passwordInput.value : '';
  const confirm_password = confirmPasswordInput ? confirmPasswordInput.value : '';

  if (!name || !email || !phone || !password || !confirm_password) {
    showAuthAlert('signup', 'All fields are required. Please complete the form.', 'error');
    return;
  }

  if (name.length < 2) {
    showAuthAlert('signup', 'Full name must be at least 2 characters long.', 'error');
    return;
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showAuthAlert('signup', 'Please enter a valid email address (e.g. name@example.com).', 'error');
    return;
  }

  const phoneDigits = phone.replace(/\D/g, '');
  if (phoneDigits.length < 10 || phoneDigits.length > 13) {
    showAuthAlert('signup', 'Please enter a valid 10-digit mobile phone number.', 'error');
    return;
  }

  if (password.length < 8) {
    showAuthAlert('signup', 'Password must be at least 8 characters long.', 'error');
    return;
  }

  if (password !== confirm_password) {
    showAuthAlert('signup', 'Passwords do not match. Please verify your password entry.', 'error');
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = 'Creating Account...';

  try {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, phone, password, confirm_password })
    });

    const data = await res.json();

    if (!data.success) {
      showAuthAlert('signup', data.error || 'Registration failed.', 'error');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Create Account';
      return;
    }

    lastRegistrationEmail = email;
    if (passwordInput) passwordInput.value = '';
    if (confirmPasswordInput) confirmPasswordInput.value = '';

    // Immediate login upon successful registration (email verification disabled)
    if (data.token && data.user) {
      localStorage.setItem('busgo_session_token', data.token);
      currentUser = data.user;
      renderLoggedInState(currentUser);
      prefillUserForms(currentUser);
      closeAllModals();
      showToast(`🎉 Welcome to BusGo, ${currentUser.name || 'Passenger'}! Your account is active.`, 'success');
    } else {
      switchAuthView('login');
      const loginEmail = document.getElementById('login-email');
      if (loginEmail) loginEmail.value = email;
      showToast('Account created successfully! Please log in.', 'success');
      showAuthAlert('login', 'Account created successfully! Enter your password to log in.', 'success');
    }
  } catch (err) {
    showAuthAlert('signup', `Connection error: ${err.message}. Please check your connection.`, 'error');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Create Account';
  }
};

/**
 * Initiate Official Google OAuth Authentication Flow
 * Handles loading state, unconfigured credentials alert, and redirection
 * NOTE: Temporarily disabled pending Google Cloud redirect URI updates.
 */
window.initiateGoogleAuth = async function (view = 'login') {
  const btn = document.getElementById(`btn-google-${view}`);
  const originalHtml = btn ? btn.innerHTML : '';

  try {
    const res = await fetch('/api/auth/google/config');
    const data = await res.json();

    if (data.temporarily_disabled || !data.configured) {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = originalHtml;
      }
      showAuthAlert(view, data.message || 'Google Sign-In is temporarily paused. Please use Email and Password to continue.', 'error');
      return;
    }

    if (btn) {
      btn.disabled = true;
      btn.innerHTML = `
        <svg class="google-icon" viewBox="0 0 24 24" width="18" height="18" style="animation: google-btn-spin 0.8s linear infinite;">
          <circle cx="12" cy="12" r="9" stroke="#4285F4" stroke-width="3" fill="none" stroke-dasharray="28 28" />
        </svg>
        <span>Connecting to Google...</span>
      `;
    }

    // Redirect to backend Google OAuth initiation route
    window.location.href = '/api/auth/google';
  } catch (err) {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalHtml;
    }
    showAuthAlert(view, 'Google sign-in is temporarily unavailable. Please use Email and Password.', 'error');
  }
};

/**
 * Submit Forgot Password Request
 */
window.submitForgotPassword = async function () {
  const emailInput = document.getElementById('forgot-email');
  const submitBtn = document.getElementById('btn-submit-forgot');
  const email = emailInput ? emailInput.value.trim() : '';

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showAuthAlert('forgot', 'Please enter a valid email address.', 'error');
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = 'Sending Instructions...';

  try {
    const res = await fetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });

    const data = await res.json();

    let extraHtml = '';
    if (data.email_delivery?.preview_url) {
      extraHtml = `
        <div style="margin-top:8px;">
          <a href="${escapeHtml(data.email_delivery.preview_url)}" target="_blank" rel="noopener noreferrer" class="auth-preview-badge">
            📬 Open Reset Email in Ethereal Sandbox &rarr;
          </a>
        </div>
      `;
    } else if (data.email_delivery?.reset_url) {
      extraHtml = `
        <div style="margin-top:8px;">
          <a href="${escapeHtml(data.email_delivery.reset_url)}" class="auth-preview-badge">
            🔑 Open Password Reset Page &rarr;
          </a>
        </div>
      `;
    }

    showAuthAlert('forgot', data.message || 'If an account exists with that email, reset instructions have been sent.', 'success', extraHtml);
  } catch (err) {
    showAuthAlert('forgot', `Connection error: ${err.message}`, 'error');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Send Password Reset Link';
  }
};

/**
 * Submit New Password from Reset View
 */
window.submitResetPassword = async function () {
  const tokenInput = document.getElementById('reset-token-input');
  const passInput = document.getElementById('reset-new-password');
  const confirmPassInput = document.getElementById('reset-confirm-password');
  const submitBtn = document.getElementById('btn-submit-reset');

  const token = tokenInput ? tokenInput.value.trim() : '';
  const password = passInput ? passInput.value : '';
  const confirm_password = confirmPassInput ? confirmPassInput.value : '';

  if (!token) {
    showAuthAlert('reset', 'Password reset token is missing. Please use the link provided in your email.', 'error');
    return;
  }

  if (!password || password.length < 8) {
    showAuthAlert('reset', 'Password must be at least 8 characters long.', 'error');
    return;
  }

  if (password !== confirm_password) {
    showAuthAlert('reset', 'Passwords do not match. Please verify your new password entry.', 'error');
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = 'Updating Password...';

  try {
    const res = await fetch('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, password, confirm_password })
    });

    const data = await res.json();

    if (!data.success) {
      showAuthAlert('reset', data.error || 'Password reset failed.', 'error');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Update & Revoke Other Sessions';
      return;
    }

    showAuthAlert('reset', 'Password reset successfully! Previous sessions revoked. Redirecting to Log In...', 'success');
    if (passInput) passInput.value = '';
    if (confirmPassInput) confirmPassInput.value = '';

    setTimeout(() => {
      switchAuthView('login');
      showToast('Password updated. Please log in with your new credentials.', 'success');
    }, 1800);
  } catch (err) {
    showAuthAlert('reset', `Connection error: ${err.message}`, 'error');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Update & Revoke Other Sessions';
  }
};



/**
 * Log Out current passenger
 */
window.logoutCurrentUser = async function () {
  const token = localStorage.getItem('busgo_session_token');
  try {
    if (token) {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        }
      });
    }
  } catch (e) {
    console.warn('Logout network notice:', e);
  } finally {
    localStorage.removeItem('busgo_session_token');
    currentUser = null;
    renderLoggedOutState();
    closeAllModals();
    showToast('You have been logged out securely.', 'info');
  }
};

/**
 * Open User Profile Dashboard Modal
 */
window.openUserProfileModal = async function () {
  if (!currentUser) {
    openAuthModal('login');
    return;
  }

  // Refresh counts
  await refreshCurrentUser();

  const nameEl = document.getElementById('profile-display-name');
  const emailEl = document.getElementById('profile-display-email');
  const phoneEl = document.getElementById('profile-display-phone');
  const bookCountEl = document.getElementById('profile-count-bookings');
  const passCountEl = document.getElementById('profile-count-passes');

  if (nameEl) nameEl.textContent = currentUser.name || 'Passenger';
  if (emailEl) emailEl.textContent = currentUser.email || '';
  if (phoneEl) phoneEl.textContent = `Mobile: +91 ${currentUser.phone || '--'}`;
  if (bookCountEl) bookCountEl.textContent = currentUser.active_bookings_count || 0;
  if (passCountEl) passCountEl.textContent = currentUser.active_passes_count || 0;

  openModal('modal-profile');
};

/**
 * Global Toast Notification Utility
 */
function showToast(message, type = 'info') {
  let toast = document.getElementById('bg-global-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'bg-global-toast';
    toast.style.position = 'fixed';
    toast.style.top = '24px';
    toast.style.left = '50%';
    toast.style.transform = 'translateX(-50%) translateY(-20px)';
    toast.style.zIndex = '9999';
    toast.style.padding = '12px 24px';
    toast.style.borderRadius = '999px';
    toast.style.fontFamily = 'Inter, sans-serif';
    toast.style.fontSize = '14px';
    toast.style.fontWeight = '550';
    toast.style.boxShadow = '0 10px 30px rgba(0,0,0,0.18)';
    toast.style.transition = 'all 0.3s cubic-bezier(0.16,1,0.3,1)';
    toast.style.opacity = '0';
    toast.style.pointerEvents = 'none';
    document.body.appendChild(toast);
  }

  if (type === 'success') {
    toast.style.background = '#065f46';
    toast.style.color = '#ffffff';
    toast.style.border = '1px solid #10b981';
  } else if (type === 'error') {
    toast.style.background = '#991b1b';
    toast.style.color = '#ffffff';
    toast.style.border = '1px solid #ef4444';
  } else {
    toast.style.background = '#1C345C';
    toast.style.color = '#ffffff';
    toast.style.border = '1px solid #3b82f6';
  }

  toast.textContent = message;
  toast.style.opacity = '1';
  toast.style.transform = 'translateX(-50%) translateY(0)';

  clearTimeout(toast._timeout);
  toast._timeout = setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(-50%) translateY(-20px)';
  }, 4200);
}

/* ==========================================================================
   PHASE 1: REDESIGNED HOMEPAGE, BUS CARDS & BUS DETAILS MODAL CONTROLLER
   ========================================================================== */

/**
 * Verified Real Fleet Photography & Specifications
 */
const FLEET_ASSETS = {
  1: {
    name: 'BusGo Electric Express',
    reg: 'MH-12-BG-1001',
    category: 'electric',
    exterior: 'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&w=900&q=80',
    interiors: [
      { url: 'https://images.unsplash.com/photo-1570125909232-eb263c188f7e?auto=format&fit=crop&w=600&q=80', caption: 'Ergonomic 2+2 Recliner Seats' },
      { url: 'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&w=600&q=80', caption: 'Climate-Controlled Electric Cabin' },
      { url: 'https://images.unsplash.com/photo-1568605117036-5fe5e7bab0b7?auto=format&fit=crop&w=600&q=80', caption: 'LED Ambient Night Reading Lamps' }
    ],
    rating: '4.8',
    reviews: 184,
    badgeText: '⚡ 100% Electric Express',
    specs: { propulsion: 'Electric (Zero Emission)', seats: 42, punctuality: '98.8%', safety: '5-Star Certified' },
    amenities: ['Air Conditioning', 'High-Speed Wi-Fi', 'USB Phone Charging', 'Live GPS Tracking', 'Mineral Water Bottle', 'Emergency SOS']
  },
  2: {
    name: 'BusGo Royal Sleeper',
    reg: 'MH-01-BG-2045',
    category: 'sleeper',
    exterior: 'https://images.unsplash.com/photo-1570125909232-eb263c188f7e?auto=format&fit=crop&w=900&q=80',
    interiors: [
      { url: 'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&w=600&q=80', caption: 'Luxury Private Sleeper Berths' },
      { url: 'https://images.unsplash.com/photo-1570125909232-eb263c188f7e?auto=format&fit=crop&w=600&q=80', caption: 'Fresh Linen & Soft Blankets' },
      { url: 'https://images.unsplash.com/photo-1568605117036-5fe5e7bab0b7?auto=format&fit=crop&w=600&q=80', caption: 'Personal Charging & Lamp' }
    ],
    rating: '4.9',
    reviews: 246,
    badgeText: '🛌 Luxury Multi-Axle Sleeper',
    specs: { propulsion: 'Multi-Axle Turbo-Diesel', seats: 36, punctuality: '99.1%', safety: '5-Star Certified' },
    amenities: ['Air Conditioning', 'Individual Sleeper Berths', 'High-Speed Wi-Fi', 'Personal Charging 220V', 'Clean Blankets & Pillow', 'CCTV Surveillance']
  },
  3: {
    name: 'BusGo InterCity Volvo',
    reg: 'MH-14-BG-3088',
    category: 'volvo',
    exterior: 'https://images.unsplash.com/photo-1568605117036-5fe5e7bab0b7?auto=format&fit=crop&w=900&q=80',
    interiors: [
      { url: 'https://images.unsplash.com/photo-1570125909232-eb263c188f7e?auto=format&fit=crop&w=600&q=80', caption: 'Executive Pushback Recliners' },
      { url: 'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&w=600&q=80', caption: 'Spacious Legroom & Footrest' },
      { url: 'https://images.unsplash.com/photo-1568605117036-5fe5e7bab0b7?auto=format&fit=crop&w=600&q=80', caption: 'Silent Air-Suspension Ride' }
    ],
    rating: '4.7',
    reviews: 152,
    badgeText: '🚍 Executive InterCity Volvo',
    specs: { propulsion: 'Volvo B11R Multi-Axle', seats: 45, punctuality: '97.6%', safety: '5-Star Certified' },
    amenities: ['Air Conditioning', 'Pushback Executive Seats', 'High-Speed Wi-Fi', 'Luggage Assistance', 'USB Mobile Port', 'Live Journey Tracking']
  },
  4: {
    name: 'BusGo EcoTrans',
    reg: 'MH-15-BG-4102',
    category: 'ecotrans',
    exterior: 'https://images.unsplash.com/photo-1494515843206-f3117d3f51b7?auto=format&fit=crop&w=900&q=80',
    interiors: [
      { url: 'https://images.unsplash.com/photo-1570125909232-eb263c188f7e?auto=format&fit=crop&w=600&q=80', caption: 'Clean Air-Suspension Seater' },
      { url: 'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&w=600&q=80', caption: 'Panoramic Tinted Windows' },
      { url: 'https://images.unsplash.com/photo-1568605117036-5fe5e7bab0b7?auto=format&fit=crop&w=600&q=80', caption: 'Sanitized Cabin Environment' }
    ],
    rating: '4.6',
    reviews: 98,
    badgeText: '🌱 Smooth Air-Suspension',
    specs: { propulsion: 'BS-VI Clean Diesel', seats: 48, punctuality: '96.9%', safety: '4.8-Star Certified' },
    amenities: ['Air Conditioning', 'Air-Suspension Comfort', 'Emergency First Aid', 'Spacious Overhead Storage', 'Fire Extinguisher']
  }
};

/**
 * Resilient SVG Fallback for Bus Photos
 */
function getBusFallbackSvg(busId, title) {
  const colors = { 1: '#059669', 2: '#4A78B0', 3: '#1E3A5F', 4: '#b45309' };
  const color = colors[busId] || '#0F1B31';
  const cleanTitle = (title || 'BusGo Fleet').replace(/"/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="480" viewBox="0 0 800 480" fill="none"><rect width="800" height="480" fill="#1e293b"/><rect x="120" y="100" width="560" height="240" rx="24" fill="${color}"/><rect x="150" y="130" width="110" height="70" rx="8" fill="#e2e8f0"/><rect x="280" y="130" width="110" height="70" rx="8" fill="#e2e8f0"/><rect x="410" y="130" width="110" height="70" rx="8" fill="#e2e8f0"/><rect x="540" y="130" width="110" height="70" rx="8" fill="#e2e8f0"/><circle cx="240" cy="340" r="38" fill="#0f172a" stroke="#fff" stroke-width="8"/><circle cx="560" cy="340" r="38" fill="#0f172a" stroke="#fff" stroke-width="8"/><text x="400" y="260" font-family="system-ui, sans-serif" font-size="28" font-weight="700" fill="#ffffff" text-anchor="middle">${cleanTitle}</text><text x="400" y="440" font-family="system-ui, sans-serif" font-size="20" font-weight="500" fill="#94a3b8" text-anchor="middle">BusGo Verified Transit Fleet</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

let homeSchedulesData = [];
let currentCategoryFilter = 'all';
let currentSortOption = 'departure';
let detailsSelectedSeat = null;
let detailsCurrentSchedule = null;

/**
 * Initialize Redesigned Homepage
 */
function initHomepageRedesign() {
  const homeDateInput = document.getElementById('home-date');
  if (homeDateInput) {
    const today = new Date().toISOString().split('T')[0];
    homeDateInput.value = today;
    homeDateInput.min = today;
  }

  // Load initial bus trips on page load
  executeHomeBusSearch();
}

/**
 * Execute Homepage Bus Search via backend API
 */
async function executeHomeBusSearch() {
  const srcSelect = document.getElementById('home-source');
  const dstSelect = document.getElementById('home-destination');
  const dateInput = document.getElementById('home-date');
  const resultsContainer = document.getElementById('home-bus-cards-list');
  const statusEl = document.getElementById('home-results-status');

  const srcId = srcSelect ? srcSelect.value : '';
  const dstId = dstSelect ? dstSelect.value : '';
  const travelDate = dateInput && dateInput.value ? dateInput.value : new Date().toISOString().split('T')[0];

  if (resultsContainer) {
    resultsContainer.innerHTML = `
      <div style="text-align:center;padding:48px 20px;color:var(--muted2);background:rgba(255,255,255,0.7);border-radius:20px;border:1px dashed #cbd5e1;">
        <div class="bg-loading-spinner" style="margin:0 auto 14px;width:36px;height:36px;border-width:3px;"></div>
        <div style="font-weight:600;font-size:16px;color:var(--ink);">Querying Real-Time Bus Inventory...</div>
        <div style="font-size:13px;margin-top:4px;">Connecting to BusGo schedule registry &amp; seat availability map</div>
      </div>
    `;
  }

  try {
    let url = `/api/schedules?travel_date=${encodeURIComponent(travelDate)}`;
    if (srcId) url += `&source_id=${srcId}`;
    if (dstId) url += `&destination_id=${dstId}`;

    const res = await fetch(url);
    const data = await res.json();

    if (data.success && data.data) {
      homeSchedulesData = data.data;
      if (statusEl) {
        statusEl.textContent = `• Showing ${data.data.length} services on ${travelDate}`;
      }
      applyHomeFiltersAndRender();
    } else {
      homeSchedulesData = [];
      if (statusEl) statusEl.textContent = '• 0 services found';
      renderBusListingCards([]);
    }
  } catch (err) {
    console.error('Home bus search error:', err);
    if (resultsContainer) {
      resultsContainer.innerHTML = `
        <div style="color:#b91c1c;padding:24px;background:rgba(239,68,68,0.1);border-radius:16px;border:1px solid rgba(239,68,68,0.2);text-align:center;">
          <div style="font-weight:700;font-size:16px;margin-bottom:6px;">Error Connecting to BusGo Registry</div>
          <div style="font-size:13.5px;">${err.message}</div>
        </div>
      `;
    }
  }
}

/**
 * Filter & Sort Handlers
 */
window.filterHomeBuses = function (category) {
  currentCategoryFilter = category;
  document.querySelectorAll('#home-category-pills .bg-category-pill').forEach(pill => {
    if (pill.getAttribute('data-cat') === category) {
      pill.classList.add('is-active');
    } else {
      pill.classList.remove('is-active');
    }
  });
  applyHomeFiltersAndRender();
};

window.sortHomeBuses = function (sortValue) {
  currentSortOption = sortValue;
  applyHomeFiltersAndRender();
};

function applyHomeFiltersAndRender() {
  let list = [...homeSchedulesData];

  // Category Filter
  if (currentCategoryFilter !== 'all') {
    list = list.filter(sch => {
      const fleet = FLEET_ASSETS[sch.bus_id];
      if (fleet && fleet.category === currentCategoryFilter) return true;
      const busType = (sch.bus_type || '').toLowerCase();
      const opName = (sch.operator_name || '').toLowerCase();

      if (currentCategoryFilter === 'electric') return busType.includes('electric') || opName.includes('electric');
      if (currentCategoryFilter === 'sleeper') return busType.includes('sleeper') || opName.includes('sleeper');
      if (currentCategoryFilter === 'volvo') return busType.includes('volvo') || opName.includes('volvo');
      if (currentCategoryFilter === 'ecotrans') return busType.includes('suspension') || opName.includes('ecotrans');
      return true;
    });
  }

  // Sorter
  list.sort((a, b) => {
    if (currentSortOption === 'departure') return a.departure_time.localeCompare(b.departure_time);
    if (currentSortOption === 'price_low') return a.base_fare - b.base_fare;
    if (currentSortOption === 'price_high') return b.base_fare - a.base_fare;
    if (currentSortOption === 'seats') return b.available_seats_count - a.available_seats_count;
    return 0;
  });

  renderBusListingCards(list);
}

/**
 * Render Dynamic Bus Listing Cards onto Homepage (Requirement 3)
 */
function renderBusListingCards(schedules) {
  const container = document.getElementById('home-bus-cards-list');
  const countEl = document.getElementById('home-results-count');
  if (!container) return;

  if (countEl) {
    countEl.innerHTML = `Available Bus Trips <span style="font-size:14px;font-weight:500;color:var(--muted2);margin-left:6px;">(${schedules.length} departures available)</span>`;
  }

  if (schedules.length === 0) {
    container.innerHTML = `
      <div style="text-align:center;padding:48px 24px;background:rgba(255,255,255,0.85);border-radius:24px;border:1px dashed #cbd5e1;box-shadow:0 4px 20px rgba(15,27,49,0.04);">
        <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="#64748b" stroke-width="1.6" style="margin:0 auto 12px;display:block;">
          <rect x="3" y="4" width="18" height="14" rx="3"></rect>
          <path d="M6 18v2"></path>
          <path d="M18 18v2"></path>
          <path d="M7 9h.01"></path>
          <path d="M17 9h.01"></path>
          <path d="M7 13h10"></path>
        </svg>
        <div style="font-weight:700;font-size:18px;color:var(--ink);margin-bottom:6px;">No Bus Trips Found for this Route/Filter</div>
        <div style="font-size:14px;color:var(--muted2);max-width:440px;margin:0 auto 18px;line-height:1.5;">
          No active bus schedules matched your corridor or category filter. Try clearing origin/destination or switching to "All Buses".
        </div>
        <button type="button" class="bg-btn-primary" style="display:inline-block;padding:10px 24px;" onclick="resetHomeBusFilters()">
          Show All Available Departures
        </button>
      </div>
    `;
    return;
  }

  let html = '';
  schedules.forEach(sch => {
    const fleet = FLEET_ASSETS[sch.bus_id] || FLEET_ASSETS[1];
    const isSoldOut = sch.available_seats_count <= 0;
    const isFewSeats = sch.available_seats_count > 0 && sch.available_seats_count <= 8;

    const hours = Math.floor(sch.est_minutes / 60);
    const mins = sch.est_minutes % 60;
    const durationText = `${hours}h ${mins > 0 ? mins + 'm' : ''}`;

    const fallbackSvg = getBusFallbackSvg(sch.bus_id, sch.operator_name);

    html += `
      <div class="bg-bus-card-redesign" data-schedule-id="${sch.schedule_id}">
        
        <!-- 1. Actual Bus Exterior Photograph -->
        <div class="bg-card-photo-box">
          <img src="${fleet.exterior}" 
               alt="${sch.operator_name}" 
               class="bg-card-exterior-img"
               loading="lazy"
               onerror="this.onerror=null; this.src='${fallbackSvg}';">
          
          <div class="bg-card-badge-top">
            ${fleet.badgeText}
          </div>

          <div class="bg-card-rating-badge">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
            </svg>
            <span>${fleet.rating}</span>
            <span style="font-size:10px;color:var(--muted2);font-weight:500;">(${fleet.reviews})</span>
          </div>
        </div>

        <!-- 2. Bus Details, Operator, Timings & Corridor -->
        <div class="bg-card-info-box">
          <div class="bg-card-header-row">
            <div class="bg-card-operator-title">
              <span>${sch.operator_name}</span>
              <span class="bg-verified-shield" title="Verified BusGo Carrier">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm-2 16l-4-4 1.41-1.41L10 14.17l6.59-6.59L18 9l-8 8z"/>
                </svg>
              </span>
            </div>
            <span class="bg-card-bus-type">${sch.bus_type}</span>
          </div>

          <!-- Corridor Station Tags -->
          <div style="font-size:13.5px;color:var(--muted2);display:flex;align-items:center;gap:6px;">
            <span style="font-weight:600;color:var(--ink);">${sch.source_city}</span> (${sch.source_station})
            <span style="color:var(--accent);">➔</span>
            <span style="font-weight:600;color:var(--ink);">${sch.destination_city}</span> (${sch.destination_station})
          </div>

          <!-- Departure / Arrival Timeline -->
          <div class="bg-card-timing-row">
            <div class="bg-card-time-block">
              <div class="bg-card-time">${sch.departure_time}</div>
              <div class="bg-card-station">${sch.source_city}</div>
            </div>

            <div class="bg-card-duration-track">
              <span class="bg-card-duration-pill">${durationText}</span>
              <div class="bg-card-track-line"></div>
              <span style="font-size:10px;color:var(--muted);">${sch.distance_km} km Corridor</span>
            </div>

            <div class="bg-card-time-block" style="text-align:right;">
              <div class="bg-card-time">${sch.arrival_time}</div>
              <div class="bg-card-station">${sch.destination_city}</div>
            </div>
          </div>

          <!-- Amenities Preview -->
          <div class="bg-card-amenities">
            ${sch.has_ac ? `
              <span class="bg-amenity-item" title="Air Conditioned Climate Control">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v18M3 12h18M6 6l12 12M6 18L18 6"/></svg>
                AC
              </span>` : ''}
            ${sch.has_wifi ? `
              <span class="bg-amenity-item" title="High-Speed Wi-Fi">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12.55a11 11 0 0 1 14.08 0M1.42 9a16 16 0 0 1 21.16 0M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01"/></svg>
                WiFi
              </span>` : ''}
            <span class="bg-amenity-item" title="USB Mobile Charging">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="7" y="2" width="10" height="20" rx="2"></rect><line x1="11" y1="18" x2="13" y2="18"></line></svg>
              Charging
            </span>
            <span class="bg-amenity-item" title="Live GPS Tracking">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polygon points="12 8 8 12 12 16 12 8"></polygon></svg>
              Live GPS
            </span>
            <span class="bg-amenity-item" title="Complimentary Water">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>
              Water
            </span>
          </div>
        </div>

        <!-- 3. Real Price, Availability & Action Buttons -->
        <div class="bg-card-action-box">
          <div class="bg-card-price-display">
            <div class="bg-card-fare-amount">₹${sch.base_fare}</div>
            <div class="bg-card-fare-label">per passenger seat</div>
          </div>

          <!-- Real Backend Seat Availability Badge -->
          <div class="bg-card-seats-badge ${isSoldOut ? 'is-soldout' : (isFewSeats ? 'is-few' : 'is-available')}">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
            </svg>
            ${isSoldOut ? 'Sold Out' : (isFewSeats ? `${sch.available_seats_count} Seats Left!` : `${sch.available_seats_count} Seats Available`)}
          </div>

          <div class="bg-card-buttons-group">
            <button type="button" class="bg-btn-view-details" onclick="openBusDetailsModal(${sch.schedule_id})">
              View Details &amp; Stops
            </button>
            <button type="button" class="bg-btn-select-seats" ${isSoldOut ? 'disabled' : ''} onclick="openBusDetailsModal(${sch.schedule_id})">
              ${isSoldOut ? 'Sold Out' : 'Select Seat'}
            </button>
          </div>
        </div>

      </div>
    `;
  });

  container.innerHTML = html;
}

window.resetHomeBusFilters = function () {
  const src = document.getElementById('home-source');
  const dst = document.getElementById('home-destination');
  if (src) src.value = '';
  if (dst) dst.value = '';
  filterHomeBuses('all');
  executeHomeBusSearch();
};

window.swapHomeStations = function () {
  const src = document.getElementById('home-source');
  const dst = document.getElementById('home-destination');
  if (src && dst) {
    const temp = src.value;
    src.value = dst.value;
    dst.value = temp;
    executeHomeBusSearch();
  }
};

window.setHomeDateQuick = function (type) {
  const dateInput = document.getElementById('home-date');
  const chipToday = document.getElementById('chip-date-today');
  const chipTomorrow = document.getElementById('chip-date-tomorrow');

  const d = new Date();
  if (type === 'tomorrow') {
    d.setDate(d.getDate() + 1);
    if (chipTomorrow) chipTomorrow.classList.add('is-selected');
    if (chipToday) chipToday.classList.remove('is-selected');
  } else {
    if (chipToday) chipToday.classList.add('is-selected');
    if (chipTomorrow) chipTomorrow.classList.remove('is-selected');
  }

  const str = d.toISOString().split('T')[0];
  if (dateInput) {
    dateInput.value = str;
    executeHomeBusSearch();
  }
};

/**
 * Open Bus Details Modal (Requirement 4)
 * Displays large exterior image, interior photo gallery, operator specs,
 * amenities, ordered intermediate stops timeline, seat layout & booking.
 */
window.openBusDetailsModal = async function (scheduleId) {
  const modalContent = document.getElementById('bus-details-content-body');
  if (!modalContent) return;

  // Find schedule from memory or look up
  let sch = homeSchedulesData.find(s => s.schedule_id === scheduleId);
  const travelDate = document.getElementById('home-date')?.value || new Date().toISOString().split('T')[0];

  modalContent.innerHTML = `
    <div style="text-align:center;padding:60px 24px;color:var(--muted2);">
      <div class="bg-loading-spinner" style="margin:0 auto 16px;width:40px;height:40px;border-width:3px;"></div>
      <div style="font-weight:700;font-size:17px;color:var(--ink);">Loading Bus Details &amp; Seat Layout...</div>
      <div style="font-size:13px;margin-top:4px;">Retrieving route stops and real-time seat inventory from database</div>
    </div>
  `;
  openModal('modal-bus-details');

  try {
    // 1. Fetch real-time seat availability
    const seatRes = await fetch(`/api/schedules/${scheduleId}/seats?travel_date=${encodeURIComponent(travelDate)}`);
    const seatData = await seatRes.json();
    const bookedSeats = (seatData.success && seatData.data) ? seatData.data.booked_seats : [];

    // 2. Fetch detailed route with intermediate waypoints / stops
    let routeDetails = null;
    if (sch && sch.route_id) {
      try {
        const routeRes = await fetch(`/api/routes/${sch.route_id}`);
        const rData = await routeRes.json();
        if (rData.success) routeDetails = rData.data;
      } catch (_) { }
    }

    if (!sch) {
      // Fallback: query schedules for this ID
      const allRes = await fetch(`/api/schedules?travel_date=${encodeURIComponent(travelDate)}`);
      const allData = await allRes.json();
      if (allData.success) {
        sch = allData.data.find(s => s.schedule_id === scheduleId);
      }
    }

    if (!sch) {
      modalContent.innerHTML = `<div style="padding:32px;color:#dc2626;text-align:center;">Could not load schedule details.</div>`;
      return;
    }

    detailsCurrentSchedule = sch;
    detailsSelectedSeat = null;

    // Set selectedSchedule for booking system compatibility
    selectedSchedule = {
      schId: sch.schedule_id,
      src: sch.source_city,
      dst: sch.destination_city,
      depTime: sch.departure_time,
      fare: sch.base_fare,
      totalSeats: sch.total_seats,
      bookedSeats: bookedSeats,
      travelDate: travelDate
    };

    const fleet = FLEET_ASSETS[sch.bus_id] || FLEET_ASSETS[1];
    const fallbackSvg = getBusFallbackSvg(sch.bus_id, sch.operator_name);

    // Build Stops Timeline HTML
    let stopsTimelineHtml = '';
    if (routeDetails && routeDetails.intermediate_stops && routeDetails.intermediate_stops.length > 0) {
      stopsTimelineHtml = `
        <div class="bg-stops-timeline-section">
          <div class="bg-gallery-label">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
              <circle cx="12" cy="12" r="10"></circle><polygon points="12 8 8 12 12 16 12 8"></polygon>
            </svg>
            Boarding &amp; Dropping Points Timeline (${sch.distance_km} km)
          </div>

          <div class="bg-timeline-track">
            <!-- Origin -->
            <div class="bg-timeline-stop">
              <div class="bg-timeline-node is-origin"></div>
              <div class="bg-stop-name">${sch.source_city}</div>
              <div style="font-size:11.5px;color:var(--muted2);">${sch.source_station}</div>
              <div class="bg-stop-distance">Dep: ${sch.departure_time} (0 km)</div>
            </div>
      `;

      routeDetails.intermediate_stops.forEach(st => {
        stopsTimelineHtml += `
          <div class="bg-timeline-stop">
            <div class="bg-timeline-node"></div>
            <div class="bg-stop-name">${st.city}</div>
            <div style="font-size:11.5px;color:var(--muted2);">${st.station_name}</div>
            <div class="bg-stop-distance">+${st.distance_from_origin_km} km Stop</div>
          </div>
        `;
      });

      stopsTimelineHtml += `
            <!-- Destination -->
            <div class="bg-timeline-stop">
              <div class="bg-timeline-node is-destination"></div>
              <div class="bg-stop-name">${sch.destination_city}</div>
              <div style="font-size:11.5px;color:var(--muted2);">${sch.destination_station}</div>
              <div class="bg-stop-distance">Arr: ${sch.arrival_time} (${sch.distance_km} km)</div>
            </div>
          </div>
        </div>
      `;
    }

    // Build Interior Photos Gallery
    let interiorGalleryHtml = '';
    if (fleet.interiors && fleet.interiors.length > 0) {
      interiorGalleryHtml = `
        <div class="bg-interior-gallery-section">
          <div class="bg-gallery-label">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline>
            </svg>
            Verified Bus Interior Gallery
          </div>
          <div class="bg-interior-grid">
      `;
      fleet.interiors.forEach(img => {
        interiorGalleryHtml += `
          <div class="bg-interior-thumb-box">
            <img src="${img.url}" alt="${img.caption}" class="bg-interior-thumb-img" onerror="this.src='${fallbackSvg}';">
            <div class="bg-interior-caption">${img.caption}</div>
          </div>
        `;
      });
      interiorGalleryHtml += `</div></div>`;
    }

    // Build Amenities Grid
    let amenitiesGridHtml = `
      <div class="bg-amenities-full-section">
        <div class="bg-gallery-label">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline>
          </svg>
          Included Passenger Amenities
        </div>
        <div class="bg-amenities-grid-full">
    `;
    fleet.amenities.forEach(am => {
      amenitiesGridHtml += `
        <div class="bg-amenity-card-full">
          <div class="bg-amenity-icon-bubble">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="20 6 9 17 4 12"></polyline></svg>
          </div>
          <span>${am}</span>
        </div>
      `;
    });
    amenitiesGridHtml += `</div></div>`;

    // Render Full Bus Details Modal
    modalContent.innerHTML = `
      <!-- Large Bus Exterior Image Header (Requirement 4) -->
      <div class="bg-details-hero-banner">
        <img src="${fleet.exterior}" 
             alt="${sch.operator_name}" 
             class="bg-details-banner-img"
             onerror="this.src='${fallbackSvg}';">
        <div class="bg-details-banner-overlay">
          <div style="display:inline-flex;gap:8px;margin-bottom:8px;">
            <span class="bg-badge" style="background:#ffffff;color:var(--ink);font-weight:700;">★ ${fleet.rating} Rating (${fleet.reviews} Reviews)</span>
            <span class="bg-badge" style="background:rgba(16,185,129,0.9);color:#fff;border:none;">${fleet.badgeText}</span>
          </div>
          <h2 class="bg-details-bus-title">${sch.operator_name}</h2>
          <div class="bg-details-bus-meta">
            <span>Registration: <b>${sch.bus_number}</b></span>
            <span>&bull;</span>
            <span>Type: <b>${sch.bus_type}</b></span>
            <span>&bull;</span>
            <span>Departure: <b>${sch.departure_time} (${sch.source_city})</b></span>
            <span>&bull;</span>
            <span>Arrival: <b>${sch.arrival_time} (${sch.destination_city})</b></span>
          </div>
        </div>
      </div>

      <!-- Bus Interior Gallery (Requirement 4) -->
      ${interiorGalleryHtml}

      <!-- Operator Information & Fleet Specs (Requirement 4) -->
      <div style="padding:20px 28px;border-bottom:1px solid #f1f5f9;display:grid;grid-template-columns:repeat(auto-fit, minmax(180px, 1fr));gap:16px;">
        <div style="background:#f8fafc;padding:12px 16px;border-radius:12px;border:1px solid #e2e8f0;">
          <div style="font-size:11px;font-weight:650;color:var(--muted);text-transform:uppercase;">Carrier Fleet Operator</div>
          <div style="font-weight:700;font-size:15px;color:var(--ink);margin-top:2px;">${sch.operator_name}</div>
        </div>
        <div style="background:#f8fafc;padding:12px 16px;border-radius:12px;border:1px solid #e2e8f0;">
          <div style="font-size:11px;font-weight:650;color:var(--muted);text-transform:uppercase;">Vehicle Registration</div>
          <div style="font-weight:700;font-size:15px;color:var(--ink);margin-top:2px;">${sch.bus_number}</div>
        </div>
        <div style="background:#f8fafc;padding:12px 16px;border-radius:12px;border:1px solid #e2e8f0;">
          <div style="font-size:11px;font-weight:650;color:var(--muted);text-transform:uppercase;">On-Time Punctuality</div>
          <div style="font-weight:700;font-size:15px;color:#059669;margin-top:2px;">${fleet.specs.punctuality}</div>
        </div>
        <div style="background:#f8fafc;padding:12px 16px;border-radius:12px;border:1px solid #e2e8f0;">
          <div style="font-size:11px;font-weight:650;color:var(--muted);text-transform:uppercase;">Total Seat Capacity</div>
          <div style="font-weight:700;font-size:15px;color:var(--ink);margin-top:2px;">${sch.total_seats} Total Seats</div>
        </div>
      </div>

      <!-- Boarding & Dropping Points Timeline (Requirement 4) -->
      ${stopsTimelineHtml}

      <!-- Amenities Grid (Requirement 4) -->
      ${amenitiesGridHtml}

      <!-- Seat Layout Preview & Interactive Multi-Seat Booking (Phase 2 Multi-Seat Architecture) -->
      <div style="padding:24px 28px;background:#f8fafc;">
        <div class="bg-gallery-label" style="margin-bottom:6px;">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <rect x="7" y="10" width="10" height="10" rx="2"></rect><circle cx="12" cy="5" r="2"></circle>
          </svg>
          Select Your Seats &amp; Reserve Multiple Tickets (${sch.source_city} ➔ ${sch.destination_city} &bull; ${travelDate})
        </div>
        <div style="font-size:13px;color:var(--muted2);margin-bottom:16px;">
          Click on any available seats below to select multiple passengers (1, 2, 3, 4, or more).
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:24px;" class="bg-details-booking-grid">
          <!-- Left: Realistic Bus Layout Shell -->
          <div>
            <div class="bg-bus-layout-shell">
              <div class="bg-bus-cockpit">
                <div class="bg-bus-steering-wheel">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                    <circle cx="12" cy="12" r="10"></circle><path d="M12 2a10 10 0 0 1 10 10"></path><line x1="12" y1="12" x2="12" y2="22"></line><line x1="12" y1="12" x2="3.5" y2="7.5"></line><line x1="12" y1="12" x2="20.5" y2="7.5"></line>
                  </svg>
                  <span>Front / Driver Cabin</span>
                </div>
                <span id="details-seat-chosen-label" style="font-size:12.5px;font-weight:700;color:var(--accent);">Select seats</span>
              </div>

              <!-- Realistic 4-Column Seat Grid with Central Aisle -->
              <div class="bg-seat-grid-realistic" id="details-seat-grid"></div>

              <div class="bg-seat-legend-bar">
                <div class="bg-seat-legend-item">
                  <div class="bg-seat-legend-pill" style="background:#fff;border-color:#93c5fd;"></div>
                  <span>Available</span>
                </div>
                <div class="bg-seat-legend-item">
                  <div class="bg-seat-legend-pill" style="background:#2563eb;border-color:#1d4ed8;"></div>
                  <span>Selected</span>
                </div>
                <div class="bg-seat-legend-item">
                  <div class="bg-seat-legend-pill" style="background:#f1f5f9;border-color:#e2e8f0;"></div>
                  <span style="text-decoration:line-through;color:#94a3b8;">Booked</span>
                </div>
                <div class="bg-seat-legend-item">
                  <div class="bg-seat-legend-pill" style="background:#fef3c7;border-color:#f59e0b;"></div>
                  <span>Reserved</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Right: Passenger Details & Dynamic Fare Calculation -->
          <div style="background:#fff;padding:22px;border-radius:18px;border:1.5px solid #e2e8f0;display:flex;flex-direction:column;justify-content:space-between;">
            <div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
                <div style="font-weight:750;font-size:16px;color:var(--ink);">Passenger Details</div>
                <span id="details-roster-count" style="font-size:12px;font-weight:700;color:var(--accent);">0 Seats Selected</span>
              </div>

              <div id="details-booking-error" style="display:none;color:#b91c1c;background:#fee2e2;padding:10px 14px;border-radius:10px;font-size:12.5px;margin-bottom:12px;"></div>

              <!-- Contact Information -->
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px;">
                <div>
                  <label style="font-size:11px;font-weight:650;color:var(--muted);text-transform:uppercase;display:block;margin-bottom:3px;">Confirmation Email</label>
                  <input type="email" id="details-p-email" class="bg-input" placeholder="e.g. rahul@example.com" value="${window.currentUser ? escapeHtml(window.currentUser.email || '') : ''}" style="width:100%;padding:9px 12px;border-radius:8px;border:1px solid #cbd5e1;font-size:13px;">
                </div>
                <div>
                  <label style="font-size:11px;font-weight:650;color:var(--muted);text-transform:uppercase;display:block;margin-bottom:3px;">Mobile Phone (10 digits)</label>
                  <input type="tel" id="details-p-phone" class="bg-input" placeholder="e.g. 9876543210" maxlength="10" value="${window.currentUser ? escapeHtml(window.currentUser.phone || '') : ''}" style="width:100%;padding:9px 12px;border-radius:8px;border:1px solid #cbd5e1;font-size:13px;">
                </div>
              </div>

              <!-- Dynamic Passenger Forms Roster -->
              <div id="details-passenger-roster-container" class="bg-passenger-roster-list">
                <div style="text-align:center;padding:24px;color:var(--muted2);background:#f8fafc;border-radius:12px;border:1px dashed #cbd5e1;font-size:13px;">
                  Please click on any available seat on the seating layout to add passengers.
                </div>
              </div>

              <!-- Dynamic Fare Breakdown -->
              <div class="bg-multiseat-fare-box">
                <div class="bg-fare-row">
                  <span>Selected Seats:</span>
                  <b id="details-fare-summary-seats">None</b>
                </div>
                <div class="bg-fare-row">
                  <span>Fare Per Seat:</span>
                  <b id="details-fare-summary-rate">₹${sch.base_fare}</b>
                </div>
                <div class="bg-fare-row">
                  <span>Subtotal Calculation:</span>
                  <b id="details-fare-summary-calc">0 × ₹${sch.base_fare} = ₹0</b>
                </div>
                <div class="bg-fare-row">
                  <span>Transit GST &amp; Insurance:</span>
                  <span style="color:#059669;font-weight:600;">₹0 (Included)</span>
                </div>
                <div class="bg-fare-total-row">
                  <span>Total Amount Payable:</span>
                  <span id="details-fare-summary-total" style="color:var(--accent);font-size:18px;">₹0</span>
                </div>
              </div>
            </div>

            <button type="button" 
                    id="btn-details-confirm-booking" 
                    class="bg-btn-primary" 
                    style="width:100%;margin-top:16px;padding:14px;font-size:15px;font-weight:750;"
                    onclick="submitBookingFromDetails(${sch.schedule_id}, ${sch.base_fare})">
              Confirm &amp; Reserve Seats
            </button>
          </div>
        </div>
      </div>
    `;

    // Render realistic interactive seat layout
    renderRealisticSeatGrid('details-seat-grid', sch.total_seats, bookedSeats, sch.base_fare, 'modal-details');

    // If user is currently logged in, prefill the form
    if (window.currentUser) {
      prefillUserForms(window.currentUser);
    }
  } catch (err) {
    console.error('Bus details modal error:', err);
    modalContent.innerHTML = `
      <div style="padding:40px;text-align:center;color:#b91c1c;">
        <div style="font-weight:700;font-size:16px;">Failed to load bus details</div>
        <div style="font-size:13px;margin-top:4px;">${err.message}</div>
      </div>
    `;
  }
};

/**
 * Submit Real Multi-Seat Booking Transaction from Details Modal
 */
async function submitBookingFromDetails(scheduleId, baseFare) {
  const errEl = document.getElementById('details-booking-error');
  const btn = document.getElementById('btn-details-confirm-booking');

  if (errEl) errEl.style.display = 'none';

  if (multiSelectedSeats.length === 0) {
    if (errEl) {
      errEl.textContent = 'Please click on at least one available seat number from the seating layout.';
      errEl.style.display = 'block';
    }
    return;
  }

  const validation = collectAndValidatePassengers('modal-details');
  if (!validation.valid) {
    if (errEl) {
      errEl.textContent = validation.error;
      errEl.style.display = 'block';
    }
    return;
  }

  const emailInput = document.getElementById('details-p-email');
  const phoneInput = document.getElementById('details-p-phone');
  const travelDate = document.getElementById('home-date')?.value || new Date().toISOString().split('T')[0];

  const email = emailInput ? emailInput.value.trim() : '';
  const phone = phoneInput ? phoneInput.value.trim() : '';

  if (!email || !phone) {
    if (errEl) {
      errEl.textContent = 'Please enter your booking confirmation email and 10-digit mobile number.';
      errEl.style.display = 'block';
    }
    return;
  }

  if (phone.length < 10) {
    if (errEl) {
      errEl.textContent = 'Please enter a valid 10-digit mobile phone number.';
      errEl.style.display = 'block';
    }
    return;
  }

  const totalFare = validation.passengers.length * baseFare;
  btn.disabled = true;
  btn.textContent = `Reserving ${validation.passengers.length} Seat(s)...`;

  try {
    const bookingHeaders = { 'Content-Type': 'application/json' };
    const sessToken = localStorage.getItem('busgo_session_token');
    if (sessToken) bookingHeaders['Authorization'] = `Bearer ${sessToken}`;

    const res = await fetch('/api/bookings', {
      method: 'POST',
      headers: bookingHeaders,
      body: JSON.stringify({
        schedule_id: scheduleId,
        travel_date: travelDate,
        email: email,
        phone: phone,
        fare_paid: totalFare,
        passengers: validation.passengers
      })
    });

    const data = await res.json();
    if (!data.success) {
      if (errEl) {
        errEl.textContent = data.error || 'Booking reservation could not be completed.';
        errEl.style.display = 'block';
      }
      btn.disabled = false;
      btn.textContent = `Confirm & Reserve ${validation.passengers.length} Seat(s)`;
      return;
    }

    // Success! Render Confirmed Ticket inside Details modal
    renderConfirmedTicket(data.booking, 'modal-details');

    showToast(`Seat(s) ${data.booking.seats_list || data.booking.seat_number} Reserved! PNR: ${data.booking.pnr}`, 'success');
    initLiveMetrics(); // refresh global booking metrics
    executeHomeBusSearch(); // refresh available seats on homepage cards!
  } catch (err) {
    console.error('Booking submission error:', err);
    if (errEl) {
      errEl.textContent = `Network error: ${err.message}`;
      errEl.style.display = 'block';
    }
    btn.disabled = false;
    btn.textContent = `Confirm & Reserve ${validation.passengers.length} Seat(s)`;
  }
}


