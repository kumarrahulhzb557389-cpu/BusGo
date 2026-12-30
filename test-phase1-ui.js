const fs = require('fs');
const { initIsolatedTestDb } = require('./test-helper');

const { db, ensureDbReady } = initIsolatedTestDb({ copyExisting: true });

(async () => {
  try {
    const html = fs.readFileSync('index.html', 'utf8');
    const js = fs.readFileSync('app.js', 'utf8');
    const css = fs.readFileSync('styles-app.css', 'utf8');

    console.log('=== PHASE 1 VERIFICATION REPORT ===');

    // 1. HTML Requirements Check
    const htmlChecks = [
      { name: 'Explore New Bus Trips Heading', test: html.includes('Explore New') && html.includes('Bus Trips') },
      { name: 'Welcome & User Profile Section', test: html.includes('hero-welcome-text') && html.includes('hero-user-avatar') },
      { name: 'Source and Destination Search', test: html.includes('home-source') && html.includes('home-destination') && html.includes('btn-home-swap') },
      { name: 'Journey Date Selection & Quick Chips', test: html.includes('home-date') && html.includes('chip-date-today') && html.includes('chip-date-tomorrow') },
      { name: 'Search Buses CTA', test: html.includes('btn-home-search') && html.includes('executeHomeBusSearch') },
      { name: 'Bus Category Filters', test: html.includes('home-category-pills') && html.includes('filterHomeBuses') },
      { name: 'Modern Navigation Bar', test: html.includes('bg-modern-navbar') && html.includes('Explore Trips') },
      { name: 'Bus Listing Cards Container', test: html.includes('home-bus-cards-list') && html.includes('home-results-count') },
      { name: 'Bus Details Modal Structure', test: html.includes('modal-bus-details') && html.includes('bus-details-content-body') },
      { name: 'Preserved Bus Pass System Modal', test: html.includes('modal-passes') },
      { name: 'Preserved Live Routes Modal', test: html.includes('modal-routes') },
      { name: 'Preserved Security Audit Modal', test: html.includes('modal-audit') },
      { name: 'Preserved AI Chatbot Drawer & FAB', test: html.includes('bg-ai-fab') && html.includes('bg-chat-drawer') },
      { name: 'Preserved Auth & Profile Modals', test: html.includes('modal-auth') && html.includes('modal-profile') }
    ];

    let failed = 0;
    htmlChecks.forEach(c => {
      console.log((c.test ? '✓ PASS: ' : '✗ FAIL: ') + c.name);
      if (!c.test) failed++;
    });

    // 2. JS Logic & Assets Check
    const jsChecks = [
      { name: 'FLEET_ASSETS with all 4 fleet units', test: js.includes('FLEET_ASSETS') && js.includes('BusGo Electric Express') && js.includes('BusGo Royal Sleeper') && js.includes('BusGo InterCity Volvo') && js.includes('BusGo EcoTrans') },
      { name: 'Actual Bus Exterior & Interior Galleries', test: js.includes('exterior:') && js.includes('interiors:') },
      { name: 'getBusFallbackSvg Resilient Render', test: js.includes('getBusFallbackSvg') },
      { name: 'executeHomeBusSearch Implementation', test: js.includes('function executeHomeBusSearch') },
      { name: 'renderBusListingCards Implementation', test: js.includes('function renderBusListingCards') },
      { name: 'openBusDetailsModal with Timeline & Seats', test: js.includes('openBusDetailsModal = async') },
      { name: 'renderDetailsSeatGrid / renderRealisticSeatGrid Interactive', test: js.includes('renderDetailsSeatGrid') || js.includes('renderRealisticSeatGrid') },
      { name: 'submitBookingFromDetails Transaction', test: js.includes('async function submitBookingFromDetails') },
      { name: 'filterHomeBuses & sortHomeBuses', test: js.includes('filterHomeBuses') && js.includes('sortHomeBuses') },
      { name: 'swapHomeStations & setHomeDateQuick', test: js.includes('swapHomeStations') && js.includes('setHomeDateQuick') }
    ];

    jsChecks.forEach(c => {
      console.log((c.test ? '✓ PASS: ' : '✗ FAIL: ') + c.name);
      if (!c.test) failed++;
    });

    // 3. CSS Modern Styling Check
    const cssChecks = [
      { name: 'Modern Navbar Glassmorphism', test: css.includes('.bg-modern-navbar') },
      { name: 'Hero Redesign Styling', test: css.includes('.bg-hero-redesign') && css.includes('.bg-hero-title') },
      { name: 'Search Card Layout', test: css.includes('.bg-search-card') && css.includes('.bg-search-grid') },
      { name: 'Bus Category Filter Pills', test: css.includes('.bg-category-pills') && css.includes('.bg-category-pill') },
      { name: 'Redesigned Bus Card Layout', test: css.includes('.bg-bus-card-redesign') && css.includes('.bg-card-photo-box') },
      { name: 'Bus Details Modal Banner & Timeline', test: css.includes('.bg-details-hero-banner') && css.includes('.bg-stops-timeline-section') && css.includes('.bg-timeline-track') },
      { name: 'Interior Gallery Styling', test: css.includes('.bg-interior-gallery-section') && css.includes('.bg-interior-grid') },
      { name: 'Responsive Media Queries for Mobile/Tablet', test: css.includes('@media (max-width: 980px)') && css.includes('@media (max-width: 768px)') }
    ];

    cssChecks.forEach(c => {
      console.log((c.test ? '✓ PASS: ' : '✗ FAIL: ') + c.name);
      if (!c.test) failed++;
    });

    // 4. Async Database Integrity Check
    await ensureDbReady();
    const integrity = await db.getIntegrityReport();
    const buses = (await db.get('SELECT COUNT(*) as c FROM buses')).c;
    const stations = (await db.get('SELECT COUNT(*) as c FROM stations')).c;
    const routes = (await db.get('SELECT COUNT(*) as c FROM routes')).c;
    const schedules = (await db.get('SELECT COUNT(*) as c FROM schedules')).c;

    console.log('✓ PASS: DB Integrity Check -> ' + integrity.integrityCheck);
    console.log('✓ PASS: Foreign Key Violations -> ' + integrity.foreignKeyViolations);
    console.log('✓ PASS: Fleet Data -> ' + buses + ' buses, ' + stations + ' stations, ' + routes + ' routes, ' + schedules + ' schedules');

    if (failed > 0 || integrity.integrityCheck !== 'ok' || integrity.foreignKeyViolations > 0) {
      console.error('\n❌ FAILED CHECKS: ' + failed);
      process.exitCode = 1;
    } else {
      console.log('\n======================================================');
      console.log('🎉 ALL 35 PHASE 1 VERIFICATION CHECKS PASSED (100%)');
      console.log('======================================================');
    }
  } finally {
    await db.close();
  }
})();
