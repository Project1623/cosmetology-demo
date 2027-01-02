// GET /api/availability — серверне джерело вільних дат і годин.
// Параметри: site (або page), service, і один із режимів:
//   month=YYYY-MM  — календар місяця (дні зі статусами available/full/closed/past/beyond)
//   date=YYYY-MM-DD — години конкретного дня (вільні та зайняті слоти)
//   mode=upcoming   — найближчі 7 календарних днів від сьогодні (для швидкого вибору дати)
//   mode=week       — найближчі відкриті дні з вільними вікнами (для блоку на сторінці)
// Доступність завжди рахується на сервері з урахуванням зайнятих слотів у сховищі.

const BookingData = require('../booking-data.js');
const { createStore, getClientIp } = require('./_lib/store.js');

const RATE_LIMIT = 120; // запитів на хвилину з одного IP
const RATE_WINDOW_MS = 60 * 1000;
const PREVIEW_DAYS = 6;
const PREVIEW_SCAN_DAYS = 14;
const PREVIEW_SLOTS_PER_DAY = 4;
const UPCOMING_DAYS = 7; // кількість календарних днів у панелі швидкого вибору дат

function firstString(value) {
  if (Array.isArray(value)) return value.length ? String(value[0]) : '';
  return value === null || value === undefined ? '' : String(value);
}

function readQuery(req) {
  if (req && req.query && typeof req.query === 'object') return req.query;
  try {
    const url = new URL(req && req.url ? req.url : '/', 'http://localhost');
    return Object.fromEntries(url.searchParams.entries());
  } catch (err) {
    return {};
  }
}

module.exports = async function handler(req, res) {
  if (!req || req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (typeof res.setHeader === 'function') {
    res.setHeader('Cache-Control', 'no-store');
  }

  const query = readQuery(req);
  const ip = getClientIp(req);
  let store;

  try {
    store = createStore();
    const limit = await store.rateLimit(`availability:${ip}`, RATE_LIMIT, RATE_WINDOW_MS);
    if (!limit.allowed) {
      if (typeof res.setHeader === 'function') res.setHeader('Retry-After', String(limit.retryAfter || 60));
      return res.status(429).json({ error: 'Забагато запитів. Спробуйте за хвилину.', code: 'RATE_LIMITED' });
    }
  } catch (err) {
    console.error('Availability rate limit error:', err);
    return res.status(503).json({ error: 'Сервіс запису тимчасово недоступний. Спробуйте ще раз.', code: 'STORE_UNAVAILABLE' });
  }

  const siteKey = BookingData.resolveSiteKey(firstString(query.site) || firstString(query.page) || '');
  const site = siteKey ? BookingData.getSite(siteKey) : null;
  if (!site) {
    return res.status(400).json({ error: 'Невідома сторінка', code: 'UNKNOWN_SITE' });
  }

  const serviceId = firstString(query.service).trim();
  const service = BookingData.getService(siteKey, serviceId);
  if (!service) {
    return res.status(400).json({ error: 'Невідома послуга', code: 'UNKNOWN_SERVICE' });
  }

  const now = BookingData.getNowInTimeZone(site.schedule.timezone);
  const bounds = BookingData.dateBounds(site, now.date);

  try {
    const dateParam = firstString(query.date).trim();
    const monthParam = firstString(query.month).trim();
    const mode = firstString(query.mode).trim();

    if (dateParam) {
      if (!BookingData.isValidDateStr(dateParam)) {
        return res.status(400).json({ error: 'Некоректна дата', code: 'INVALID_DATE' });
      }
      const bookings = await store.getDayBookings(siteKey, dateParam);
      const info = BookingData.getDayAvailability(siteKey, serviceId, dateParam, bookings, now);
      return res.status(200).json({
        site: siteKey,
        serviceId,
        date: info.date,
        weekday: info.weekday,
        status: info.status,
        availableCount: info.availableCount,
        slots: info.slots,
        bounds,
        timezone: site.schedule.timezone,
        storage: store.kind,
      });
    }

    if (mode === 'upcoming') {
      // Найближчі календарні дні, починаючи з сьогодні (за часовим поясом салону).
      // Минулі дати ніколи не повертаються; дні без вільних годин мають статус full/closed.
      const days = [];
      let cursor = bounds.today;
      for (let i = 0; i < UPCOMING_DAYS && cursor <= bounds.maxDate; i += 1) {
        const weekday = BookingData.weekdayOf(cursor);
        const bookings = await store.getDayBookings(siteKey, cursor);
        const info = BookingData.getDayAvailability(siteKey, serviceId, cursor, bookings, now);
        days.push({
          date: cursor,
          weekday,
          weekdayShort: BookingData.WEEKDAYS_SHORT[weekday],
          dayNumber: Number(cursor.slice(8, 10)),
          isToday: cursor === bounds.today,
          status: info.status,
          availableCount: info.availableCount,
        });
        cursor = BookingData.addDays(cursor, 1);
      }
      return res.status(200).json({
        mode: 'upcoming',
        site: siteKey,
        serviceId,
        days,
        bounds,
        timezone: site.schedule.timezone,
        storage: store.kind,
      });
    }

    if (mode === 'week') {
      const days = [];
      let cursor = bounds.today;
      for (let scanned = 0; scanned < PREVIEW_SCAN_DAYS && days.length < PREVIEW_DAYS; scanned += 1) {
        const weekday = BookingData.weekdayOf(cursor);
        if (site.schedule.weekdays[String(weekday)]) {
          const bookings = await store.getDayBookings(siteKey, cursor);
          const info = BookingData.getDayAvailability(siteKey, serviceId, cursor, bookings, now);
          const free = info.slots.filter((slot) => slot.available).slice(0, PREVIEW_SLOTS_PER_DAY);
          if (free.length) {
            days.push({
              date: cursor,
              weekday,
              weekdayShort: BookingData.WEEKDAYS_SHORT[weekday],
              dateShort: BookingData.formatDateShort(cursor),
              availableCount: info.availableCount,
              slots: free.map((slot) => ({ time: slot.time, end: slot.end })),
            });
          }
        }
        cursor = BookingData.addDays(cursor, 1);
      }
      return res.status(200).json({
        mode: 'week',
        site: siteKey,
        serviceId,
        days,
        bounds,
        timezone: site.schedule.timezone,
        storage: store.kind,
      });
    }

    const month = monthParam || BookingData.monthOf(bounds.today);
    if (!BookingData.isValidMonthStr(month)) {
      return res.status(400).json({ error: 'Некоректний місяць', code: 'INVALID_MONTH' });
    }

    const parts = month.split('-').map(Number);
    const total = BookingData.daysInMonth(parts[0], parts[1]);
    const dates = [];
    for (let day = 1; day <= total; day += 1) {
      const dateStr = `${month}-${String(day).padStart(2, '0')}`;
      if (dateStr < bounds.today || dateStr > bounds.maxDate) continue;
      if (!site.schedule.weekdays[String(BookingData.weekdayOf(dateStr))]) continue;
      dates.push(dateStr);
    }
    const lists = await Promise.all(dates.map((dateStr) => store.getDayBookings(siteKey, dateStr)));
    const bookingsByDate = {};
    dates.forEach((dateStr, index) => {
      if (lists[index] && lists[index].length) bookingsByDate[dateStr] = lists[index];
    });

    const info = BookingData.getMonthAvailability(siteKey, serviceId, month, bookingsByDate, now);
    return res.status(200).json({
      month: info.month,
      days: info.days,
      bounds,
      timezone: site.schedule.timezone,
      site: siteKey,
      serviceId,
      storage: store.kind,
    });
  } catch (err) {
    console.error('Availability error:', err);
    return res.status(503).json({ error: 'Не вдалося завантажити розклад. Спробуйте ще раз.', code: 'STORE_UNAVAILABLE' });
  }
};
