import { createHash, createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual, randomUUID } from 'node:crypto';
import { mkdirSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import { assistantRules } from '../shared/assistant-rules.js';
import { FirebaseProviderUnavailable, InvalidFirebaseCredential, verifyFirebaseIdentityToken } from '../shared/firebase-auth.js';

const root = fileURLToPath(new URL('../', import.meta.url));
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

function hash(value) {
  return createHash('sha256').update(value).digest('hex');
}

function sameHash(a, b) {
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  return left.length === right.length && timingSafeEqual(left, right);
}

function todayInLaPaz(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/La_Paz',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const value = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${value.year}-${value.month}-${value.day}`;
}

function quote(setId, isGiftReservation) {
  const originalPrice = sets.get(setId);
  const discount = isGiftReservation && ['intermediate', 'exclusive'].includes(setId)
    ? originalPrice * 0.15
    : 0;
  return originalPrice - discount;
}

function addCalendarMonths(date, amount) {
  const result = new Date(date);
  const day = result.getDate();
  result.setDate(1);
  result.setMonth(result.getMonth() + amount);
  const lastDay = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
  result.setDate(Math.min(day, lastDay));
  return result;
}

function rewardQr(id, email, sessionSecret) {
  const signature = createHmac('sha256', sessionSecret).update(`${id}:${email}:10`).digest('hex');
  return `VALKYRIAN-CLAWS|${id}|${email}|10|${signature}`;
}

function parseUploadLimit() {
  const value = Number(process.env.MAX_UPLOAD_BYTES ?? 5 * 1024 * 1024);
  return Number.isSafeInteger(value) && value > 0 ? value : 5 * 1024 * 1024;
}

function createMailer() {
  if (!process.env.SMTP_HOST || !process.env.SMTP_FROM) return null;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER ? {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASSWORD,
    } : undefined,
  });
}

export function createApp({
  db,
  adminEmail = process.env.ADMIN_EMAIL ?? 'baka65311131@gmail.com',
  development = process.env.NODE_ENV !== 'production',
  sessionSecret = process.env.SESSION_SECRET ?? (development ? 'valkyrian-local-development-session-secret-change-before-deploy' : undefined),
  mailer = createMailer(),
  assistantResponder,
  firebaseProjectId = process.env.FIREBASE_PROJECT_ID ?? 'valkyrian-claws',
  firebaseIdentityVerifier = verifyFirebaseIdentityToken,
  uploadsDirectory = resolve(root, 'data/uploads'),
}) {
  if (!db) throw new Error('Database connection required.');
  if (!sessionSecret || sessionSecret.length < 32) throw new Error('SESSION_SECRET must contain at least 32 characters.');
  if (!mailer && !development) throw new Error('SMTP_HOST and SMTP_FROM must be configured outside development.');

  mkdirSync(uploadsDirectory, { recursive: true });
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    next();
  });
  app.use(express.json({ limit: '32kb' }));
  app.use(cookieParser());
  app.use('/uploads', express.static(uploadsDirectory, { fallthrough: false, immutable: true, maxAge: '1d' }));

  const tokenCookie = {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  };
  const requestCodeLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
  });
  const verifyCodeLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
  });
  const assistantLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 12,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
  });

  function auth(requiredRole) {
    return (req, res, next) => {
      const bearerToken = /^Bearer ([\w-]{1,200})$/i.exec(req.get('authorization') ?? '')?.[1];
      const token = bearerToken ?? req.cookies.vc_session;
      if (!token || token.length > 200) return res.status(401).json({ error: 'Inicia sesión para continuar.' });
      const session = db.prepare(`
        SELECT users.id, users.email, users.role, sessions.expires_at
        FROM sessions JOIN users ON users.id = sessions.user_id
        WHERE sessions.token_hash = ?
      `).get(hash(token));
      if (!session || session.expires_at <= Date.now()) {
        db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash(token));
        res.clearCookie('vc_session', tokenCookie);
        return res.status(401).json({ error: 'La sesión expiró. Inicia sesión nuevamente.' });
      }
      if (requiredRole && session.role !== requiredRole) return res.status(403).json({ error: 'No tienes permiso para esta acción.' });
      req.user = { id: session.id, email: session.email, role: session.role };
      next();
    };
  }

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));

  app.post('/api/assistant', assistantLimit, async (req, res, next) => {
    const parsed = z.string().trim().min(1).max(1200).safeParse(req.body?.message);
    if (!parsed.success) return res.status(400).json({ error: 'Escribe una pregunta de hasta 1200 caracteres.' });
    if (!assistantResponder && (!process.env.CLOUDFLARE_ACCOUNT_ID || !process.env.CLOUDFLARE_API_TOKEN)) {
      return res.status(503).json({ error: 'El asistente de IA todavía no está conectado.' });
    }
    try {
      const answer = assistantResponder
        ? await assistantResponder(parsed.data)
        : await requestCloudflareAI(parsed.data);
      if (!answer?.trim()) return res.status(502).json({ error: 'El asistente no pudo generar una respuesta. Inténtalo nuevamente.' });
      res.json({ answer: answer.trim() });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/request-code', requestCodeLimit, async (req, res, next) => {
    const parsed = emailSchema.safeParse(req.body?.email);
    if (!parsed.success) return res.status(400).json({ error: 'Escribe un correo electrónico válido.' });
    const email = parsed.data;
    const code = String(randomInt(100000, 1000000));
    const codeSalt = randomBytes(16).toString('hex');
    const codeHash = `${codeSalt}:${scryptSync(code, codeSalt, 32).toString('hex')}`;
    const now = Date.now();
    db.prepare(`
      INSERT INTO email_codes (email, code_hash, expires_at, attempts, created_at)
      VALUES (?, ?, ?, 0, ?)
      ON CONFLICT(email) DO UPDATE SET
        code_hash = excluded.code_hash,
        expires_at = excluded.expires_at,
        attempts = 0,
        created_at = excluded.created_at
    `).run(email, codeHash, now + 10 * 60 * 1000, now);

    try {
      if (mailer) {
        await mailer.sendMail({
          from: process.env.SMTP_FROM,
          to: email,
          subject: 'Tu código de acceso a VALKYRIAN CLAWS',
          text: `Tu código de acceso es ${code}. Expira en 10 minutos. Si no solicitaste este código, puedes ignorar este mensaje.`,
        });
      }
      res.json({
        message: 'Si el correo es correcto, recibirás un código de acceso válido durante 10 minutos.',
        ...(development && !mailer ? { developmentCode: code } : {}),
      });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/verify-code', verifyCodeLimit, (req, res) => {
    const emailResult = emailSchema.safeParse(req.body?.email);
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    if (!emailResult.success || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'Ingresa tu correo y el código de seis dígitos.' });
    }
    const email = emailResult.data;
    const challenge = db.prepare('SELECT * FROM email_codes WHERE email = ?').get(email);
    if (!challenge || challenge.expires_at <= Date.now() || challenge.attempts >= 5) {
      db.prepare('DELETE FROM email_codes WHERE email = ?').run(email);
      return res.status(400).json({ error: 'El código expiró. Solicita uno nuevo.' });
    }
    const [salt, expectedHash] = challenge.code_hash.split(':');
    const actualHash = scryptSync(code, salt, 32).toString('hex');
    if (!sameHash(actualHash, expectedHash)) {
      db.prepare('UPDATE email_codes SET attempts = attempts + 1 WHERE email = ?').run(email);
      return res.status(400).json({ error: 'Código incorrecto. Revisa el correo e intenta otra vez.' });
    }

    const role = email === adminEmail.toLowerCase() ? 'admin' : 'customer';
    const userId = randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO users (id, email, role, created_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(email) DO UPDATE SET role = excluded.role
    `).run(userId, email, role, now);
    const user = db.prepare('SELECT id, email, role FROM users WHERE email = ?').get(email);
    const token = randomBytes(32).toString('base64url');
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(hash(token), user.id, Date.now() + 30 * 24 * 60 * 60 * 1000);
    db.prepare('DELETE FROM email_codes WHERE email = ?').run(email);
    res.cookie('vc_session', token, { ...tokenCookie, maxAge: 30 * 24 * 60 * 60 * 1000 });
    res.json({ user: { email: user.email, isAdmin: user.role === 'admin' } });
  });

  app.post('/api/auth/firebase', verifyCodeLimit, async (req, res, next) => {
    if (!firebaseProjectId) return res.status(503).json({ error: 'Firebase Authentication todavía no está configurado.' });
    const parsed = z.object({ idToken: z.string().min(1).max(16_384) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'No se recibió una credencial válida de Firebase.' });
    try {
      const identity = await firebaseIdentityVerifier(parsed.data.idToken, firebaseProjectId);
      const emailResult = emailSchema.safeParse(identity.email);
      if (!emailResult.success) return res.status(401).json({ error: 'La cuenta de Google no contiene un correo válido.' });
      const email = emailResult.data;
      const role = email === adminEmail.toLowerCase() ? 'admin' : 'customer';
      db.prepare(`
        INSERT INTO users (id, email, role, created_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(email) DO UPDATE SET role = excluded.role
      `).run(randomUUID(), email, role, new Date().toISOString());
      const user = db.prepare('SELECT id, email, role FROM users WHERE email = ?').get(email);
      if (!user) throw new Error('Google sign-in user record was not created.');
      const token = randomBytes(32).toString('base64url');
      db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
        .run(hash(token), user.id, Date.now() + 30 * 24 * 60 * 60 * 1000);
      res.json({ token, user: { email: user.email, isAdmin: user.role === 'admin' } });
    } catch (error) {
      if (error instanceof InvalidFirebaseCredential) return res.status(401).json({ error: error.message });
      if (error instanceof FirebaseProviderUnavailable) return res.status(503).json({ error: error.message });
      next(error);
    }
  });

  app.get('/api/auth/me', auth(), (req, res) => res.json({ user: { email: req.user.email, isAdmin: req.user.role === 'admin' } }));
  app.post('/api/auth/logout', (req, res) => {
    const bearerToken = /^Bearer ([\w-]{1,200})$/i.exec(req.get('authorization') ?? '')?.[1];
    const token = bearerToken ?? req.cookies.vc_session;
    if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash(token));
    res.clearCookie('vc_session', tokenCookie);
    res.status(204).end();
  });

  app.get('/api/bookings/availability', (req, res) => {
    const start = typeof req.query.start === 'string' && datePattern.test(req.query.start)
      ? req.query.start
      : todayInLaPaz();
    const days = db.prepare('SELECT date FROM bookings WHERE status != ? AND date >= ? ORDER BY date')
      .all('cancelled', start)
      .map((booking) => booking.date);
    res.json({ bookedDates: days, time: '07:00', weekdaysOnly: true, timeZone: 'America/La_Paz' });
  });

  app.post('/api/bookings', auth(), (req, res, next) => {
    const parsed = bookingSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Revisa los datos de tu solicitud.', details: parsed.error.flatten() });
    const booking = parsed.data;
    const parsedDate = new Date(`${booking.date}T12:00:00Z`);
    if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== booking.date) {
      return res.status(400).json({ error: 'Elige una fecha válida.' });
    }
    if (booking.date <= todayInLaPaz()) return res.status(400).json({ error: 'Elige una fecha futura para solicitar el turno.' });
    const weekday = new Date(`${booking.date}T12:00:00Z`).getUTCDay();
    if (weekday === 0 || weekday === 6) return res.status(400).json({ error: 'Las citas a domicilio se atienden de lunes a viernes.' });
    if (booking.allergyTest && weekday === 5) {
      return res.status(400).json({ error: 'La prueba de sensibilidad debe comenzar de lunes a jueves para reservar el segundo día consecutivo.' });
    }
    const secondDate = booking.allergyTest
      ? new Date(new Date(`${booking.date}T12:00:00Z`).getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
      : null;
    const servicePrice = quote(booking.setId, booking.isGiftReservation);
    const grossPrice = servicePrice + (booking.allergyTest ? 25 : 0);
    if (booking.coinsToRedeem > Math.floor(Math.max(0, servicePrice - (booking.useDepositCredit ? 0 : 30)))) {
      return res.status(400).json({ error: 'El canje supera el precio disponible para el servicio y su adelanto.' });
    }
    try {
      const serviceBookingId = randomUUID();
      const testBookingId = booking.allergyTest ? randomUUID() : serviceBookingId;
      const appointmentGroupId = booking.allergyTest ? randomUUID() : null;
      const createdAt = new Date().toISOString();
      const totalPrice = grossPrice - booking.coinsToRedeem;
      const createBooking = db.transaction(() => {
        const balance = db.prepare('SELECT COALESCE(SUM(coins), 0) AS balance FROM loyalty_transactions WHERE email = ?')
          .get(req.user.email).balance;
        if (balance < booking.coinsToRedeem) {
          const error = new Error('No tienes ValkyrianCoins suficientes para este canje.');
          error.code = 'INSUFFICIENT_COINS';
          throw error;
        }
        const depositCredit = booking.useDepositCredit
          ? db.prepare("SELECT id, amount FROM deposit_credits WHERE email = ? AND status = 'available' AND amount >= 30 ORDER BY created_at LIMIT 1")
            .get(req.user.email)
          : null;
        if (booking.useDepositCredit && !depositCredit) {
          const error = new Error('No tienes un crédito de reprogramación disponible para cubrir el adelanto.');
          error.code = 'INSUFFICIENT_DEPOSIT_CREDIT';
          throw error;
        }
        if (booking.allergyTest) {
          db.prepare(`
            INSERT INTO bookings (
              id, date, email, service_id, set_id, address, is_gift_reservation,
              appointment_group_id, visit_kind, price, deposit, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'allergy_test', 25, 0, ?)
          `).run(
            testBookingId, booking.date, req.user.email, booking.serviceId, booking.setId,
            booking.address, Number(booking.isGiftReservation), appointmentGroupId, createdAt,
          );
        }
        db.prepare(`
          INSERT INTO bookings (
            id, date, email, service_id, set_id, address, is_gift_reservation,
            appointment_group_id, visit_kind, price, deposit, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          serviceBookingId, secondDate ?? booking.date, req.user.email, booking.serviceId, booking.setId,
          booking.address, Number(booking.isGiftReservation), appointmentGroupId,
          booking.allergyTest ? 'allergy_service' : 'service',
          quote(booking.setId, booking.isGiftReservation) - booking.coinsToRedeem,
          booking.useDepositCredit ? 0 : 30,
          createdAt,
        );
        if (depositCredit) {
          const applied = db.prepare(`
            UPDATE deposit_credits
            SET status = 'applied', applied_at = ?, applied_booking_id = ?
            WHERE id = ? AND status = 'available'
          `).run(createdAt, serviceBookingId, depositCredit.id);
          if (applied.changes !== 1) {
            const error = new Error('No se pudo aplicar el crédito de reprogramación.');
            error.code = 'INSUFFICIENT_DEPOSIT_CREDIT';
            throw error;
          }
        }
        if (booking.coinsToRedeem > 0) {
          db.prepare('INSERT INTO loyalty_transactions (id, email, booking_id, coins, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)')
            .run(randomUUID(), req.user.email, serviceBookingId, -booking.coinsToRedeem, 'Canje de coins en solicitud de cita', createdAt);
        }
      });
      createBooking();
      const serviceBooking = {
        id: serviceBookingId,
        date: secondDate ?? booking.date,
        serviceId: booking.serviceId,
        setId: booking.setId,
        address: booking.address,
        price: quote(booking.setId, booking.isGiftReservation) - booking.coinsToRedeem,
        deposit: booking.useDepositCredit ? 0 : 30,
        status: 'requested',
        visitKind: booking.allergyTest ? 'allergy_service' : 'service',
      };
      res.status(201).json({
        booking: serviceBooking,
        ...(booking.allergyTest ? {
          bookings: [
            { id: testBookingId, date: booking.date, visitKind: 'allergy_test', price: 25, deposit: 0, status: 'requested' },
            serviceBooking,
          ],
          allergyTestFee: 25,
          totalPrice,
        } : {}),
      });
    } catch (error) {
      if (error.code === 'INSUFFICIENT_COINS') return res.status(409).json({ error: error.message });
      if (error.code === 'INSUFFICIENT_DEPOSIT_CREDIT') return res.status(409).json({ error: error.message });
      if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ error: 'Ese día ya tiene una solicitud. Elige otra fecha disponible.' });
      next(error);
    }
  });

  app.get('/api/bookings/mine', auth(), (req, res) => {
    const bookings = db.prepare(`
      SELECT id, date, service_id AS serviceId, set_id AS setId, price, deposit, status,
        visit_kind AS visitKind, appointment_group_id AS appointmentGroupId, created_at AS createdAt
      FROM bookings WHERE email = ? ORDER BY date DESC
    `).all(req.user.email);
    res.json({ bookings });
  });

  app.get('/api/loyalty/me', auth(), (req, res) => {
    const transactions = db.prepare(`
      SELECT id, booking_id AS bookingId, coins, reason, created_at AS createdAt
      FROM loyalty_transactions WHERE email = ? ORDER BY created_at DESC
    `).all(req.user.email);
    const balance = transactions.reduce((total, transaction) => total + transaction.coins, 0);
    const depositCreditBs = db.prepare(`
      SELECT COALESCE(SUM(amount), 0) AS balance FROM deposit_credits
      WHERE email = ? AND status = 'available'
    `).get(req.user.email).balance;
    res.json({ email: req.user.email, coins: balance, redeemableBs: balance, depositCreditBs, transactions });
  });

  app.post('/api/loyalty/redeem', auth(), (req, res) => {
    const amount = z.number().int().min(1).max(100000).safeParse(req.body?.amount);
    if (!amount.success) return res.status(400).json({ error: 'Ingresa un monto válido en bolivianos.' });
    const redeem = db.transaction(() => {
      const currentBalance = db.prepare('SELECT COALESCE(SUM(coins), 0) AS balance FROM loyalty_transactions WHERE email = ?')
        .get(req.user.email).balance;
      if (currentBalance < amount.data) return false;
      db.prepare('INSERT INTO loyalty_transactions (id, email, coins, reason, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(randomUUID(), req.user.email, -amount.data, 'Canje de ValkyrianCoins en servicio', new Date().toISOString());
      return true;
    });
    if (!redeem()) return res.status(409).json({ error: 'No tienes ValkyrianCoins suficientes para ese canje.' });
    res.json({ ok: true, redeemedBs: amount.data });
  });

  app.post('/api/admin/loyalty/reward', auth('admin'), (req, res) => {
    const emailResult = emailSchema.safeParse(req.body?.email);
    if (!emailResult.success) return res.status(400).json({ error: 'Ingresa un correo válido.' });
    const email = emailResult.data;
    const bookingId = typeof req.body?.bookingId === 'string' ? req.body.bookingId : null;
    if (!bookingId) return res.status(400).json({ error: 'Selecciona la cita realizada para acreditar sus coins.' });
    if (!db.prepare('SELECT id FROM users WHERE email = ?').get(email)) return res.status(404).json({ error: 'No se encontró una cuenta para ese correo.' });
    if (!bookingId || !db.prepare("SELECT id FROM bookings WHERE id = ? AND email = ? AND status = ? AND visit_kind != 'allergy_test'").get(bookingId, email, 'completed')) {
      return res.status(400).json({ error: 'Marca primero como realizada una cita de esta clienta.' });
    }
    const id = randomUUID();
    const createdAt = new Date().toISOString();
    try {
      db.prepare('INSERT INTO loyalty_transactions (id, email, booking_id, coins, reason, created_at) VALUES (?, ?, ?, 10, ?, ?)')
        .run(id, email, bookingId, 'Servicio completado', createdAt);
    } catch (error) {
      if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ error: 'Ya se acreditaron coins por esa cita.' });
      throw error;
    }
    const qrValue = rewardQr(id, email, sessionSecret);
    res.status(201).json({
      reward: { id, email, coins: 10, createdAt },
      qrValue,
    });
  });

  app.get('/api/admin/bookings', auth('admin'), (_req, res) => {
    const bookings = db.prepare(`
      SELECT id, date, email, service_id AS serviceId, set_id AS setId, address, price,
        deposit, status, visit_kind AS visitKind, appointment_group_id AS appointmentGroupId,
        EXISTS (SELECT 1 FROM deposit_credits WHERE applied_booking_id = bookings.id) AS depositCoveredByCredit,
        created_at AS createdAt
      FROM bookings ORDER BY date
    `).all();
    res.json({ bookings });
  });

  app.patch('/api/admin/bookings/:id/status', auth('admin'), (req, res) => {
    const status = z.enum(['confirmed', 'completed', 'cancelled']).safeParse(req.body?.status);
    if (!status.success) return res.status(400).json({ error: 'Estado de solicitud inválido.' });
    const booking = db.prepare(`
      SELECT id, email, status, visit_kind, appointment_group_id, deposit
      FROM bookings WHERE id = ?
    `).get(req.params.id);
    if (!booking) return res.status(404).json({ error: 'No se encontró la solicitud.' });
    if (booking.status === status.data && status.data === 'completed') {
      const reward = db.prepare("SELECT id FROM loyalty_transactions WHERE booking_id = ? AND reason = 'Servicio completado'").get(booking.id);
      return res.json({
        ok: true,
        status: booking.status,
        ...(reward ? { qrValue: rewardQr(reward.id, booking.email, sessionSecret) } : {}),
      });
    }
    const allowedTransitions = {
      requested: ['confirmed', 'cancelled'],
      confirmed: ['completed', 'cancelled'],
      completed: [],
      cancelled: [],
    };
    if (!allowedTransitions[booking.status].includes(status.data)) {
      return res.status(409).json({ error: 'Esta solicitud ya no puede cambiar a ese estado.' });
    }
    const createdAt = new Date().toISOString();
    const updateStatus = db.transaction(() => {
      db.prepare('UPDATE bookings SET status = ? WHERE id = ?').run(status.data, booking.id);
      if (status.data === 'cancelled') {
        const cancellations = [booking];
        if (booking.visit_kind === 'allergy_test' && booking.status !== 'completed' && booking.appointment_group_id) {
          const sibling = db.prepare(`
            SELECT id, email, status, visit_kind, appointment_group_id, deposit
            FROM bookings
            WHERE appointment_group_id = ? AND id != ? AND status IN ('requested', 'confirmed')
          `).get(booking.appointment_group_id, booking.id);
          if (sibling) cancellations.push(sibling);
        }
        for (const appointment of cancellations) {
          if (appointment.id !== booking.id) db.prepare('UPDATE bookings SET status = ? WHERE id = ?').run('cancelled', appointment.id);
          if (appointment.status === 'confirmed' && appointment.deposit > 0) {
            db.prepare(`
              INSERT OR IGNORE INTO deposit_credits (id, email, booking_id, amount, created_at)
              VALUES (?, ?, ?, ?, ?)
            `).run(randomUUID(), appointment.email, appointment.id, appointment.deposit, createdAt);
          }
          const redemption = db.prepare(`
            SELECT COALESCE(SUM(coins), 0) AS redeemed
            FROM loyalty_transactions
            WHERE booking_id = ? AND reason = 'Canje de coins en solicitud de cita'
          `).get(appointment.id).redeemed;
          if (redemption < 0) {
            db.prepare('INSERT INTO loyalty_transactions (id, email, booking_id, coins, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)')
              .run(randomUUID(), appointment.email, appointment.id, -redemption, 'Reembolso de ValkyrianCoins por cancelación', createdAt);
          }
        }
        return null;
      }
      if (status.data !== 'completed') return null;
      if (booking.visit_kind === 'allergy_test') return null;
      const rewardId = randomUUID();
      db.prepare('INSERT INTO loyalty_transactions (id, email, booking_id, coins, reason, created_at) VALUES (?, ?, ?, 10, ?, ?)')
        .run(rewardId, booking.email, booking.id, 'Servicio completado', createdAt);
      return rewardId;
    });
    const rewardId = updateStatus();
    res.json({
      ok: true,
      status: status.data,
      ...(rewardId ? { qrValue: rewardQr(rewardId, booking.email, sessionSecret) } : {}),
    });
  });

  const storage = multer.diskStorage({
    destination: (_req, _file, callback) => callback(null, uploadsDirectory),
    filename: (_req, file, callback) => callback(null, `${randomUUID()}${file.mimetype === 'image/png' ? '.png' : file.mimetype === 'image/webp' ? '.webp' : '.jpg'}`),
  });
  const upload = multer({
    storage,
    limits: { fileSize: parseUploadLimit(), files: 8 },
    fileFilter: (_req, file, callback) => {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
        callback(new Error('Solo se aceptan imágenes JPG, PNG o WebP.'));
        return;
      }
      callback(null, true);
    },
  });

  app.get('/api/media', (_req, res) => {
    const images = db.prepare('SELECT id, file_name AS fileName, original_name AS originalName, created_at AS createdAt FROM media ORDER BY created_at DESC').all();
    res.json({ images: images.map((image) => ({ ...image, url: `/uploads/${image.fileName}` })) });
  });
  app.post('/api/admin/media', auth('admin'), upload.array('images', 8), (req, res) => {
    const files = req.files ?? [];
    if (!files.length) return res.status(400).json({ error: 'Selecciona al menos una imagen.' });
    const insert = db.prepare('INSERT INTO media (id, file_name, original_name, uploaded_by, created_at) VALUES (?, ?, ?, ?, ?)');
    const transaction = db.transaction((items) => items.map((file) => {
      const id = randomUUID();
      const createdAt = new Date().toISOString();
      insert.run(id, file.filename, file.originalname.slice(0, 255), req.user.email, createdAt);
      return { id, fileName: file.filename, originalName: file.originalname, url: `/uploads/${file.filename}`, createdAt };
    }));
    try {
      res.status(201).json({ images: transaction(files) });
    } catch (error) {
      files.forEach((file) => unlinkSync(file.path));
      throw error;
    }
  });

  app.post('/api/gift-cards', auth(), (req, res) => {
    const amount = z.number().int().safeParse(req.body?.amount);
    if (!amount.success || !giftAmounts.has(amount.data)) return res.status(400).json({ error: 'Selecciona una gift card de Bs 100, Bs 200 o Bs 300.' });
    const id = randomUUID();
    const code = `VC-${randomBytes(5).toString('hex').toUpperCase()}`;
    const createdAt = new Date();
    const expiresAt = addCalendarMonths(createdAt, 3);
    db.prepare('INSERT INTO gift_cards (id, code, purchaser_email, amount, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, code, req.user.email, amount.data, expiresAt.toISOString(), createdAt.toISOString());
    res.status(201).json({
      giftCard: { id, code, amount: amount.data, status: 'pending_payment', expiresAt: expiresAt.toISOString() },
      message: 'Tarjeta solicitada. Coordina el pago para activarla.',
    });
  });

  app.get('/api/gift-cards/mine', auth(), (req, res) => {
    const giftCards = db.prepare(`
      SELECT id, code, amount, status, expires_at AS expiresAt, created_at AS createdAt
      FROM gift_cards WHERE purchaser_email = ? ORDER BY created_at DESC
    `).all(req.user.email);
    res.json({ giftCards });
  });

  app.patch('/api/admin/gift-cards/:id/activate', auth('admin'), (req, res) => {
    const result = db.prepare(`
      UPDATE gift_cards SET status = 'active'
      WHERE id = ? AND status = 'pending_payment' AND expires_at > ?
    `).run(req.params.id, new Date().toISOString());
    if (result.changes === 0) return res.status(404).json({ error: 'No se encontró una gift card pendiente y vigente.' });
    res.json({ ok: true, status: 'active' });
  });

  app.get('/api/admin/gift-cards', auth('admin'), (_req, res) => {
    const giftCards = db.prepare(`
      SELECT id, code, purchaser_email AS purchaserEmail, amount, status, expires_at AS expiresAt, created_at AS createdAt
      FROM gift_cards ORDER BY created_at DESC
    `).all();
    res.json({ giftCards });
  });

  app.use((error, _req, res, _next) => {
    if (error instanceof multer.MulterError) {
      const message = error.code === 'LIMIT_FILE_SIZE' ? 'La imagen supera el tamaño máximo permitido.' : 'No se pudo procesar la carga de imágenes.';
      return res.status(400).json({ error: message });
    }
    if (error.message === 'Solo se aceptan imágenes JPG, PNG o WebP.') return res.status(400).json({ error: error.message });
    console.error(error);
    res.status(500).json({ error: 'Ocurrió un error interno. Inténtalo nuevamente.' });
  });

  if (process.env.NODE_ENV === 'production') {
    const staticPath = resolve(root, 'dist');
    app.use(express.static(staticPath, { index: false, maxAge: '1h' }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.sendFile(join(staticPath, 'index.html'));
    });
  }

  return app;
}

async function requestCloudflareAI(message) {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;
  if (!accountId || !apiToken) throw new Error('Workers AI credentials are not configured.');
  const model = process.env.AI_MODEL ?? '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${encodeURIComponent(model)}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messages: [
        { role: 'system', content: assistantRules },
        { role: 'user', content: message },
      ],
      max_tokens: 320,
      temperature: 0.25,
    }),
  });
  if (!response.ok) throw new Error('Workers AI returned an unsuccessful response.');
  const result = await response.json();
  return result?.result?.response;
}
