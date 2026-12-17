import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from './app.js';
import { createDatabase } from './database.js';

const sessionSecret = 'test-secret-with-more-than-thirty-two-characters';
const adminEmail = 'admin@example.com';
const uploadsDirectory = mkdtempSync(join(tmpdir(), 'valkyrian-uploads-'));
let app;
let db;
let server;
let baseUrl;
let completedBookingId;
let customerCookie;
let adminCookie;

async function request(path, { method = 'GET', body, cookie } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return {
    response,
    body: response.status === 204 ? null : await response.json(),
    cookie: response.headers.get('set-cookie')?.split(';')[0],
  };
}

async function login(email) {
  const challenge = await request('/api/auth/request-code', { method: 'POST', body: { email } });
  assert.equal(challenge.response.status, 200);
  const result = await request('/api/auth/verify-code', {
    method: 'POST',
    body: { email, code: challenge.body.developmentCode },
  });
  assert.equal(result.response.status, 200);
  return { cookie: result.cookie, user: result.body.user };
}

async function uploadImage(cookie) {
  const form = new FormData();
  form.append('images', new Blob([Uint8Array.from([137, 80, 78, 71])], { type: 'image/png' }), 'nail-design.png');
  const response = await fetch(`${baseUrl}/api/admin/media`, {
    method: 'POST',
    headers: { cookie },
    body: form,
  });
  return { response, body: await response.json() };
}

before(async () => {
  db = createDatabase(':memory:');
  app = createApp({
    db,
    adminEmail,
    sessionSecret,
    mailer: null,
    development: true,
    uploadsDirectory,
  });
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  db.close();
  rmSync(uploadsDirectory, { recursive: true, force: true });
});

describe('backend API', () => {
  it('requires an authenticated account before creating a booking', async () => {
    const result = await request('/api/bookings', {
      method: 'POST',
      body: {
        date: '2030-05-13',
        serviceId: 'sculpted',
        setId: 'basic',
        address: 'Cercado, Cochabamba',
        serviceAreaConfirmed: true,
        isGiftReservation: false,
      },
    });
    assert.equal(result.response.status, 401);
  });

  it('sends a one-time email code and creates a customer session', async () => {
    const { cookie, user } = await login('clienta@example.com');
    customerCookie = cookie;
    assert.match(cookie, /^vc_session=/);
    assert.deepEqual(user, { email: 'clienta@example.com', isAdmin: false });
    const session = await request('/api/auth/me', { cookie });
    assert.equal(session.body.user.email, 'clienta@example.com');
  });

  it('enforces one shared weekday turn and calculates the gift discount on the server', async () => {
    const customer = await login('clienta@example.com');
    const input = {
      date: '2030-05-13',
      serviceId: 'sculpted',
      setId: 'intermediate',
      address: 'Cercado, Cochabamba',
      serviceAreaConfirmed: true,
      isGiftReservation: true,
      price: 1,
    };
    const created = await request('/api/bookings', { method: 'POST', body: input, cookie: customer.cookie });
    assert.equal(created.response.status, 201);
    assert.equal(created.body.booking.price, 212.5);
    assert.equal(created.body.booking.deposit, 30);
    completedBookingId = created.body.booking.id;

    const secondCustomer = await login('second@example.com');
    const duplicate = await request('/api/bookings', {
      method: 'POST',
      body: { ...input, email: 'second@example.com' },
      cookie: secondCustomer.cookie,
    });
    assert.equal(duplicate.response.status, 409);

    const weekend = await request('/api/bookings', {
      method: 'POST',
      body: { ...input, date: '2030-05-18' },
      cookie: secondCustomer.cookie,
    });
    assert.equal(weekend.response.status, 400);
  });

  it('awards coins and returns a signed QR only after an admin completes the service', async () => {
    const customer = await login('clienta@example.com');
    const forbidden = await request('/api/admin/loyalty/reward', {
      method: 'POST',
      body: { email: 'clienta@example.com', bookingId: completedBookingId },
      cookie: customer.cookie,
    });
    assert.equal(forbidden.response.status, 403);

    const admin = await login(adminEmail);
    adminCookie = admin.cookie;
    assert.equal(admin.user.isAdmin, true);
    const confirmed = await request(`/api/admin/bookings/${completedBookingId}/status`, {
      method: 'PATCH',
      body: { status: 'confirmed' },
      cookie: admin.cookie,
    });
    assert.equal(confirmed.response.status, 200);
    const completed = await request(`/api/admin/bookings/${completedBookingId}/status`, {
      method: 'PATCH',
      body: { status: 'completed' },
      cookie: admin.cookie,
    });
    assert.equal(completed.response.status, 200);
    assert.match(completed.body.qrValue, /^VALKYRIAN-CLAWS\|/);
    const balance = await request('/api/loyalty/me', { cookie: customer.cookie });
    assert.equal(balance.body.coins, 10);

    const newBooking = await request('/api/bookings', {
      method: 'POST',
      body: {
        date: '2030-05-14',
        serviceId: 'sculpted',
        setId: 'basic',
        address: 'Cercado, Cochabamba',
        serviceAreaConfirmed: true,
        coinsToRedeem: 10,
        isGiftReservation: false,
      },
      cookie: customer.cookie,
    });
    assert.equal(newBooking.body.booking.price, 90);
    const afterRedeem = await request('/api/loyalty/me', { cookie: customer.cookie });
    assert.equal(afterRedeem.body.coins, 0);

    const cancelled = await request(`/api/admin/bookings/${newBooking.body.booking.id}/status`, {
      method: 'PATCH',
      body: { status: 'cancelled' },
      cookie: admin.cookie,
    });
    assert.equal(cancelled.response.status, 200);
    const refunded = await request('/api/loyalty/me', { cookie: customer.cookie });
    assert.equal(refunded.body.coins, 10);
  });

  it('keeps gift cards pending until an administrator confirms payment', async () => {
    const requested = await request('/api/gift-cards', {
      method: 'POST',
      body: { amount: 200 },
      cookie: customerCookie,
    });
    assert.equal(requested.response.status, 201);
    assert.equal(requested.body.giftCard.status, 'pending_payment');

    const forbidden = await request(`/api/admin/gift-cards/${requested.body.giftCard.id}/activate`, {
      method: 'PATCH',
      body: {},
      cookie: customerCookie,
    });
    assert.equal(forbidden.response.status, 403);

    const activated = await request(`/api/admin/gift-cards/${requested.body.giftCard.id}/activate`, {
      method: 'PATCH',
      body: {},
      cookie: adminCookie,
    });
    assert.equal(activated.response.status, 200);
    const cards = await request('/api/gift-cards/mine', { cookie: customerCookie });
    assert.equal(cards.body.giftCards[0].status, 'active');
  });

  it('restricts persistent gallery uploads to the administrator', async () => {
    const forbidden = await uploadImage(customerCookie);
    assert.equal(forbidden.response.status, 403);

    const uploaded = await uploadImage(adminCookie);
    assert.equal(uploaded.response.status, 201);
    assert.equal(uploaded.body.images.length, 1);
    const gallery = await request('/api/media');
    assert.equal(gallery.body.images[0].url, uploaded.body.images[0].url);
    const imageResponse = await fetch(`${baseUrl}${uploaded.body.images[0].url}`);
    assert.equal(imageResponse.status, 200);
  });
});
