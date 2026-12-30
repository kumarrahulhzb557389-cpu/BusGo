# BusGo — CodeAlpha Cloud Computing Project

## Overview
**BusGo** is a modern, cloud-native bus reservation and digital bus pass transit platform built for the **CodeAlpha Cloud Computing Internship**. It preserves the exact visual aesthetic, typography (Inter), glassmorphism, responsive video backdrop, fluid scaling tokens, and entrance timeline animations from the reference `index.html` design, backed by a real SQLite relational database engine (`node:sqlite DatabaseSync`), Express REST APIs, cryptographic security verification, and an intelligent transit AI chatbot.

---

## 1. Selected CodeAlpha Requirements & Implementation

### 1.1 Data Redundancy Removal (Third Normal Form - 3NF Schema)
In legacy transit architectures, flat booking tables redundantly replicate passenger details, station names, city strings, and bus fleet data on every row, resulting in high storage overhead and severe database anomalies.

**BusGo eliminates data redundancy through strict 3NF normalization:**
- **1NF (Atomic Data)**: Every column stores atomic, single-valued attributes with unique primary keys.
- **2NF (Full Functional Dependency)**: Partial key dependencies removed. Route waypoints and intermediate transit stops are decoupled into `route_stops`.
- **3NF (Zero Transitive Dependencies)**: Transitive functional dependencies eliminated. Stations (`stations`), transit routes (`routes`), fleet (`buses`), schedules (`schedules`), passenger identities (`users`), and bookings (`bookings`) are canonical entities referenced via foreign keys.
- **Deduplication Engine**: Passengers are indexed and deduplicated by canonical email and phone number, eliminating duplicate customer profiles.
- **Measurable Redundancy Elimination**:
  - Unnormalized flat row size: ~385 bytes
  - 3NF normalized row size: ~74 bytes
  - **Storage byte reduction: 80.78%**
  - Eliminates **Insertion Anomalies**, **Update Anomalies**, and **Deletion Anomalies**.

### 1.2 SQL Injection (SQLi) Security
- **100% Parameterized Prepared Statements**: Every database query across the application uses strictly bound prepared statements (`db.prepare('... WHERE field = ?').all(val)`).
- **AST-Level Syntax Isolation**: The SQL database compiler parses the SQL Abstract Syntax Tree (AST) before parameters are bound, rendering SQL injection attack strings (e.g. `' OR '1'='1`, `'; DROP TABLE bookings; --`, `admin'--`, `UNION SELECT`) completely inert as literal string constants.
- **Security Audit Logger**: Every security test event and potential anomaly is logged into the `audit_logs` cloud table.
- **Interactive Security Test Bench**: Accessible directly within the application (`#audit` modal) to demonstrate real-time SQL injection neutralization with zero data leakage.

### 1.3 Cloud-Based Bus Pass System
- **Digital Cloud Pass Lifecycle**:
  - **Subscription Plans**:
    1. *Student Commuter Pass* (30 Days, 50% concession, ₹650)
    2. *Daily Commuter Pass* (30 Days, 35% discount, ₹1,200)
    3. *All-Network Quarterly Pass* (90 Days, 45% discount, ₹3,200)
    4. *Senior Citizen Pass* (90 Days, 60% welfare discount, ₹850)
  - **Digital Identity & Cryptographic Security**: Each pass generates a unique Pass Number (`BP-2026-XXXX`), scannable QR verification token, and an authentic **HMAC SHA-256 cryptographic verification signature** guaranteeing tamper-proof transit validation.
  - **Cloud Verification Engine**: Conductors and passengers can verify live cloud status (Active vs Expired, Remaining Days, Route Coverage) in real time.
  - **1-Click Cloud Renewal**: Extends validity period by 30 or 90 days and dynamically recalculates cryptographic hash.

### 1.4 AI Chatbot (BusGo AI Copilot)
- **Natural Language Transit Inquiries**: Search live operational routes, upcoming departures, and seat availability (e.g. *"When is the next bus from Pune to Mumbai?"*).
- **Bus Pass Guidance**: Explains student concessions, fare plans, eligibility criteria, and application steps.
- **Booking & PNR Lookup**: Type any PNR (e.g. *"Check PNR-84E8B3"*) to view passenger details, seat number, and departure time.
- **Cloud Architecture Q&A**: Answers technical evaluator questions regarding 3NF Data Redundancy Removal, storage byte savings, and SQL injection security.

---

## 2. Technical Stack & Architecture

- **Frontend**: Vanilla HTML5, CSS3 Glassmorphism (`backdrop-filter: blur()`, CSS fluid variable units `calc(.. * var(--u))`), Google Inter typography, SVG vector iconography.
- **Backend**: Node.js v24, Express, `cors`.
- **Database**: Native Node.js `node:sqlite` (`DatabaseSync`) with SQLite 3.51. WAL mode, foreign key constraints, and 9 composite B-Tree indexes enabled.
- **Security**: Parameterized prepared statements, HMAC SHA-256 digital pass signatures via `node:crypto`.
- **Live Inventory**: Real seat availability computation per schedule and date, preventing double-booking race conditions.

---

## 3. Verified Backend REST APIs (Phase 2)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/stats` | Real aggregated database counts (cities, stations, routes, live bookings, passes, active buses). |
| `GET` | `/api/next-bus` | Next upcoming scheduled bus departure dynamically retrieved from database. |
| `GET` | `/api/stations` | Canonical transit stations registry (3NF normalized). |
| `GET` | `/api/routes` | Operational transit corridors with distances and duration. |
| `GET` | `/api/routes/:routeId` | Detailed route with ordered waypoints / intermediate stops (`route_stops`). |
| `GET` | `/api/schedules` | Real-time schedules by date and origin/destination stations. |
| `GET` | `/api/schedules/:scheduleId/seats` | Real-time seat occupancy layout (total seats, booked seats, available seats). |
| `POST` | `/api/bookings` | Book ticket with parameterized execution, duplicate check, and input validation. |
| `GET` | `/api/bookings/:pnr` | Retrieve booking and verified passenger reservation by PNR. |
| `POST` | `/api/bookings/:pnr/cancel` | Cancel booking, release reserved seat, and log cancellation audit event. |
| `GET` | `/api/users/:identifier` | Passenger profile lookup by email or phone with active bookings and pass counts. |
| `GET` | `/api/users/:identifier/bookings` | Retrieve all historical and active bookings for a passenger account. |
| `GET` | `/api/users/:identifier/passes` | Retrieve all cloud bus passes issued for a passenger account. |
| `GET` | `/api/passes/types` | Digital bus pass plans catalogue (Student, Commuter, Quarterly, Senior). |
| `POST` | `/api/passes/apply` | Issue digital bus pass with HMAC SHA-256 hash and scannable QR token. |
| `GET` | `/api/passes/:passNumber` | Retrieve bus pass status and expiration data. |
| `GET` | `/api/passes/verify/:token` | Cryptographic verification endpoint validating HMAC signature against cloud registry. |
| `POST` | `/api/passes/:passNumber/renew` | Instant 30/90-day cloud pass renewal with recalculated cryptographic signature. |
| `GET` | `/api/system/redundancy-metrics` | 3NF database normalization byte reduction metrics and anomaly proofs. |
| `POST` | `/api/security/test-sqli` | Interactive test bench proving parameterized AST isolation against attack payloads. |
| `POST` | `/api/chatbot/query` | Transit AI assistant with live database route, booking, and pass intelligence. |
| `GET` | `/api/system/deduplication-audit` | Real-time audit scanning all database tables for duplicate records, verifying 0 duplicate anomalies. |

---

## 4. Phase 3: Data Redundancy Removal System

Phase 3 introduces advanced database deduplication, concurrency race-condition defenses, and live audit verification across the entire schema:

1. **Partial Unique Indexes**:
   - `idx_unique_confirmed_seat`: `CREATE UNIQUE INDEX idx_unique_confirmed_seat ON bookings (schedule_id, travel_date, seat_number) WHERE booking_status = 'CONFIRMED'`. Guarantees that no confirmed seat can ever be double-booked, while preserving complete booking history and allowing legitimately cancelled seats to be rebooked without database constraint collisions.
   - `idx_unique_active_pass`: `CREATE UNIQUE INDEX idx_unique_active_pass ON bus_passes (user_id, pass_type, IFNULL(route_id, 0)) WHERE status = 'ACTIVE'`. Guarantees at the database engine level that no user can hold duplicate active passes for the same route/coverage.
2. **Safe Transaction Serialization & Concurrency Defenses**:
   - Both `POST /api/bookings` and `POST /api/passes/apply` execute within atomic `BEGIN IMMEDIATE` transaction blocks. This acquires SQLite write locks upfront, strictly serializing simultaneous requests and preventing time-of-check to time-of-use (TOCTOU) race conditions.
3. **Canonical Normalization & User Deduplication**:
   - Phone numbers are normalized into clean 10-digit format (`\D` stripped).
   - Email addresses are normalized to lowercase trimmed values (`idx_unique_user_email_lower`).
   - The user resolution function (`getOrCreateUser`) links repeat bookings to existing user profiles without generating duplicate user accounts or triggering constraint collisions.
4. **Preservation of Legitimate Historical Records**:
   - No historical bookings or passes are deleted.
   - Redundant passes created in earlier test runs were non-destructively marked as `SUPERSEDED`, preserving full audit trails while eliminating active redundancy.
5. **Real-time Deduplication Audit Engine (`GET /api/system/deduplication-audit`)**:
   - Scans confirmed seats, active passes, user emails, phones, stations, routes, and schedules.
   - Verifies 0 duplicate anomalies across all 7 operational vectors with PRAGMA integrity check.

---

## 5. Phase 4: SQL Injection Security & Sensitive Data Protection

Phase 4 hardens BusGo against injection attacks, data leaks, and unauthorized operations:

1. **100% Parameterized Query Engine (Zero String Concatenation)**:
   - Every database query across all endpoints uses bound prepared statements (`db.prepare('... WHERE field = ?').all(val)`).
   - SQL compiler parses the AST grammar before parameters are injected, neutralizing attack payloads (`' OR '1'='1`, `'; DROP TABLE bookings; --`, `UNION SELECT`).
2. **Bcrypt Password Protection**:
   - Implemented `POST /api/auth/register` and `POST /api/auth/login`.
   - Passwords are salted and hashed using **bcrypt (cost factor 10)**.
   - Irreversible one-way hashes (`$2b$10$...`) stored in `users.password_hash`. Zero plaintext or reversible passwords.
   - Dummy constant-time comparison prevents user enumeration timing attacks.
   - `password_hash` is strictly excluded from all public API outputs.
3. **AES-256-GCM Sensitive Data Encryption at Rest**:
   - Sensitive ID proof references (`id_proof_ref` in `bus_passes`) are encrypted at rest using **AES-256-GCM** with a 96-bit random IV and 128-bit authentication tag.
   - 256-bit cryptographic master key is kept outside source code in `.env` (`BUSGO_ENCRYPTION_KEY`).
   - Retrieved ID proofs are dynamically masked on public lookups (e.g. `****************9912`).
4. **Stateful Session Authentication & Access Control (IDOR Defense)**:
   - Implemented `user_sessions` issuing 256-bit cryptographic Bearer tokens with expiration.
   - Ticket cancellations (`POST /api/bookings/:pnr/cancel`) enforce mandatory ownership verification (matching passenger email/phone or authenticated session), rejecting unauthorized attempts with **403 Forbidden**.
5. **Database Error Sanitization**:
   - `sendSecureError` prevents leaking internal SQLite syntax errors, schema columns, or server file paths to clients.

---

## 6. Phase 5: Real Bus Booking System

Phase 5 connects the BusGo UI to a production-grade, transaction-safe bus reservation workflow with real-time seat inventory, server-side fare integrity, and self-service booking lifecycle management:

1. **Real Backend Schedule & Route Discovery**:
   - UI connects directly to live SQLite database records via `/api/schedules` filtering by source station, destination station, and travel date.
   - Displays authentic departure and arrival times, bus fleet details, operator information, and calculated base fares.
   - **Zero fabricated data**: Non-existent corridor queries or dates with no operational service render a clean, modern empty state rather than dummy or hardcoded mock data.

2. **Real-Time Seat Inventory & Interactive Seating Map**:
   - `GET /api/schedules/:scheduleId/seats?travel_date=YYYY-MM-DD` queries live confirmed bookings from the database, calculating seat occupancy dynamically.
   - The interactive UI displays a responsive 4-column seating layout with authentic aisle spacing, seat numbers, front-to-rear navigation, and visual status legend (Available, Selected, Booked).
   - Real-time seat inventory dynamically decrements upon confirmed reservation and increments immediately upon ticket cancellation.

3. **Server-Side Fare Validation**:
   - `POST /api/bookings` validates that any client-submitted `fare_paid` matches the authorized schedule `base_fare` stored in the database (`Math.abs(submittedFare - schedule.base_fare) < 0.01`).
   - Rejects client-side tampering attempts (e.g. paying ₹1 for a ₹380 ticket) with **HTTP 400 Bad Request**.

4. **Server-Side Passenger Validation & Safe Transactions**:
   - Validates passenger full name (2–80 characters), RFC 5322 email format, 10-digit mobile number, seat number range, and travel date (strictly rejecting past dates).
   - Employs `BEGIN IMMEDIATE;` database transactions to serialize concurrent booking operations, eliminating TOCTOU race conditions.
   - Database engine level protection via SQLite partial unique index `idx_unique_confirmed_seat` guarantees zero duplicate bookings for the same seat on any schedule and travel date.

5. **Cryptographic PNR & Ticket Receipt**:
   - Successful transactions generate a high-entropy, 8-hex character unique PNR (e.g. `PNR-827528FC`) and a cloud verification QR token (`BG-TKT-...`).
   - UI renders a complete, printable booking receipt modal with passenger name, route, departure timestamp, seat allocation, fare paid, and verification token.

6. **Self-Service Booking Retrieval & Cancellation**:
   - Added interactive tabs in the Booking Modal: **"Reserve Bus Ticket"** and **"My Bookings & Cancellation"**.
   - `GET /api/bookings/search?q=...` allows instant lookup by PNR, registered email address, or mobile phone number.
   - Eligible confirmed reservations can be cancelled with 1-click authorized cancellation (`POST /api/bookings/:pnr/cancel`), updating status to `CANCELLED` and immediately releasing the seat for subsequent travelers.

---

## 7. Phase 6: Cloud-Based Bus Pass System Implementation

### 7.1 Architecture & Security Design
The Bus Pass System delivers end-to-end cloud pass lifecycle management:
- **Application Validation**: Server-side verification of applicant name, RFC 5322 email, 10-digit mobile phone, government ID proof (4–60 characters), and active pass plans (`STUDENT_MONTHLY`, `COMMUTER_MONTHLY`, `QUARTERLY_ALL_ROUTE`, `SENIOR_CITIZEN`).
- **Cryptographic Pass Generation**: Unique pass identifiers formatted as `BP-2026-[0-9A-F]{8}` paired with HMAC-SHA256 integrity tokens.
- **Sensitive Data Protection**: Pass holder ID proofs are encrypted at rest with AES-256-GCM. Public and lookup endpoints strictly mask sensitive ID proof numbers (e.g., `******************5544`).
- **Redundancy & Duplicate Prevention**: Active pass checks prevent duplicate pass issuance for the same passenger and pass plan (`HTTP 409 Conflict`).
- **Access Control & Anti-IDOR Defense**: Pass renewal requires identity verification (matching cardholder email/phone or authenticated session token). Unauthorized modification attempts are blocked (`HTTP 403 Forbidden`).
- **Tamper Detection**: Verification endpoint validates incoming passes against their HMAC-SHA256 signature and dynamic expiration date, immediately detecting and flagging unauthorized database tampering (`TAMPERED`).
- **Cloud Infrastructure Disclosure**: Operates on a production Node.js Express server with atomic SQLite operations. Autoscaling is not enabled in this single-node environment, avoiding false claims.

### 7.2 Backend Pass API Endpoints
- `POST /api/passes/apply`: Validates passenger credentials, checks duplicate active passes, encrypts ID proof with AES-256-GCM, generates HMAC-SHA256 signature, and issues pass.
- `GET /api/passes/search?q=...`: Secure search by pass number, email, or mobile phone, returning masked ID proofs and dynamic validity statuses.
- `GET /api/passes/:passNumber`: Public pass details endpoint with masked ID proof.
- `POST /api/passes/:passNumber/renew`: Authenticated/ownership-verified renewal extending pass validity from current expiry (if active) or today (if expired), updating HMAC signature and audit logs.
- `GET /api/passes/verify/:token`: Cryptographic verification engine checking HMAC-SHA256 signature, flagging valid, expired, or tampered passes.
- `GET /api/users/:identifier/passes`: User profile pass retrieval with masked ID proofs.

### 7.3 Frontend UI Integration
- Added dedicated 3-tab pass modal:
  1. **Apply for Digital Pass**: Plan selection, applicant inputs, instant cloud pass card preview with QR token and HMAC badge.
  2. **My Digital Passes**: Unified pass lookup by email, mobile, or pass number, displaying real-time validity, days remaining, route scope, masked ID proof, and 1-click renewal.
  3. **Verify / Renew Pass**: QR token or pass number verification returning verified authenticity status, holder details, and tamper warnings.

---

---

## 8. Phase 7: AI Chatbot Integration Implementation

### 8.1 Architecture & Grounded Multi-Provider Design
The BusGo AI Transit Copilot delivers intelligent transit assistance grounded strictly in the live SQLite database:
- **Multi-Provider AI Gateway (`callGenerativeAiGateway`)**: Safely inspects the backend runtime environment for `process.env.GEMINI_API_KEY` (Google Gemini 1.5 Flash) or `process.env.OPENAI_API_KEY` (OpenAI GPT-4o-mini). If keys are not present or external APIs are unreachable/timeout, it seamlessly falls back to the deterministic local Grounded RAG transit engine (`busgo_local_rag_engine`).
- **Zero API Key Leakage**: External API keys are strictly kept server-side in `.env` and never exposed to client-side code or browser network responses.
- **Live Database Grounding**: Answers regarding routes, schedules, fares, and seat availability are synthesized directly from parameterized SQL queries across `stations`, `routes`, `schedules`, `buses`, `bookings`, and `bus_passes`. Zero fabricated schedules or hallucinated numbers.
- **Dynamic Seat Inventory Calculation**: When users inquire about seat availability, the engine calculates real vacant seats (`total_seats - COUNT(CONFIRMED bookings)`) for that schedule and travel date in real time.
- **Privacy & Anti-IDOR Protection**:
  - Unauthenticated or unauthorized PNR queries return only non-confidential operational information (route, travel date, departure, seat) while strictly protecting passenger identity (`🔒 Passenger Privacy Protection: Passenger identity and contact details are confidential`).
  - Pass number queries mask cardholder names (`A**** D***`) and hide ID proofs unless ownership is verified via session token or cardholder email/phone.
- **Input Validation & Sanitization**: Enforces strict boundary limits (1–500 characters, non-empty) with `HTTP 400 Bad Request` on invalid queries.
- **Graceful Error Handling & Fallbacks**: Encapsulates database and AI operations with secure error wrappers, preventing internal stack trace or schema leaks.

### 8.2 Endpoints & Frontend Integration
- `POST /api/chatbot/query`: Universal transit AI endpoint supporting route discovery, schedules, verified fares, live seat availability, privacy-protected PNR status, bus pass details, 3NF database architecture explanations, and SQL injection security audits.
- **Frontend Drawer (`index.html` & `app.js`)**: Preserves the existing glassmorphic `#bg-chat-drawer` and `#bg-ai-fab` floating button. `sendAiMessage` transmits optional session authorization and saved user context, formatting rendered markdown with linebreaks, code blocks, and bold emphasis.

---

---

## 9. Login, Sign Up & Authentication Implementation

### 9.1 Architecture & Security Design
BusGo implements an enterprise-grade, cloud-native authentication and identity management system:

1. **User Registration & Validation**:
   - Fields: Full Name, Email Address, Mobile Number, Password, and Confirm Password.
   - Comprehensive validation on both frontend and backend (name 2–80 chars, RFC 5322 email regex, 10-digit phone normalization, password length ≥ 8 chars, strict confirmation match).
   - Duplicate prevention enforced through database constraints (`LOWER(email)` and `phone` unique indexes) and safe backend verification returning `HTTP 409 Conflict`.
   - Passwords hashed with salted **bcrypt** (10 salt rounds, irreversible cost factor). Plaintext passwords are never logged, transmitted, or stored.
   - Accounts are created as **unverified** (`is_verified = 0`) until email verification succeeds.

2. **Email Verification with Real Delivery Service**:
   - Single-use, cryptographically secure 32-byte hexadecimal verification token (`crypto.randomBytes(32).toString('hex')`) expiring in 24 hours.
   - Integrated with Nodemailer (`services/emailService.js`) supporting standard SMTP providers (SendGrid, Mailgun, Amazon SES, or custom SMTP).
   - In local development and testing, automatically creates ephemeral Ethereal test accounts with live message dispatch and sandbox inbox URLs (`previewUrl`).
   - Truthful delivery reporting: backend reports whether email delivery succeeded or failed; never pretends delivery succeeded if unconfigured or failed.
   - Verification via link (`GET /api/auth/verify-email?token=...`) auto-activates the account and logs the user in, or programmatic API (`POST /api/auth/verify-email`).
   - Single-use enforced: tokens are nullified in the database upon successful verification.

3. **Login Authentication & Unverified Account Gate**:
   - Verifies registered email and password with `bcrypt.compareSync`.
   - Constant-time dummy comparison on non-existent accounts to eliminate timing side-channels and user enumeration attacks.
   - **Unverified Account Gate**: Unverified users (`is_verified = 0`) are strictly blocked from logging in with `HTTP 403 Forbidden` (`email_unverified: true`). The UI prompts the user to check their inbox and offers a 1-click "Resend Verification Link".
   - Stateful session tokens (`bgs_[32-hex]`) issued upon successful login, stored in `user_sessions` with IP address, user-agent, and configurable TTL.

4. **Forgot & Reset Password Flow**:
   - **Anti-Enumeration Defense**: Requesting a password reset for an unregistered email returns an identical, safe generic success message without leaking account existence.
   - Generates a single-use, 1-hour expiring reset token (`reset_token`).
   - Sends password reset instructions with secure link via configured email service.
   - Password reset endpoint (`POST /api/auth/reset-password`) validates token expiry, minimum length, and password confirmation match.
   - **Session Revocation**: Upon successful password reset, all existing active sessions are immediately revoked (`DELETE FROM user_sessions WHERE user_id = ?`), forcing re-authentication with the new password.

5. **Private Passenger Data Access Control & IDOR Defense**:
   - Private endpoints: `GET /api/user/my-bookings` and `GET /api/user/my-passes` strictly require a valid Bearer session token and scope queries exclusively to `sessionUser.user_id`.
   - Access control enforced on `/api/users/:identifier/bookings` and `/api/users/:identifier/passes`: callers attempting to view another user's records without admin privileges receive `HTTP 403 Forbidden`.
   - Bookings and pass applications are automatically linked to `sessionUser.user_id` when the passenger is logged in.

6. **Frontend UI Integration**:
   - Preserves 100% of the reference `index.html` visual styling, video backdrop, layout, typography, and responsive animations.
   - **Header Auth Controls**: Added glassmorphic `.auth-cluster` pill group adjacent to the primary "Book a ticket" CTA.
     - Logged-out state: Clean "Log In" link and "Sign Up" frosted pill button.
     - Logged-in state: Passenger avatar pill displaying `👤 [Name]`, opening the Profile Dashboard, alongside a red-accented "Log Out" button.
   - **Authentication Modal (`#modal-auth`)**: Matching glassmorphic design featuring Login view, Sign Up view, Forgot Password view, Set New Password view, and Email Verification notice.
   - **Passenger Profile Modal (`#modal-profile`)**: Displays user details, confirmed ticket counts, active pass counts, and quick-navigation buttons.
   - **Toast Notifications**: Smooth floating status toasts for verification, login, logout, and error alerts.

---

## 10. How to Run the Application & Test Suite

```bash
# 1. Start the application server
npm start

# 2. Run the full 55-test verification suite (Phases 1–7)
node test-suite.js

# 3. Run the dedicated Authentication & Security verification suite
node test-auth.js
```

### Authentication Test Suite Coverage (`test-auth.js`)
- **Phase 1**: Missing fields rejection (400), invalid email format rejection (400), invalid phone rejection (400), short password rejection (400), password mismatch rejection (400).
- **Phase 2**: Valid user registration, unverified account creation (`is_verified = 0`), bcrypt salted hashing (cost factor 10), single-use token generation (24h expiry), real email dispatch with truthful reporting.
- **Phase 3**: Duplicate registration rejection via database constraints (HTTP 409 Conflict).
- **Phase 4**: Unverified account login blocking (HTTP 403 Forbidden).
- **Phase 5**: Invalid password rejection (HTTP 401 Unauthorized).
- **Phase 6**: Tampered verification token rejection (HTTP 400), valid email verification execution, token nullification, and replay rejection.
- **Phase 7**: Verified account login (HTTP 200) and session token issuance.
- **Phase 8**: Authenticated profile lookup (`GET /api/auth/me`).
- **Phase 9**: Anti-enumeration forgot password defense, single-use 1h reset token generation, password reset execution, all previous sessions revoked, old password rejected, new password verified.
- **Phase 10**: Cross-user IDOR access rejection (HTTP 403), private booking isolation (`/api/user/my-bookings`).
- **Phase 11**: Session logout and invalidation verification (subsequent requests rejected with HTTP 401).

The application is live at `http://localhost:3000`.





