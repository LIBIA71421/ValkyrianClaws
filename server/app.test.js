import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from './app.js';
import { createDatabase } from './database.js';
import { InvalidFirebaseCredential } from '../shared/firebase-auth.js';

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

async function request(path, { method = 'GET', body, cookie, bearer } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
      ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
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
    assistantResponder: async (message) => `Respuesta sobre: ${message}`,
    firebaseProjectId: 'valkyrian-claws',
    firebaseIdentityVerifier: async (credential) => {
      if (credential === 'invalid') throw new InvalidFirebaseCredential('No se pudo verificar la cuenta de Google.');
      return {
        email: credential === 'admin-id-token' ? adminEmail : 'google-client@example.com',
        subject: credential,
      };
    },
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

  it('routes assistant questions through the configured responder', async () => {
    const response = await request('/api/assistant', {
      method: 'POST',
      body: { message: '¿Qué materiales se usan?' },
    });
    assert.equal(response.response.status, 200);
    assert.equal(response.body.answer, 'Respuesta sobre: ¿Qué materiales se usan?');
  });

  it('sends a one-time email code and creates a customer session', async () => {
    const { cookie, user } = await login('clienta@example.com');
    customerCookie = cookie;
    assert.match(cookie, /^vc_session=/);
    assert.deepEqual(user, { email: 'clienta@example.com', isAdmin: false });
    const session = await request('/api/auth/me', { cookie });
    assert.equal(session.body.user.email, 'clienta@example.com');
  });

  it('verifies Firebase identity server-side and authorizes bearer sessions', async () => {
    const signedIn = await request('/api/auth/firebase', {
      method: 'POST',
      body: { idToken: 'client-id-token' },
    });
    assert.equal(signedIn.response.status, 200);
    assert.deepEqual(signedIn.body.user, { email: 'google-client@example.com', isAdmin: false });
    assert.match(signedIn.body.token, /^[\w-]{40,}$/);
    const session = await request('/api/auth/me', { bearer: signedIn.body.token });
    assert.equal(session.response.status, 200);
    assert.equal(session.body.user.email, 'google-client@example.com');

    const admin = await request('/api/auth/firebase', {
      method: 'POST',
      body: { idToken: 'admin-id-token' },
    });
    assert.equal(admin.body.user.isAdmin, true);

    const invalid = await request('/api/auth/firebase', {
      method: 'POST',
      body: { idToken: 'invalid' },
    });
    assert.equal(invalid.response.status, 401);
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

    const confirmedForCancellation = await request(`/api/admin/bookings/${newBooking.body.booking.id}/status`, {
      method: 'PATCH',
      body: { status: 'confirmed' },
      cookie: admin.cookie,
    });
    assert.equal(confirmedForCancellation.response.status, 200);
    const cancelled = await request(`/api/admin/bookings/${newBooking.body.booking.id}/status`, {
      method: 'PATCH',
      body: { status: 'cancelled' },
      cookie: admin.cookie,
    });
    assert.equal(cancelled.response.status, 200);
    const refunded = await request('/api/loyalty/me', { cookie: customer.cookie });
    assert.equal(refunded.body.coins, 10);
    assert.equal(refunded.body.depositCreditBs, 30);
  });

  it('reserves consecutive weekdays for an allergy test and charges its fee once', async () => {
    const input = {
      date: '2030-05-20',
      serviceId: 'sculpted',
      setId: 'basic',
      address: 'Cercado, Cochabamba',
      serviceAreaConfirmed: true,
      isGiftReservation: false,
      allergyTest: true,
      useDepositCredit: true,
    };
    const excessiveRedemption = await request('/api/bookings', {
      method: 'POST',
      body: { ...input, coinsToRedeem: 71, useDepositCredit: false },
      cookie: customerCookie,
    });
    assert.equal(excessiveRedemption.response.status, 400);
    const created = await request('/api/bookings', { method: 'POST', body: input, cookie: customerCookie });
    assert.equal(created.response.status, 201);
    assert.equal(created.body.bookings.length, 2);
    assert.equal(created.body.bookings[0].date, '2030-05-20');
    assert.equal(created.body.bookings[0].price, 25);
    assert.equal(created.body.bookings[1].date, '2030-05-21');
    assert.equal(created.body.bookings[1].deposit, 0);
    assert.equal(created.body.allergyTestFee, 25);
    const creditAfterBooking = await request('/api/loyalty/me', { cookie: customerCookie });
    assert.equal(creditAfterBooking.body.depositCreditBs, 0);

    const overlap = await request('/api/bookings', {
      method: 'POST',
      body: { ...input, date: '2030-05-21', allergyTest: false },
      cookie: adminCookie,
    });
    assert.equal(overlap.response.status, 409);

    const friday = await request('/api/bookings', {
      method: 'POST',
      body: { ...input, date: '2030-05-24' },
      cookie: customerCookie,
    });
    assert.equal(friday.response.status, 400);

    const confirmedTest = await request(`/api/admin/bookings/${created.body.bookings[0].id}/status`, {
      method: 'PATCH',
      body: { status: 'confirmed' },
      cookie: adminCookie,
    });
    assert.equal(confirmedTest.response.status, 200);
    const completedTest = await request(`/api/admin/bookings/${created.body.bookings[0].id}/status`, {
      method: 'PATCH',
      body: { status: 'completed' },
      cookie: adminCookie,
    });
    assert.equal(completedTest.response.status, 200);
    const loyalty = await request('/api/loyalty/me', { cookie: customerCookie });
    assert.equal(loyalty.body.coins, 10);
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
