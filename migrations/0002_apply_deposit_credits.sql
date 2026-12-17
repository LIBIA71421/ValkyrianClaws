ALTER TABLE deposit_credits
  ADD COLUMN applied_booking_id TEXT REFERENCES bookings(id);
