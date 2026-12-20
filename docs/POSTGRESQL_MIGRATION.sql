-- KIU Unified Digital Campus (KIU-UDC)
-- Target Institutional Relational Schema (PostgreSQL 16+)
-- Migration path from MVP Repository/Firestore to Authoritative System of Record (PDF Section 6 & 7)

CREATE TABLE campuses (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(16) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  location VARCHAR(200) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE faculties (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(16) NOT NULL UNIQUE,
  name VARCHAR(180) NOT NULL,
  campus_id VARCHAR(64) NOT NULL REFERENCES campuses(id),
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE departments (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(16) NOT NULL UNIQUE,
  name VARCHAR(180) NOT NULL,
  faculty_id VARCHAR(64) NOT NULL REFERENCES faculties(id),
  campus_id VARCHAR(64) NOT NULL REFERENCES campuses(id),
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE users (
  id VARCHAR(64) PRIMARY KEY,
  auth_uid VARCHAR(128) NOT NULL UNIQUE,
  email VARCHAR(160) NOT NULL UNIQUE,
  display_name VARCHAR(160) NOT NULL,
  status VARCHAR(32) NOT NULL CHECK (status IN ('ACTIVE', 'SUSPENDED', 'PENDING_ACTIVATION')),
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_login_at TIMESTAMPTZ
);

CREATE TABLE role_assignments (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL REFERENCES users(id),
  role_code VARCHAR(32) NOT NULL,
  campus_id VARCHAR(64) REFERENCES campuses(id),
  faculty_id VARCHAR(64) REFERENCES faculties(id),
  department_id VARCHAR(64) REFERENCES departments(id),
  valid_from DATE NOT NULL,
  valid_to DATE,
  granted_by VARCHAR(64) NOT NULL REFERENCES users(id),
  active BOOLEAN NOT NULL DEFAULT TRUE
);

-- Financial Ledgers strictly in INTEGER MINOR UNITS (paisa)
CREATE TABLE fee_heads (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  title VARCHAR(180) NOT NULL,
  amount_paisa BIGINT NOT NULL CHECK (amount_paisa >= 0),
  mandatory BOOLEAN NOT NULL DEFAULT TRUE,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE challans (
  id VARCHAR(64) PRIMARY KEY,
  reference_number VARCHAR(64) NOT NULL UNIQUE,
  student_user_id VARCHAR(64) NOT NULL REFERENCES users(id),
  term_id VARCHAR(64) NOT NULL,
  discount_paisa BIGINT NOT NULL DEFAULT 0 CHECK (discount_paisa >= 0),
  net_payable_paisa BIGINT NOT NULL CHECK (net_payable_paisa >= 0),
  payment_state VARCHAR(32) NOT NULL,
  reconciliation_ref VARCHAR(64),
  issued_by VARCHAR(64) NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Append-only Audit Trail (prevent UPDATE/DELETE via database role grants)
CREATE TABLE audit_events (
  id VARCHAR(64) PRIMARY KEY,
  actor_id VARCHAR(64) NOT NULL,
  actor_role VARCHAR(32) NOT NULL,
  action VARCHAR(96) NOT NULL,
  resource_type VARCHAR(64) NOT NULL,
  resource_id VARCHAR(64) NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reason TEXT NOT NULL,
  request_id VARCHAR(64) NOT NULL,
  before_summary TEXT NOT NULL,
  after_summary TEXT NOT NULL
);
