// У проєкті немає package.json з "type": "module", тому використовуємо CommonJS.
// Якщо згодом додасте "type": "module", замініть module.exports на export default.

const MAX_SHORT = 120;
const MAX_MESSAGE = 800;
const MAX_PAGE = 200;
const MAX_TELEGRAM_TEXT = 4096;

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
    // Некоректний URL — використаємо рядок як є.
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

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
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
    return res.status(500).json({ error: 'Server configuration error' });
  }

  try {
    const name = clampText(body.name, MAX_SHORT);
    const contact = clampText(body.contact, MAX_SHORT);
    const service = clampText(body.service, MAX_SHORT);
    const slot = clampText(body.slot, MAX_SHORT);
    const message = clampText(body.message, MAX_MESSAGE);
    const page = getPagePath(body.page);

    if (Array.from(name).length < 2) {
      return res.status(400).json({ error: "Вкажіть ім'я (мінімум 2 символи)" });
    }
    if (Array.from(contact).length < 5) {
      return res.status(400).json({ error: 'Вкажіть телефон або @telegram (мінімум 5 символів)' });
    }

    const envProjectName = clampText(process.env.PROJECT_NAME, MAX_SHORT);
    const title = envProjectName || titleForPage(page);

    const text = buildSafeMessage({
      title,
      name,
      contact,
      service,
      slot,
      message,
      page: page || '—',
    });

    const tgResponse = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
      }),
    });

    if (!tgResponse.ok) {
      const errText = await tgResponse.text();
      console.error('Telegram API error:', errText);
      return res.status(502).json({ error: 'Не вдалося надіслати заявку в Telegram' });
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Send lead error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
};
