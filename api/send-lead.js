// У проєкті немає package.json з "type": "module", тому використовуємо CommonJS.
// POST /api/send-lead — заявка + Telegram.
// Сумісність:
//  - старі клієнти надсилають { name, contact, service, slot, message, page, website } без структурованих полів;
//  - новий календар додає { serviceId, date, time, telegram, consent } — тоді сервер сам перевіряє
//    доступність часу за централізованим розкладом (booking-data.js), атомарно резервує слот
//    у сховищі (api/_lib/store.js) і лише після цього надсилає повідомлення в Telegram.
// Формат повідомлення в Telegram і honeypot-поле website не змінені.

const crypto = require('node:crypto');
const BookingData = require('../booking-data.js');
const { createStore, getClientIp } = require('./_lib/store.js');

const MAX_SHORT = 120;
const MAX_MESSAGE = 800;
const MAX_PAGE = 200;
const MAX_TELEGRAM_TEXT = 4096;
const RATE_LIMIT = 12; // спроб на хвилину з одного IP
const RATE_WINDOW_MS = 60 * 1000;

const PAGE_TITLES = {
  '': 'Косметологія',
  'index.html': 'Косметологія',
  'index3.html': 'Nail Atelier',
  'nails.html': 'Nail Atelier',
  'brows.html': 'Брови',
  'barber.html': 'Барбершоп',
};

function clampText(value, max) {
  if (value === null || value === undefined) return '';
  const chars = Array.from(String(value).trim());
  return chars.length > max ? chars.slice(0, max).join('') : chars.join('');
}

function escapeHtml(str) {
  return String(str === null || str === undefined ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function getPagePath(rawPage) {
  const raw = clampText(rawPage, MAX_PAGE);
  if (!raw) return '';
  try {
    if (/^https?:\/\//i.test(raw)) return new URL(raw).pathname || '/';
  } catch (err) {
    // Некоректний URL — використовуємо рядок як є.
  }
  return raw;
}

function titleForPage(page) {
  const pathname = getPagePath(page).split(/[?#]/)[0];
  const basename = pathname.split('/').filter(Boolean).pop() || '';
  return PAGE_TITLES[basename.toLowerCase()] || 'Мій сайт';
}

function parseBody(req) {
  if (req.body === null || req.body === undefined) return {};
  if (typeof req.body === 'string') {
    if (!req.body.trim()) return {};
    return JSON.parse(req.body);
  }
  if (typeof req.body === 'object') return req.body;
  return {};
}

function buildMessage(fields) {
  const lines = [
    `🔥 <b>Нова заявка: ${escapeHtml(fields.title)}</b>`,
    `👤 <b>Ім'я:</b> ${escapeHtml(fields.name || '—')}`,
    `📞 <b>Контакт:</b> ${escapeHtml(fields.contact)}`,
  ];

  if (fields.service) lines.push(`📌 <b>Послуга:</b> ${escapeHtml(fields.service)}`);
  if (fields.slot) lines.push(`🕒 <b>Бажаний час:</b> ${escapeHtml(fields.slot)}`);
  if (fields.message) lines.push(`💬 <b>Коментар:</b> ${escapeHtml(fields.message)}`);
  lines.push(`🌐 <b>Сторінка:</b> ${escapeHtml(fields.page || '—')}`);

  return lines.join('\n');
}

function buildSafeMessage(fields) {
  let text = buildMessage(fields);
  if (text.length <= MAX_TELEGRAM_TEXT) return text;

  // Якщо після HTML-екранування текст усе одно задовгий — акуратно зменшуємо
  // значення полів (не розриваючи HTML-сутності й теги) до ліміту Telegram.
  const reduced = Object.assign({}, fields);
  let guard = 0;
  while (text.length > MAX_TELEGRAM_TEXT && guard < 40) {
    guard += 1;
    ['title', 'name', 'contact', 'service', 'slot', 'message', 'page'].forEach((key) => {
      const chars = Array.from(String(reduced[key] || ''));
      if (chars.length > 1) {
        reduced[key] = chars.slice(0, Math.max(1, Math.floor(chars.length * 0.8))).join('');
      }
    });
    text = buildMessage(reduced);
  }
  return text.length > MAX_TELEGRAM_TEXT ? text.slice(0, MAX_TELEGRAM_TEXT) : text;
}

async function safeRelease(store, reservation) {
  if (!reservation) return;
  try {
    await store.release(reservation);
  } catch (err) {
    console.error('Booking release error:', err);
  }
}

function hasValue(value) {
  return value !== null && value !== undefined && String(value).trim() !== '';
}

module.exports = async function handler(req, res) {
  if (!req || req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ip = getClientIp(req);
  let store;
  try {
    store = createStore();
    const limit = await store.rateLimit(`send-lead:${ip}`, RATE_LIMIT, RATE_WINDOW_MS);
    if (!limit.allowed) {
      if (typeof res.setHeader === 'function') res.setHeader('Retry-After', String(limit.retryAfter || 60));
      return res.status(429).json({ error: 'Забагато спроб. Спробуйте за хвилину.', code: 'RATE_LIMITED' });
    }
  } catch (err) {
    console.error('Send lead rate limit error:', err);
    return res.status(503).json({ error: 'Сервіс заявок тимчасово недоступний. Спробуйте ще раз.', code: 'STORE_UNAVAILABLE' });
  }

  let body;
  try {
    body = parseBody(req);
  } catch (err) {
    return res.status(400).json({ error: 'Некоректні дані запиту' });
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ error: 'Некоректні дані запиту' });
  }

  // Honeypot: якщо приховане поле заповнене — це бот. Мовчки відповідаємо ok,
  // але нічого не надсилаємо в Telegram.
  if (body.website !== null && body.website !== undefined && String(body.website).trim() !== '') {
    return res.status(200).json({ ok: true });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    console.error('Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID in env');
    return res.status(500).json({ error: 'Сервіс заявок тимчасово недоступний. Спробуйте пізніше.', code: 'SERVER_CONFIG' });
  }

  let reservation = null;
  try {
    const name = clampText(body.name, MAX_SHORT);
    const contactRaw = clampText(body.contact, MAX_SHORT);
    const serviceRaw = clampText(body.service, MAX_SHORT);
    const slotRaw = clampText(body.slot, MAX_SHORT);
    const message = clampText(body.message, MAX_MESSAGE);
    const page = getPagePath(body.page);

    if (Array.from(name).length < 2) {
      return res.status(400).json({ error: "Вкажіть ім'я (мінімум 2 символи)" });
    }

    const isBooking = hasValue(body.serviceId) || hasValue(body.date) || hasValue(body.time);
    let fields;

    if (isBooking) {
      const consentOk = body.consent === true || body.consent === 'true' || body.consent === 1 || body.consent === '1';
      if (!consentOk) {
        return res.status(400).json({ error: 'Потрібна згода на обробку персональних даних', code: 'CONSENT_REQUIRED' });
      }

      const serviceId = clampText(body.serviceId, MAX_SHORT);
      const date = clampText(body.date, 10);
      const time = clampText(body.time, 5);
      const phone = clampText(body.contact, MAX_SHORT);
      if (!BookingData.isValidUkrPhone(phone)) {
        return res.status(400).json({ error: 'Вкажіть телефон у форматі +380 XX XXX XX XX', code: 'INVALID_PHONE' });
      }
      const telegramRaw = clampText(body.telegram, 64);
      if (telegramRaw && !BookingData.isValidTelegram(telegramRaw)) {
        return res.status(400).json({ error: 'Вкажіть Telegram у форматі @nickname', code: 'INVALID_TELEGRAM' });
      }
      const telegram = telegramRaw ? BookingData.normalizeTelegram(telegramRaw) : '';

      const siteKey = BookingData.resolveSiteKey(page);
      if (!siteKey || !BookingData.getSite(siteKey)) {
        return res.status(400).json({ error: 'Невідома сторінка для запису', code: 'UNKNOWN_SITE' });
      }
      if (!BookingData.getService(siteKey, serviceId)) {
        return res.status(400).json({ error: 'Невідома послуга', code: 'UNKNOWN_SERVICE' });
      }
      if (!BookingData.isValidDateStr(date) || BookingData.timeToMinutes(time) === null) {
        return res.status(400).json({ error: 'Некоректні дата або час', code: 'INVALID_SLOT' });
      }

      const offered = BookingData.isSlotOffered(siteKey, serviceId, date, time);
      if (!offered.ok) {
        const messageText = offered.error === 'unavailable' || offered.error === 'past' || offered.error === 'beyond' || offered.error === 'closed'
          ? 'Цей час уже недоступний. Оберіть інший, будь ласка.'
          : 'Некоректні дата або час';
        return res.status(offered.error === 'invalid' ? 400 : 409).json({
          error: messageText,
          code: offered.error === 'invalid' ? 'INVALID_SLOT' : 'SLOT_UNAVAILABLE',
        });
      }

      const id = crypto.randomUUID();
      let reserved;
      try {
        reserved = await store.reserve({
          site: siteKey,
          date,
          start: offered.startMinutes,
          end: offered.endMinutes,
          id,
        });
      } catch (reserveErr) {
        console.error('Booking reserve error:', reserveErr);
        return res.status(503).json({ error: 'Сервіс запису тимчасово недоступний. Спробуйте ще раз.', code: 'STORE_UNAVAILABLE' });
      }
      if (!reserved.ok) {
        return res.status(409).json({ error: 'Цей час щойно зайняли. Оберіть інший, будь ласка.', code: 'SLOT_TAKEN' });
      }
      reservation = { site: siteKey, date, id };

      fields = {
        name,
        contact: BookingData.formatUkrPhone(phone) + (telegram ? ' · ' + telegram : ''),
        service: offered.service.name,
        slot: `${BookingData.formatDateLong(date)}, ${time}`,
        message,
        page,
      };
    } else {
      if (Array.from(contactRaw).length < 5) {
        return res.status(400).json({ error: 'Вкажіть телефон або @telegram (мінімум 5 символів)' });
      }
      fields = {
        name,
        contact: contactRaw,
        service: serviceRaw,
        slot: slotRaw,
        message,
        page,
      };
    }

    const envProjectName = clampText(process.env.PROJECT_NAME, MAX_SHORT);
    const title = envProjectName || titleForPage(page);

    const text = buildSafeMessage({
      title,
      name: fields.name,
      contact: fields.contact,
      service: fields.service,
      slot: fields.slot,
      message: fields.message,
      page: fields.page || '—',
    });

    let tgResponse;
    try {
      tgResponse = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: 'HTML',
        }),
      });
    } catch (fetchErr) {
      await safeRelease(store, reservation);
      throw fetchErr;
    }

    if (!tgResponse.ok) {
      const errText = await tgResponse.text();
      console.error('Telegram API error:', errText);
      await safeRelease(store, reservation);
      return res.status(502).json({ error: 'Не вдалося надіслати заявку в Telegram' });
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    await safeRelease(store, reservation);
    console.error('Send lead error:', err);
    return res.status(500).json({ error: 'Сервіс заявок тимчасово недоступний. Спробуйте ще раз або напишіть у Telegram.', code: 'INTERNAL_ERROR' });
  }
};
