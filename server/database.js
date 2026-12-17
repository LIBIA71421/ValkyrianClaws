import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function createDatabase(databasePath = process.env.DATABASE_PATH ?? 'data/valkyrian.sqlite') {
  if (databasePath !== ':memory:') mkdirSync(dirname(databasePath), { recursive: true });
  const db = new Database(databasePath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(`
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
      service_id TEXT NOT NULL,
      set_id TEXT NOT NULL,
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
    CREATE TABLE IF NOT EXISTS loyalty_transactions (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL REFERENCES users(email),
      booking_id TEXT REFERENCES bookings(id),
      coins INTEGER NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS deposit_credits (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL REFERENCES users(email),
      booking_id TEXT NOT NULL UNIQUE REFERENCES bookings(id),
      amount REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'available'
        CHECK (status IN ('available', 'applied')),
      created_at TEXT NOT NULL,
      applied_at TEXT,
      applied_booking_id TEXT REFERENCES bookings(id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS loyalty_one_service_reward_per_booking
      ON loyalty_transactions(booking_id) WHERE booking_id IS NOT NULL AND reason = 'Servicio completado';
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
      file_name TEXT NOT NULL,
      original_name TEXT NOT NULL,
      uploaded_by TEXT NOT NULL REFERENCES users(email),
      created_at TEXT NOT NULL
    );
  `);
  const bookingColumns = new Set(db.pragma('table_info(bookings)').map((column) => column.name));
  if (!bookingColumns.has('appointment_group_id')) db.exec('ALTER TABLE bookings ADD COLUMN appointment_group_id TEXT');
  if (!bookingColumns.has('visit_kind')) {
    db.exec(`ALTER TABLE bookings ADD COLUMN visit_kind TEXT NOT NULL DEFAULT 'service'
      CHECK (visit_kind IN ('service', 'allergy_test', 'allergy_service'))`);
  }
  const depositCreditColumns = new Set(db.pragma('table_info(deposit_credits)').map((column) => column.name));
  if (!depositCreditColumns.has('applied_booking_id')) {
    db.exec('ALTER TABLE deposit_credits ADD COLUMN applied_booking_id TEXT REFERENCES bookings(id)');
  }
  db.exec('CREATE INDEX IF NOT EXISTS bookings_group_id ON bookings(appointment_group_id)');
  return db;
}
