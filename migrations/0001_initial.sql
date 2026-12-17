CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'customer')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS email_codes (
  email TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  email TEXT NOT NULL REFERENCES users(email),
  service_id TEXT NOT NULL CHECK (service_id IN ('sculpted', 'overlay')),
  set_id TEXT NOT NULL CHECK (set_id IN ('basic', 'standard', 'premium', 'intermediate', 'exclusive')),
  address TEXT NOT NULL,
  is_gift_reservation INTEGER NOT NULL DEFAULT 0,
  appointment_group_id TEXT,
  visit_kind TEXT NOT NULL DEFAULT 'service'
    CHECK (visit_kind IN ('service', 'allergy_test', 'allergy_service')),
  price REAL NOT NULL,
  deposit REAL NOT NULL DEFAULT 30,
  status TEXT NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested', 'confirmed', 'completed', 'cancelled')),
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS bookings_one_active_per_day
  ON bookings(date) WHERE status != 'cancelled';
CREATE INDEX IF NOT EXISTS bookings_group_id ON bookings(appointment_group_id);

CREATE TABLE IF NOT EXISTS loyalty_transactions (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL REFERENCES users(email),
  booking_id TEXT REFERENCES bookings(id),
  coins INTEGER NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS loyalty_one_service_reward_per_booking
  ON loyalty_transactions(booking_id)
  WHERE booking_id IS NOT NULL AND reason = 'Servicio completado';

CREATE TABLE IF NOT EXISTS deposit_credits (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL REFERENCES users(email),
  booking_id TEXT NOT NULL UNIQUE REFERENCES bookings(id),
  amount REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'available'
    CHECK (status IN ('available', 'applied')),
  created_at TEXT NOT NULL,
  applied_at TEXT
);

CREATE TABLE IF NOT EXISTS gift_cards (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  purchaser_email TEXT NOT NULL REFERENCES users(email),
  amount INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_payment'
    CHECK (status IN ('pending_payment', 'active', 'redeemed', 'expired', 'cancelled')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS gift_card_redemptions (
  id TEXT PRIMARY KEY,
  gift_card_id TEXT NOT NULL REFERENCES gift_cards(id),
  booking_id TEXT NOT NULL UNIQUE REFERENCES bookings(id),
  redeemed_amount INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS media (
  id TEXT PRIMARY KEY,
  file_name TEXT NOT NULL UNIQUE,
  original_name TEXT NOT NULL,
  uploaded_by TEXT NOT NULL REFERENCES users(email),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL
);
