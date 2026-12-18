import { z } from 'zod';
import { assistantRules } from '../../shared/assistant-rules.js';
import { FirebaseProviderUnavailable, InvalidFirebaseCredential, verifyFirebaseIdentityToken } from '../../shared/firebase-auth.js';
import type { CloudflareEnv, D1PreparedStatement, PagesContext } from '../lib/types';

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const sets = new Map([
  ['basic', 100],
  ['standard', 150],
  ['premium', 200],
  ['intermediate', 250],
  ['exclusive', 300],
]);
const services = new Set(['sculpted', 'overlay']);
const giftAmounts = new Set([100, 200, 300]);
const allowedOrigins = new Set(['https://libia71421.github.io', 'http://localhost:5173']);
const emailSchema = z.string().email().max(254).transform((email) => email.trim().toLowerCase());
const bookingSchema = z.object({
  date: z.string().regex(datePattern),
  serviceId: z.string().refine((value) => services.has(value)),
  setId: z.string().refine((value) => sets.has(value)),
  address: z.string().trim().min(8).max(400),
  serviceAreaConfirmed: z.literal(true),
  coinsToRedeem: z.number().int().min(0).max(100000).default(0),
  isGiftReservation: z.boolean().default(false),
  allergyTest: z.boolean().default(false),
  useDepositCredit: z.boolean().default(false),
});

interface UserRow {
  id: string;
  email: string;
  role: 'admin' | 'customer';
  expires_at: number;
}

interface BookingRow {
  id: string;
  email: string;
  status: string;
  visit_kind: 'service' | 'allergy_test' | 'allergy_service';
  appointment_group_id: string | null;
  deposit: number;
}

interface LoyaltyRow {
  id: string;
  booking_id: string | null;
  coins: number;
  reason: string;
  created_at: string;
}

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

function json(data: unknown, status = 200, headers?: HeadersInit): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set('Content-Type', 'application/json; charset=utf-8');
  responseHeaders.set('Cache-Control', 'no-store');
  return new Response(JSON.stringify(data), { status, headers: responseHeaders });
}

function errorResponse(message: string, status: number): Response {
  return json({ error: message }, status);
}

async function requestJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, 'El formato de la solicitud no es válido.');
  }
}

function randomToken(size = 32): string {
  const bytes = crypto.getRandomValues(new Uint8Array(size));
  let binary = '';
  bytes.forEach((value) => { binary += String.fromCharCode(value); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function fromHex(value: string): Uint8Array {
  return new Uint8Array(value.match(/.{2}/g)?.map((byte) => Number.parseInt(byte, 16)) ?? []);
}

async function sha256(value: string): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))));
}

async function hashCode(code: string, salt: string): Promise<string> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
  const result = await crypto.subtle.deriveBits({
    name: 'PBKDF2',
    salt: new TextEncoder().encode(salt),
    iterations: 120000,
    hash: 'SHA-256',
  }, material, 256);
  return toHex(new Uint8Array(result));
}

function equalHash(left: string, right: string): boolean {
  const a = fromHex(left);
  const b = fromHex(right);
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a[index] ^ b[index];
  return difference === 0;
}

function cookieToken(request: Request): string | null {
  const cookie = request.headers.get('Cookie');
  const value = cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith('vc_session='));
  return value?.slice('vc_session='.length) || null;
}

function bearerToken(request: Request): string | null {
  return /^Bearer ([\w-]{1,200})$/i.exec(request.headers.get('Authorization') ?? '')?.[1] ?? null;
}

function cookieHeader(value: string, maxAge: number): string {
  return `vc_session=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

function todayInLaPaz(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/La_Paz',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function addDays(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function validDate(date: string): boolean {
  const value = new Date(`${date}T12:00:00Z`);
  return !Number.isNaN(value.getTime()) && value.toISOString().slice(0, 10) === date;
}

function quote(setId: string, isGiftReservation: boolean): number {
  const originalPrice = sets.get(setId);
  if (originalPrice === undefined) throw new HttpError(400, 'El set seleccionado no es válido.');
  const discount = isGiftReservation && ['intermediate', 'exclusive'].includes(setId)
    ? originalPrice * 0.15
    : 0;
  return originalPrice - discount;
}

async function signedReward(id: string, email: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}:${email}:10`)));
  return `VALKYRIAN-CLAWS|${id}|${email}|10|${toHex(signature)}`;
}

async function rateLimit(env: CloudflareEnv, request: Request, key: string, limit: number, windowMs: number): Promise<void> {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const now = Date.now();
  const windowStart = Math.floor(now / windowMs) * windowMs;
  const bucket = `${key}:${ip}`;
  await env.DB.prepare(`
    INSERT INTO rate_limits (key, window_start, count)
    VALUES (?, ?, 1)
    ON CONFLICT(key) DO UPDATE SET
      count = CASE WHEN rate_limits.window_start = excluded.window_start THEN rate_limits.count + 1 ELSE 1 END,
      window_start = excluded.window_start
  `).bind(bucket, windowStart).run();
  const current = await env.DB.prepare('SELECT count FROM rate_limits WHERE key = ?').bind(bucket).first<{ count: number }>();
  if ((current?.count ?? 0) > limit) throw new HttpError(429, 'Se alcanzó el límite de solicitudes. Inténtalo más tarde.');
}

async function requireUser(request: Request, env: CloudflareEnv, role?: 'admin'): Promise<UserRow> {
  const token = bearerToken(request) ?? cookieToken(request);
  if (!token || token.length > 200) throw new HttpError(401, 'Inicia sesión para continuar.');
  const tokenHash = await sha256(token);
  const user = await env.DB.prepare(`
    SELECT users.id, users.email, users.role, sessions.expires_at
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ?
  `).bind(tokenHash).first<UserRow>();
  if (!user || user.expires_at <= Date.now()) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    throw new HttpError(401, 'La sesión expiró. Inicia sesión nuevamente.');
  }
  if (role && user.role !== role) throw new HttpError(403, 'No tienes permiso para esta acción.');
  return user;
}

async function sendLoginCode(env: CloudflareEnv, email: string, code: string): Promise<void> {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    throw new HttpError(503, 'El inicio de sesión por correo aún no está configurado.');
  }
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [email],
      subject: 'Tu código de acceso a VALKYRIAN CLAWS',
      text: `Tu código de acceso es ${code}. Expira en 10 minutos. Si no solicitaste este código, puedes ignorar este mensaje.`,
    }),
  });
  if (!response.ok) throw new HttpError(502, 'No se pudo enviar el código. Inténtalo nuevamente más tarde.');
}

async function handleAuth(path: string[], request: Request, env: CloudflareEnv): Promise<Response | null> {
  const method = request.method;
  if (path[0] !== 'auth') return null;

  if (path[1] === 'firebase' && method === 'POST') {
    await rateLimit(env, request, 'firebase-auth', 10, 15 * 60 * 1000);
    if (!env.FIREBASE_PROJECT_ID) throw new HttpError(503, 'Firebase Authentication todavía no está configurado.');
    const body = await requestJson(request) as { idToken?: unknown };
    const parsed = z.string().min(1).max(16_384).safeParse(body.idToken);
    if (!parsed.success) throw new HttpError(400, 'No se recibió una credencial válida de Firebase.');
    let identity;
    try {
      identity = await verifyFirebaseIdentityToken(parsed.data, env.FIREBASE_PROJECT_ID);
    } catch (error) {
      if (error instanceof InvalidFirebaseCredential) throw new HttpError(401, error.message);
      if (error instanceof FirebaseProviderUnavailable) throw new HttpError(503, error.message);
      throw error;
    }
    const emailResult = emailSchema.safeParse(identity.email);
    if (!emailResult.success) throw new HttpError(401, 'La cuenta de Google no contiene un correo válido.');
    const email = emailResult.data;
    const role = email === (env.ADMIN_EMAIL ?? 'baka65311131@gmail.com').toLowerCase() ? 'admin' : 'customer';
    const now = new Date().toISOString();
    await env.DB.prepare(`
      INSERT INTO users (id, email, role, created_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(email) DO UPDATE SET role = excluded.role
    `).bind(crypto.randomUUID(), email, role, now).run();
    const user = await env.DB.prepare('SELECT id, email, role FROM users WHERE email = ?').bind(email)
      .first<{ id: string; email: string; role: string }>();
    if (!user) throw new HttpError(500, 'No se pudo crear la sesión.');
    const token = randomToken();
    await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
      .bind(await sha256(token), user.id, Date.now() + 30 * 24 * 60 * 60 * 1000).run();
    return json({ token, user: { email: user.email, isAdmin: user.role === 'admin' } });
  }

  if (path[1] === 'request-code' && method === 'POST') {
    await rateLimit(env, request, 'auth-request', 5, 15 * 60 * 1000);
    const parsed = emailSchema.safeParse((await requestJson(request) as { email?: unknown }).email);
    if (!parsed.success) throw new HttpError(400, 'Escribe un correo electrónico válido.');
    const email = parsed.data;
    const isLocalDevelopment = ['localhost', '127.0.0.1'].includes(new URL(request.url).hostname);
    const code = isLocalDevelopment && env.DEV_LOGIN_CODE
      ? env.DEV_LOGIN_CODE
      : String(crypto.getRandomValues(new Uint32Array(1))[0] % 900000 + 100000);
    if (isLocalDevelopment && env.DEV_LOGIN_CODE && !/^\d{6}$/.test(code)) {
      throw new HttpError(500, 'El código de desarrollo debe tener seis dígitos.');
    }
    const salt = randomToken(16);
    const codeHash = await hashCode(code, salt);
    const now = Date.now();
    await env.DB.prepare(`
      INSERT INTO email_codes (email, code_hash, expires_at, attempts, created_at)
      VALUES (?, ?, ?, 0, ?)
      ON CONFLICT(email) DO UPDATE SET
        code_hash = excluded.code_hash,
        expires_at = excluded.expires_at,
        attempts = 0,
        created_at = excluded.created_at
    `).bind(email, `${salt}:${codeHash}`, now + 10 * 60 * 1000, now).run();
    if (isLocalDevelopment) {
      return json({ message: 'Código de desarrollo preparado.', developmentCode: code });
    }
    await sendLoginCode(env, email, code);
    return json({ message: 'Si el correo es correcto, recibirás un código de acceso válido durante 10 minutos.' });
  }

  if (path[1] === 'verify-code' && method === 'POST') {
    await rateLimit(env, request, 'auth-verify', 10, 15 * 60 * 1000);
    const body = await requestJson(request) as { email?: unknown; code?: unknown };
    const emailResult = emailSchema.safeParse(body.email);
    const code = typeof body.code === 'string' ? body.code : '';
    if (!emailResult.success || !/^\d{6}$/.test(code)) throw new HttpError(400, 'Ingresa tu correo y el código de seis dígitos.');
    const email = emailResult.data;
    const challenge = await env.DB.prepare('SELECT * FROM email_codes WHERE email = ?').bind(email)
      .first<{ code_hash: string; expires_at: number; attempts: number }>();
    if (!challenge || challenge.expires_at <= Date.now() || challenge.attempts >= 5) {
      await env.DB.prepare('DELETE FROM email_codes WHERE email = ?').bind(email).run();
      throw new HttpError(400, 'El código expiró. Solicita uno nuevo.');
    }
    const [salt, expectedHash] = challenge.code_hash.split(':');
    const actualHash = await hashCode(code, salt);
    if (!equalHash(actualHash, expectedHash)) {
      await env.DB.prepare('UPDATE email_codes SET attempts = attempts + 1 WHERE email = ?').bind(email).run();
      throw new HttpError(400, 'Código incorrecto. Revisa el correo e intenta otra vez.');
    }
    const role = email === (env.ADMIN_EMAIL ?? 'baka65311131@gmail.com').toLowerCase() ? 'admin' : 'customer';
    const now = new Date().toISOString();
    const userId = crypto.randomUUID();
    await env.DB.prepare(`
      INSERT INTO users (id, email, role, created_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(email) DO UPDATE SET role = excluded.role
    `).bind(userId, email, role, now).run();
    const user = await env.DB.prepare('SELECT id, email, role FROM users WHERE email = ?').bind(email)
      .first<{ id: string; email: string; role: string }>();
    if (!user) throw new HttpError(500, 'No se pudo crear la sesión.');
    const token = randomToken();
    const tokenHash = await sha256(token);
    await env.DB.batch([
      env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
        .bind(tokenHash, user.id, Date.now() + 30 * 24 * 60 * 60 * 1000),
      env.DB.prepare('DELETE FROM email_codes WHERE email = ?').bind(email),
    ]);
    return json({ user: { email: user.email, isAdmin: user.role === 'admin' } }, 200, {
      'Set-Cookie': cookieHeader(token, 30 * 24 * 60 * 60),
    });
  }

  if (path[1] === 'me' && method === 'GET') {
    const user = await requireUser(request, env);
    return json({ user: { email: user.email, isAdmin: user.role === 'admin' } });
  }

  if (path[1] === 'logout' && method === 'POST') {
    const token = bearerToken(request) ?? cookieToken(request);
    if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
    return new Response(null, {
      status: 204,
      headers: { 'Set-Cookie': cookieHeader('', 0), 'Cache-Control': 'no-store' },
    });
  }

  return null;
}

async function handleBookings(path: string[], request: Request, env: CloudflareEnv): Promise<Response | null> {
  const method = request.method;
  if (path[0] !== 'bookings') return null;
  if (path[1] === 'availability' && method === 'GET') {
    const url = new URL(request.url);
    const start = url.searchParams.get('start');
    const from = start && datePattern.test(start) && validDate(start) ? start : todayInLaPaz();
    const dates = await env.DB.prepare('SELECT date FROM bookings WHERE status != ? AND date >= ? ORDER BY date')
      .bind('cancelled', from).all<{ date: string }>();
    return json({ bookedDates: dates.results.map(({ date }) => date), time: '07:00', weekdaysOnly: true, timeZone: 'America/La_Paz' });
  }
  if (path.length === 1 && method === 'POST') {
    const user = await requireUser(request, env);
    const parsed = bookingSchema.safeParse(await requestJson(request));
    if (!parsed.success) throw new HttpError(400, 'Revisa los datos de tu solicitud.');
    const booking = parsed.data;
    if (!validDate(booking.date) || booking.date <= todayInLaPaz()) throw new HttpError(400, 'Elige una fecha futura para solicitar el turno.');
    const weekday = new Date(`${booking.date}T12:00:00Z`).getUTCDay();
    if (weekday === 0 || weekday === 6) throw new HttpError(400, 'Las citas se atienden de lunes a viernes a las 7:00 a. m.');
    if (booking.allergyTest && weekday === 5) throw new HttpError(400, 'La prueba de sensibilidad debe comenzar de lunes a jueves para reservar el segundo día consecutivo.');
    const secondDate = booking.allergyTest ? addDays(booking.date, 1) : null;
    const servicePrice = quote(booking.setId, booking.isGiftReservation);
    const grossPrice = servicePrice + (booking.allergyTest ? 25 : 0);
    if (booking.coinsToRedeem > Math.floor(Math.max(0, servicePrice - (booking.useDepositCredit ? 0 : 30)))) {
      throw new HttpError(400, 'El canje supera el precio disponible para el servicio y su adelanto.');
    }
    const balance = await env.DB.prepare('SELECT COALESCE(SUM(coins), 0) AS balance FROM loyalty_transactions WHERE email = ?')
      .bind(user.email).first<{ balance: number }>();
    if ((balance?.balance ?? 0) < booking.coinsToRedeem) throw new HttpError(409, 'No tienes ValkyrianCoins suficientes para este canje.');
    const depositCredit = booking.useDepositCredit
      ? await env.DB.prepare(`
        SELECT id, amount FROM deposit_credits
        WHERE email = ? AND status = 'available' AND amount >= 30
        ORDER BY created_at LIMIT 1
      `).bind(user.email).first<{ id: string; amount: number }>()
      : null;
    if (booking.useDepositCredit && !depositCredit) {
      throw new HttpError(409, 'No tienes un crédito de reprogramación disponible para cubrir el adelanto.');
    }

    const groupId = booking.allergyTest ? crypto.randomUUID() : null;
    const serviceId = crypto.randomUUID();
    const testId = booking.allergyTest ? crypto.randomUUID() : serviceId;
    const createdAt = new Date().toISOString();
    const statements: D1PreparedStatement[] = [];
    if (booking.allergyTest) {
      statements.push(env.DB.prepare(`
        INSERT INTO bookings (
          id, date, email, service_id, set_id, address, is_gift_reservation,
          appointment_group_id, visit_kind, price, deposit, created_at
        )
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'allergy_test', 25, 0, ?
        WHERE COALESCE((SELECT SUM(coins) FROM loyalty_transactions WHERE email = ?), 0) >= ?
          AND (? = 0 OR EXISTS (
            SELECT 1 FROM deposit_credits WHERE id = ? AND status = 'available' AND amount >= 30
          ))
      `).bind(testId, booking.date, user.email, booking.serviceId, booking.setId, booking.address,
        Number(booking.isGiftReservation), groupId, createdAt, user.email, booking.coinsToRedeem,
        Number(booking.useDepositCredit), depositCredit?.id ?? ''));
    }
    const serviceInsertIndex = statements.length;
    statements.push(env.DB.prepare(`
      INSERT INTO bookings (
        id, date, email, service_id, set_id, address, is_gift_reservation,
        appointment_group_id, visit_kind, price, deposit, created_at
      )
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE COALESCE((SELECT SUM(coins) FROM loyalty_transactions WHERE email = ?), 0) >= ?
        AND (? = 0 OR EXISTS (
          SELECT 1 FROM deposit_credits WHERE id = ? AND status = 'available' AND amount >= 30
        ))
    `).bind(serviceId, secondDate ?? booking.date, user.email, booking.serviceId, booking.setId,
      booking.address, Number(booking.isGiftReservation), groupId,
      booking.allergyTest ? 'allergy_service' : 'service', quote(booking.setId, booking.isGiftReservation) - booking.coinsToRedeem,
      booking.useDepositCredit ? 0 : 30, createdAt, user.email, booking.coinsToRedeem,
      Number(booking.useDepositCredit), depositCredit?.id ?? ''));
    if (booking.coinsToRedeem > 0) {
      statements.push(env.DB.prepare(`
        INSERT INTO loyalty_transactions (id, email, booking_id, coins, reason, created_at)
        SELECT ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM bookings WHERE id = ?)
      `).bind(crypto.randomUUID(), user.email, serviceId, -booking.coinsToRedeem,
        'Canje de coins en solicitud de cita', createdAt, serviceId));
    }
    let creditUpdateIndex = -1;
    if (depositCredit) {
      creditUpdateIndex = statements.length;
      statements.push(env.DB.prepare(`
        UPDATE deposit_credits
        SET status = CASE WHEN status = 'available' AND amount >= 30
                            AND EXISTS (SELECT 1 FROM bookings WHERE id = ?)
                          THEN 'applied' ELSE 'invalid' END,
            applied_at = ?, applied_booking_id = ?
        WHERE id = ?
      `).bind(serviceId, createdAt, serviceId, depositCredit.id));
    }
    try {
      const results = await env.DB.batch(statements);
      if (results[serviceInsertIndex]?.meta.changes !== 1) {
        throw new HttpError(409, 'No tienes ValkyrianCoins suficientes para este canje.');
      }
      if (creditUpdateIndex >= 0 && results[creditUpdateIndex]?.meta.changes !== 1) {
        throw new HttpError(409, 'No se pudo aplicar el crédito de reprogramación.');
      }
    } catch (error) {
      if (error instanceof HttpError) throw error;
      if (booking.useDepositCredit && error instanceof Error && /check constraint failed.*status/i.test(error.message)) {
        throw new HttpError(409, 'El crédito de reprogramación ya no está disponible. Actualiza el saldo e inténtalo nuevamente.');
      }
      if (error instanceof Error && /unique|constraint/i.test(error.message)) {
        throw new HttpError(409, 'Una de las fechas seleccionadas ya tiene una solicitud. Elige otras fechas disponibles.');
      }
      throw error;
    }
    const serviceBooking = {
      id: serviceId,
      date: secondDate ?? booking.date,
      serviceId: booking.serviceId,
      setId: booking.setId,
      address: booking.address,
      price: quote(booking.setId, booking.isGiftReservation) - booking.coinsToRedeem,
      deposit: booking.useDepositCredit ? 0 : 30,
      status: 'requested',
      visitKind: booking.allergyTest ? 'allergy_service' : 'service',
    };
    return json({
      booking: serviceBooking,
      ...(booking.allergyTest ? {
        bookings: [
          { id: testId, date: booking.date, visitKind: 'allergy_test', price: 25, deposit: 0, status: 'requested' },
          serviceBooking,
        ],
        allergyTestFee: 25,
        totalPrice: grossPrice - booking.coinsToRedeem,
      } : {}),
    }, 201);
  }
  if (path[1] === 'mine' && method === 'GET') {
    const user = await requireUser(request, env);
    const bookings = await env.DB.prepare(`
      SELECT id, date, service_id AS serviceId, set_id AS setId, price, deposit,
        status, visit_kind AS visitKind, appointment_group_id AS appointmentGroupId,
        created_at AS createdAt
      FROM bookings WHERE email = ? ORDER BY date DESC
    `).bind(user.email).all();
    return json({ bookings: bookings.results });
  }
  return null;
}

async function handleLoyalty(path: string[], request: Request, env: CloudflareEnv): Promise<Response | null> {
  if (path[0] !== 'loyalty') return null;
  const user = await requireUser(request, env);
  if (path[1] === 'me' && request.method === 'GET') {
    const [transactions, credits] = await Promise.all([
      env.DB.prepare(`
        SELECT id, booking_id AS bookingId, coins, reason, created_at AS createdAt
        FROM loyalty_transactions WHERE email = ? ORDER BY created_at DESC
      `).bind(user.email).all<LoyaltyRow>(),
      env.DB.prepare(`
        SELECT COALESCE(SUM(amount), 0) AS balance FROM deposit_credits
        WHERE email = ? AND status = 'available'
      `).bind(user.email).first<{ balance: number }>(),
    ]);
    const coins = transactions.results.reduce((total, transaction) => total + transaction.coins, 0);
    return json({ email: user.email, coins, redeemableBs: coins, depositCreditBs: credits?.balance ?? 0, transactions: transactions.results });
  }
  if (path[1] === 'redeem' && request.method === 'POST') {
    const parsed = z.number().int().min(1).max(100000).safeParse((await requestJson(request) as { amount?: unknown }).amount);
    if (!parsed.success) throw new HttpError(400, 'Ingresa un monto válido en bolivianos.');
    const id = crypto.randomUUID();
    const result = await env.DB.prepare(`
      INSERT INTO loyalty_transactions (id, email, coins, reason, created_at)
      SELECT ?, ?, ?, ?, ?
      WHERE COALESCE((SELECT SUM(coins) FROM loyalty_transactions WHERE email = ?), 0) >= ?
    `).bind(id, user.email, -parsed.data, 'Canje de ValkyrianCoins en servicio', new Date().toISOString(), user.email, parsed.data).run();
    if (result.meta.changes === 0) throw new HttpError(409, 'No tienes ValkyrianCoins suficientes para ese canje.');
    return json({ ok: true, redeemedBs: parsed.data });
  }
  return null;
}

async function handleAdmin(path: string[], request: Request, env: CloudflareEnv): Promise<Response | null> {
  if (path[0] !== 'admin') return null;
  await requireUser(request, env, 'admin');
  if (path[1] === 'bookings' && path.length === 2 && request.method === 'GET') {
    const bookings = await env.DB.prepare(`
      SELECT id, date, email, service_id AS serviceId, set_id AS setId, address, price,
        deposit, status, visit_kind AS visitKind, appointment_group_id AS appointmentGroupId,
        EXISTS (SELECT 1 FROM deposit_credits WHERE applied_booking_id = bookings.id) AS depositCoveredByCredit,
        created_at AS createdAt
      FROM bookings ORDER BY date
    `).all();
    return json({ bookings: bookings.results });
  }
  if (path[1] === 'bookings' && path.length === 4 && path[3] === 'status' && request.method === 'PATCH') {
    const status = z.enum(['confirmed', 'completed', 'cancelled']).safeParse((await requestJson(request) as { status?: unknown }).status);
    if (!status.success) throw new HttpError(400, 'Estado de solicitud inválido.');
    const id = path[2];
    const booking = await env.DB.prepare('SELECT id, email, status, visit_kind, appointment_group_id, deposit FROM bookings WHERE id = ?')
      .bind(id).first<BookingRow>();
    if (!booking) throw new HttpError(404, 'No se encontró la solicitud.');
    if (booking.status === status.data && status.data === 'completed') {
      const reward = await env.DB.prepare('SELECT id FROM loyalty_transactions WHERE booking_id = ? AND reason = ?')
        .bind(id, 'Servicio completado').first<{ id: string }>();
      return json({
        ok: true,
        status: booking.status,
        ...(reward && env.SESSION_SECRET ? { qrValue: await signedReward(reward.id, booking.email, env.SESSION_SECRET) } : {}),
      });
    }
    const allowed: Record<string, string[]> = {
      requested: ['confirmed', 'cancelled'],
      confirmed: ['completed', 'cancelled'],
      completed: [],
      cancelled: [],
    };
    if (!allowed[booking.status]?.includes(status.data)) throw new HttpError(409, 'Esta solicitud ya no puede cambiar a ese estado.');
    const now = new Date().toISOString();
    const updates: D1PreparedStatement[] = [
      env.DB.prepare('UPDATE bookings SET status = ? WHERE id = ? AND status = ?').bind(status.data, id, booking.status),
    ];
    let rewardId: string | null = null;
    if (status.data === 'completed' && booking.visit_kind !== 'allergy_test') {
      rewardId = crypto.randomUUID();
      updates.push(env.DB.prepare(`
        INSERT INTO loyalty_transactions (id, email, booking_id, coins, reason, created_at)
        VALUES (?, ?, ?, 10, ?, ?)
      `).bind(rewardId, booking.email, id, 'Servicio completado', now));
    }
    if (status.data === 'cancelled') {
      const toCancel = [booking];
      if (booking.visit_kind === 'allergy_test' && booking.status !== 'completed' && booking.appointment_group_id) {
        const sibling = await env.DB.prepare(`
          SELECT id, email, status, visit_kind, appointment_group_id, deposit
          FROM bookings WHERE appointment_group_id = ? AND id != ? AND status IN ('requested', 'confirmed')
        `).bind(booking.appointment_group_id, id).first<BookingRow>();
        if (sibling) toCancel.push(sibling);
      }
      for (const item of toCancel) {
        if (item.id !== id) updates.push(env.DB.prepare('UPDATE bookings SET status = ? WHERE id = ?').bind('cancelled', item.id));
        if (item.deposit > 0 && item.status === 'confirmed') {
          updates.push(env.DB.prepare(`
            INSERT OR IGNORE INTO deposit_credits (id, email, booking_id, amount, created_at)
            VALUES (?, ?, ?, ?, ?)
          `).bind(crypto.randomUUID(), item.email, item.id, item.deposit, now));
        }
        const redeemed = await env.DB.prepare(`
          SELECT COALESCE(SUM(coins), 0) AS coins FROM loyalty_transactions
          WHERE booking_id = ? AND reason = 'Canje de coins en solicitud de cita'
        `).bind(item.id).first<{ coins: number }>();
        if ((redeemed?.coins ?? 0) < 0) {
          updates.push(env.DB.prepare(`
            INSERT INTO loyalty_transactions (id, email, booking_id, coins, reason, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
          `).bind(crypto.randomUUID(), item.email, item.id, -(redeemed?.coins ?? 0),
            'Reembolso de ValkyrianCoins por cancelación', now));
        }
      }
    }
    await env.DB.batch(updates);
    return json({
      ok: true,
      status: status.data,
      ...(rewardId && env.SESSION_SECRET ? { qrValue: await signedReward(rewardId, booking.email, env.SESSION_SECRET) } : {}),
    });
  }
  if (path[1] === 'gift-cards' && path.length === 2 && request.method === 'GET') {
    const cards = await env.DB.prepare(`
      SELECT id, code, purchaser_email AS purchaserEmail, amount, status,
        expires_at AS expiresAt, created_at AS createdAt
      FROM gift_cards ORDER BY created_at DESC
    `).all();
    return json({ giftCards: cards.results });
  }
  if (path[1] === 'gift-cards' && path.length === 4 && path[3] === 'activate' && request.method === 'PATCH') {
    const result = await env.DB.prepare(`
      UPDATE gift_cards SET status = 'active'
      WHERE id = ? AND status = 'pending_payment' AND expires_at > ?
    `).bind(path[2], new Date().toISOString()).run();
    if (result.meta.changes === 0) throw new HttpError(404, 'No se encontró una gift card pendiente y vigente.');
    return json({ ok: true, status: 'active' });
  }
  if (path[1] === 'media' && request.method === 'POST') {
    const user = await requireUser(request, env, 'admin');
    const form = await request.formData();
    const files = form.getAll('images').filter((value): value is File => value instanceof File);
    const maxBytes = 1_500_000;
    if (files.length === 0 || files.length > 8) throw new HttpError(400, 'Selecciona de una a ocho imágenes.');
    if (files.some((file) => file.size === 0)) throw new HttpError(400, 'Una de las imágenes está vacía.');
    if (files.some((file) => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type))) {
      throw new HttpError(400, 'Solo se aceptan imágenes JPG, PNG o WebP.');
    }
    if (files.some((file) => file.size > maxBytes)) throw new HttpError(400, 'Una imagen supera el tamaño máximo permitido.');
    const now = new Date().toISOString();
    const images = await Promise.all(files.map(async (file) => {
      const extension = file.type === 'image/png' ? '.png' : file.type === 'image/webp' ? '.webp' : '.jpg';
      const id = crypto.randomUUID();
      return {
        id,
        fileName: `${id}${extension}`,
        originalName: file.name.slice(0, 255),
        contentType: file.type,
        data: await file.arrayBuffer(),
        createdAt: now,
      };
    }));
    await env.DB.batch(images.map((image) => env.DB.prepare(`
      INSERT INTO media (id, file_name, original_name, uploaded_by, created_at, content_type, image_data)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).bind(image.id, image.fileName, image.originalName, user.email, image.createdAt, image.contentType, image.data)));
    return json({ images: images.map(({ id, fileName, originalName, createdAt }) => ({
      id, fileName, originalName, url: `/api/media/${fileName}`, createdAt,
    })) }, 201);
  }
  return null;
}

async function handleGifts(path: string[], request: Request, env: CloudflareEnv): Promise<Response | null> {
  if (path[0] !== 'gift-cards') return null;
  const user = await requireUser(request, env);
  if (path.length === 1 && request.method === 'POST') {
    const amount = z.number().int().safeParse((await requestJson(request) as { amount?: unknown }).amount);
    if (!amount.success || !giftAmounts.has(amount.data)) throw new HttpError(400, 'Selecciona una gift card de Bs 100, Bs 200 o Bs 300.');
    const id = crypto.randomUUID();
    const code = `VC-${randomToken(5).toUpperCase()}`;
    const createdAt = new Date();
    const expiresAt = new Date(createdAt);
    expiresAt.setMonth(expiresAt.getMonth() + 3);
    await env.DB.prepare(`
      INSERT INTO gift_cards (id, code, purchaser_email, amount, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).bind(id, code, user.email, amount.data, expiresAt.toISOString(), createdAt.toISOString()).run();
    return json({
      giftCard: { id, code, amount: amount.data, status: 'pending_payment', expiresAt: expiresAt.toISOString() },
      message: 'Tarjeta solicitada. Coordina el pago para activarla.',
    }, 201);
  }
  if (path[1] === 'mine' && request.method === 'GET') {
    const cards = await env.DB.prepare(`
      SELECT id, code, amount, status, expires_at AS expiresAt, created_at AS createdAt
      FROM gift_cards WHERE purchaser_email = ? ORDER BY created_at DESC
    `).bind(user.email).all();
    return json({ giftCards: cards.results });
  }
  return null;
}

async function handleMedia(path: string[], request: Request, env: CloudflareEnv): Promise<Response | null> {
  if (path[0] === 'media' && path.length === 2 && request.method === 'GET') {
    const fileName = path[1];
    if (!/^[\da-f-]+\.(?:jpg|png|webp)$/.test(fileName)) throw new HttpError(404, 'No se encontró la imagen.');
    const image = await env.DB.prepare('SELECT content_type AS contentType, image_data AS imageData FROM media WHERE file_name = ?')
      .bind(fileName).first<{ contentType: string; imageData: ArrayBuffer | null }>();
    if (!image?.imageData) throw new HttpError(404, 'No se encontró la imagen.');
    return new Response(image.imageData, {
      headers: {
        'Content-Type': image.contentType ?? 'application/octet-stream',
        'Cache-Control': 'public, max-age=86400, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }
  if (path[0] === 'media' && path.length === 1 && request.method === 'GET') {
    const images = await env.DB.prepare(`
      SELECT id, file_name AS fileName, original_name AS originalName, created_at AS createdAt
      FROM media ORDER BY created_at DESC
    `).all<{ id: string; fileName: string; originalName: string; createdAt: string }>();
    return json({ images: images.results.map((image) => ({ ...image, url: `/api/media/${image.fileName}` })) });
  }
  return null;
}

async function handleAssistant(request: Request, env: CloudflareEnv): Promise<Response | null> {
  if (new URL(request.url).pathname !== '/api/assistant' || request.method !== 'POST') return null;
  await rateLimit(env, request, 'assistant', 12, 15 * 60 * 1000);
  const message = z.string().trim().min(1).max(1200)
    .safeParse((await requestJson(request) as { message?: unknown }).message);
  if (!message.success) throw new HttpError(400, 'Escribe una pregunta de hasta 1200 caracteres.');
  const ai = env.AI;
  if (!ai) throw new HttpError(503, 'El asistente de IA todavía no está conectado.');
  const result = await ai.run(env.AI_MODEL ?? '@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
    messages: [
      { role: 'system', content: assistantRules },
      { role: 'user', content: message.data },
    ],
    max_tokens: 320,
    temperature: 0.25,
  });
  const answer = result.response?.trim();
  if (!answer) throw new HttpError(502, 'El asistente no pudo generar una respuesta. Inténtalo nuevamente.');
  return json({ answer });
}

async function handleAdminReward(path: string[], request: Request, env: CloudflareEnv): Promise<Response | null> {
  if (path[0] !== 'admin' || path[1] !== 'loyalty' || path[2] !== 'reward' || request.method !== 'POST') return null;
  await requireUser(request, env, 'admin');
  const body = await requestJson(request) as { email?: unknown; bookingId?: unknown };
  const emailResult = emailSchema.safeParse(body.email);
  if (!emailResult.success || typeof body.bookingId !== 'string') throw new HttpError(400, 'Ingresa un correo y selecciona la cita realizada.');
  const email = emailResult.data;
  const booking = await env.DB.prepare(`
    SELECT id FROM bookings
    WHERE id = ? AND email = ? AND status = 'completed' AND visit_kind != 'allergy_test'
  `).bind(body.bookingId, email).first<{ id: string }>();
  if (!booking) throw new HttpError(400, 'Marca primero como realizada una cita de esta clienta.');
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  try {
    await env.DB.prepare(`
      INSERT INTO loyalty_transactions (id, email, booking_id, coins, reason, created_at)
      VALUES (?, ?, ?, 10, ?, ?)
    `).bind(id, email, body.bookingId, 'Servicio completado', createdAt).run();
  } catch (error) {
    if (error instanceof Error && /unique|constraint/i.test(error.message)) throw new HttpError(409, 'Ya se acreditaron coins por esa cita.');
    throw error;
  }
  const qrValue = env.SESSION_SECRET ? await signedReward(id, email, env.SESSION_SECRET) : undefined;
  return json({ reward: { id, email, coins: 10, createdAt }, ...(qrValue ? { qrValue } : {}) }, 201);
}

async function route(request: Request, env: CloudflareEnv): Promise<Response> {
  if (!env.DB) return errorResponse('Falta el binding de D1 en Cloudflare.', 503);
  const path = new URL(request.url).pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  try {
    if (path.length === 1 && path[0] === 'health' && request.method === 'GET') return json({ status: 'ok' });
    const assistant = await handleAssistant(request, env);
    if (assistant) return assistant;
    const auth = await handleAuth(path, request, env);
    if (auth) return auth;
    const bookings = await handleBookings(path, request, env);
    if (bookings) return bookings;
    const loyalty = await handleLoyalty(path, request, env);
    if (loyalty) return loyalty;
    const reward = await handleAdminReward(path, request, env);
    if (reward) return reward;
    const admin = await handleAdmin(path, request, env);
    if (admin) return admin;
    const gifts = await handleGifts(path, request, env);
    if (gifts) return gifts;
    const media = await handleMedia(path, request, env);
    if (media) return media;
    return errorResponse('No se encontró la ruta solicitada.', 404);
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error.message, error.status);
    console.error('Cloudflare API request failed', error);
    return errorResponse('Ocurrió un error interno. Inténtalo nuevamente.', 500);
  }
}

function withCors(response: Response, origin: string): Response {
  const headers = new Headers(response.headers);
  headers.set('Access-Control-Allow-Origin', origin);
  headers.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  headers.set('Access-Control-Max-Age', '86400');
  headers.append('Vary', 'Origin');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export async function onRequest(context: PagesContext): Promise<Response> {
  const origin = context.request.headers.get('Origin');
  if (origin && !allowedOrigins.has(origin)) return errorResponse('Origen no autorizado.', 403);
  if (context.request.method === 'OPTIONS') {
    if (!origin) return errorResponse('Origen no autorizado.', 403);
    return withCors(new Response(null, { status: 204 }), origin);
  }
  const response = await route(context.request, context.env);
  return origin ? withCors(response, origin) : response;
}
