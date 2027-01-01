// У проєкті немає package.json з "type": "module", тому використовуємо CommonJS.
// Якщо згодом додасте "type": "module", замініть module.exports на export default.
module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  const projectName = process.env.PROJECT_NAME || 'Мій сайт';

  if (!token || !chatId) {
    console.error('Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID in env');
    return res.status(500).json({ error: 'Server configuration error' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const { name, contact, message, page } = body || {};

    if (!contact || String(contact).trim().length < 3) {
      return res.status(400).json({ error: 'Вкажіть коректний контакт' });
    }

    // Захист від спецсимволів у повідомленні, щоб Telegram API не падав з помилкою 400
    const escapeHtml = (str) =>
      String(str || '—')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const text = [
      `🔥 <b>Нова заявка з сайту: ${escapeHtml(projectName)}</b>`,
      ``,
      `👤 <b>Ім'я:</b> ${escapeHtml(name)}`,
      `📞 <b>Контакт:</b> ${escapeHtml(contact)}`,
      `💬 <b>Коментар:</b> ${escapeHtml(message)}`,
      page ? `🌐 <b>Сторінка:</b> ${escapeHtml(page)}` : null,
    ]
      .filter(Boolean)
      .join('\n');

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
