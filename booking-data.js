/* Централізовані дані послуг і графіка + спільні чисті функції для клієнта та сервера.
   Послуги, ціни, тривалість і графік взяті з наявних сторінок проєкту (без вигаданих даних).
   Крок сітки слотів (30 хв) і горизонт запису (60 днів) — параметри системи бронювання.
   Для повноцінної синхронізації з адмінкою/БД див. README.md. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BookingData = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var TIMEZONE = 'Europe/Kyiv';
  var SLOT_STEP_MINUTES = 30;
  var HORIZON_DAYS = 60;

  var WEEKDAYS_SHORT = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
  var WEEKDAYS_LONG = ['неділя', 'понеділок', 'вівторок', 'середа', 'четвер', 'п\u2019ятниця', 'субота'];
  var CALENDAR_WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
  var MONTHS_NOMINATIVE = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
  var MONTHS_GENITIVE = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];

  function weekSchedule(open, close, closedDays) {
    var weekdays = {};
    for (var day = 0; day <= 6; day += 1) {
      weekdays[String(day)] = closedDays && closedDays.indexOf(day) !== -1 ? null : { open: open, close: close };
    }
    return weekdays;
  }

  // Графік зі сторінок:
  // index.html   — «Пн–Сб · 9:00–20:00, Нд — за записом» (онлайн-запис лише Пн–Сб)
  // index3.html  — «Пн–Сб · 10:00–21:00, Нд — вихідний»
  // brows.html   — «Пн–Сб · 9:00–20:00, Нд — за записом» (онлайн-запис лише Пн–Сб)
  // barber.html  — «Пн–Сб · 10:00–21:00, Нд — 11:00–18:00»
  var SITES = {
    'index.html': {
      key: 'index.html',
      title: 'Skin Studio',
      defaultServiceId: 'cleansing',
      services: [
        {
          id: 'cleansing',
          name: 'Чистка обличчя',
          priceLabel: '1 200 ₴',
          priceValue: 1200,
          durationLabel: '90 хв',
          durationMinutes: 90,
          description: 'Комбінована чистка з діагностикою: пори, запалення, зневоднення. Після — заспокійлива маска й план домашнього догляду.'
        },
        {
          id: 'peeling',
          name: 'Пілінг',
          priceLabel: '900 ₴',
          priceValue: 900,
          durationLabel: '60 хв',
          durationMinutes: 60,
          description: 'Хімічний пілінг під ваш тип шкіри: вирівнює тон, прибирає сірість і постакне. Курс — 3–4 процедури раз на два тижні.'
        },
        {
          id: 'mesotherapy',
          name: 'Мезотерапія',
          priceLabel: '1 500 ₴',
          priceValue: 1500,
          durationLabel: '60 хв',
          durationMinutes: 60,
          description: 'Вітаміни й гіалуронова кислота в дерму: зволоження, яке видно наступного ранку. Для тонкої та втомленої шкіри.'
        }
      ],
      schedule: {
        timezone: TIMEZONE,
        horizonDays: HORIZON_DAYS,
        slotStepMinutes: SLOT_STEP_MINUTES,
        weekdays: weekSchedule('09:00', '20:00', [0])
      }
    },
    'index3.html': {
      key: 'index3.html',
      title: 'Nail Atelier',
      defaultServiceId: 'manicure',
      services: [
        {
          id: 'manicure',
          name: 'Манікюр + покриття',
          priceLabel: '550 ₴',
          priceValue: 550,
          durationLabel: '60 хв',
          durationMinutes: 60,
          description: 'Апаратний або комбінований, укріплення, однотонне покриття гель-лаком.'
        },
        {
          id: 'pedicure',
          name: 'Педикюр',
          priceLabel: '700 ₴',
          priceValue: 700,
          durationLabel: '75 хв',
          durationMinutes: 75,
          description: 'Обробка стоп, корекція, покриття. Працюю з проблемними нігтями.'
        },
        {
          id: 'extension',
          name: 'Нарощування',
          priceLabel: '850 ₴',
          priceValue: 850,
          durationLabel: '120 хв',
          durationMinutes: 120,
          description: 'Гель, квадрат або мигдаль, будь-яка довжина й відтінок.'
        },
        {
          id: 'design',
          name: 'Дизайн',
          priceLabel: '+100 ₴',
          priceValue: 100,
          durationLabel: 'за елемент',
          durationMinutes: null,
          description: 'Від мінімалістичних ліній до ручного розпису. Обговорюємо на місці.'
        },
        {
          id: 'removal',
          name: 'Зняття покриття',
          priceLabel: '150 ₴',
          priceValue: 150,
          durationLabel: '20 хв',
          durationMinutes: 20,
          description: 'Акуратне зняття без пошкодження нігтьової пластини.'
        }
      ],
      schedule: {
        timezone: TIMEZONE,
        horizonDays: HORIZON_DAYS,
        slotStepMinutes: SLOT_STEP_MINUTES,
        weekdays: weekSchedule('10:00', '21:00', [0])
      }
    },
    'brows.html': {
      key: 'brows.html',
      title: 'Lash & Brow Atelier',
      defaultServiceId: 'brows',
      services: [
        {
          id: 'brows',
          name: 'Брови',
          priceLabel: '450 ₴',
          priceValue: 450,
          durationLabel: '45 хв',
          durationMinutes: 45,
          description: 'Корекція форми за будовою обличчя, фарбування, видалення зайвого. Підбираю форму під вас, а не за шаблоном.'
        },
        {
          id: 'lamination',
          name: 'Ламінування',
          priceLabel: '650 ₴',
          priceValue: 650,
          durationLabel: '60 хв',
          durationMinutes: 60,
          description: 'Брови й вії, які виглядають доглянутими без щоденного макіяжу. Тримається 4–6 тижнів, укладка — мінімальна.'
        },
        {
          id: 'lashes',
          name: 'Нарощування вій',
          priceLabel: '800 ₴',
          priceValue: 800,
          durationLabel: '120 хв',
          durationMinutes: 120,
          description: 'Класика, 2D або об\u2019єм — підбираємо разом. Натуральний вигин, акуратна робота, корекція через 3 тижні.'
        }
      ],
      schedule: {
        timezone: TIMEZONE,
        horizonDays: HORIZON_DAYS,
        slotStepMinutes: SLOT_STEP_MINUTES,
        weekdays: weekSchedule('09:00', '20:00', [0])
      }
    },
    'barber.html': {
      key: 'barber.html',
      title: 'NOIR Barbershop',
      defaultServiceId: 'haircut',
      services: [
        {
          id: 'haircut',
          name: 'Стрижка',
          priceLabel: '500 ₴',
          priceValue: 500,
          durationLabel: '45 хв',
          durationMinutes: 45,
          description: 'Машинка, ножиці, укладка. Форма під тип обличчя й характер волосся.'
        },
        {
          id: 'shave',
          name: 'Гоління',
          priceLabel: '450 ₴',
          priceValue: 450,
          durationLabel: '40 хв',
          durationMinutes: 40,
          description: 'Небезпечна бритва, гарячий рушник, догляд після. Окремий ритуал.'
        },
        {
          id: 'beard',
          name: 'Борода',
          priceLabel: '400 ₴',
          priceValue: 400,
          durationLabel: '35 хв',
          durationMinutes: 35,
          description: 'Форма, контур, триммер і бритва. Плюс олія й рекомендації по догляду.'
        },
        {
          id: 'haircut-beard',
          name: 'Стрижка + борода',
          priceLabel: '700 ₴',
          priceValue: 700,
          durationLabel: '60 хв',
          durationMinutes: 60,
          description: 'Повний образ за один візит. Найпопулярніший варіант.'
        },
        {
          id: 'grey-camo',
          name: 'Камуфляж сивини',
          priceLabel: '600 ₴',
          priceValue: 600,
          durationLabel: '50 хв',
          durationMinutes: 50,
          description: 'Природний тон без різкого контрасту. Тримається 3–4 тижні.'
        }
      ],
      schedule: {
        timezone: TIMEZONE,
        horizonDays: HORIZON_DAYS,
        slotStepMinutes: SLOT_STEP_MINUTES,
        weekdays: Object.assign(weekSchedule('10:00', '21:00', []), { '0': { open: '11:00', close: '18:00' } })
      }
    }
  };

  var ALIASES = {
    '': 'index.html',
    '/': 'index.html',
    'index': 'index.html',
    'index.html': 'index.html',
    'index3': 'index3.html',
    'index3.html': 'index3.html',
    'nails.html': 'index3.html',
    'brows': 'brows.html',
    'brows.html': 'brows.html',
    'barber': 'barber.html',
    'barber.html': 'barber.html'
  };

  var LEGACY_SERVICE_ALIASES = {
    'чистка / догляд': 'cleansing',
    'манікюр / педикюр': 'manicure',
    'брови / вії': 'brows',
    'стрижка / борода': 'haircut'
  };

  function resolveSiteKey(value) {
    if (value === null || value === undefined) return 'index.html';
    var raw = String(value).trim();
    if (!raw) return 'index.html';
    var pathname = raw;
    try {
      if (/^https?:\/\//i.test(raw)) pathname = new URL(raw).pathname;
    } catch (err) {
      pathname = raw;
    }
    pathname = pathname.split(/[?#]/)[0];
    var parts = pathname.split('/').filter(Boolean);
    var base = parts.length ? parts[parts.length - 1] : '';
    var key = ALIASES[base.toLowerCase()];
    if (!key) key = ALIASES[raw.toLowerCase()];
    return key || null;
  }

  function getSite(siteKey) {
    var key = resolveSiteKey(siteKey);
    return key ? SITES[key] : null;
  }

  function getService(siteKey, serviceId) {
    var site = getSite(siteKey);
    if (!site) return null;
    var id = String(serviceId === null || serviceId === undefined ? '' : serviceId);
    for (var i = 0; i < site.services.length; i += 1) {
      if (site.services[i].id === id) return site.services[i];
    }
    return null;
  }

  function getDefaultService(siteKey) {
    var site = getSite(siteKey);
    if (!site) return null;
    return getService(siteKey, site.defaultServiceId) || site.services[0] || null;
  }

  function findServiceByName(siteKey, name) {
    var site = getSite(siteKey);
    if (!site) return null;
    var needle = String(name === null || name === undefined ? '' : name).replace(/\s+/g, ' ').trim().toLowerCase();
    if (!needle) return null;
    if (LEGACY_SERVICE_ALIASES[needle]) return getService(siteKey, LEGACY_SERVICE_ALIASES[needle]);
    for (var i = 0; i < site.services.length; i += 1) {
      if (site.services[i].name.toLowerCase() === needle || site.services[i].id === needle) return site.services[i];
    }
    return null;
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function isValidDateStr(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
    var parts = value.split('-').map(Number);
    var d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    return d.getUTCFullYear() === parts[0] && d.getUTCMonth() === parts[1] - 1 && d.getUTCDate() === parts[2];
  }

  function isValidMonthStr(value) {
    if (!/^\d{4}-\d{2}$/.test(String(value || ''))) return false;
    var parts = value.split('-').map(Number);
    return parts[0] >= 2000 && parts[0] <= 2100 && parts[1] >= 1 && parts[1] <= 12;
  }

  function parseDate(dateStr) {
    var parts = String(dateStr).split('-').map(Number);
    return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  }

  function dateToStr(d) {
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }

  function addDays(dateStr, days) {
    var d = parseDate(dateStr);
    d.setUTCDate(d.getUTCDate() + days);
    return dateToStr(d);
  }

  function daysInMonth(year, month) {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
  }

  function monthOf(dateStr) {
    return String(dateStr).slice(0, 7);
  }

  function addMonths(monthStr, delta) {
    var parts = monthStr.split('-').map(Number);
    var d = new Date(Date.UTC(parts[0], parts[1] - 1 + delta, 1));
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1);
  }

  function weekdayOf(dateStr) {
    return parseDate(dateStr).getUTCDay();
  }

  function timeToMinutes(value) {
    var match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value || ''));
    if (!match) return null;
    return Number(match[1]) * 60 + Number(match[2]);
  }

  function minutesToTime(total) {
    return pad2(Math.floor(total / 60)) + ':' + pad2(total % 60);
  }

  function getNowInTimeZone(timeZone) {
    var tz = timeZone || TIMEZONE;
    var now = new Date();
    try {
      var parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
      }).formatToParts(now).reduce(function (acc, part) {
        acc[part.type] = part.value;
        return acc;
      }, {});
      var hour = parts.hour === '24' ? '00' : parts.hour;
      return {
        date: parts.year + '-' + parts.month + '-' + parts.day,
        minutes: Number(hour) * 60 + Number(parts.minute)
      };
    } catch (err) {
      return {
        date: dateToStr(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()))),
        minutes: now.getHours() * 60 + now.getMinutes()
      };
    }
  }

  function formatDateLong(dateStr) {
    if (!isValidDateStr(dateStr)) return '';
    var parts = dateStr.split('-').map(Number);
    return parts[2] + ' ' + MONTHS_GENITIVE[parts[1] - 1] + ' ' + parts[0];
  }

  function formatDateFull(dateStr) {
    if (!isValidDateStr(dateStr)) return '';
    return WEEKDAYS_LONG[weekdayOf(dateStr)] + ', ' + formatDateLong(dateStr);
  }

  function formatDateFullCap(dateStr) {
    var value = formatDateFull(dateStr);
    return value ? value.charAt(0).toUpperCase() + value.slice(1) : '';
  }

  function formatDateShort(dateStr) {
    if (!isValidDateStr(dateStr)) return '';
    var parts = dateStr.split('-');
    return parts[2] + '.' + parts[1];
  }

  function formatMonthLabel(monthStr) {
    if (!isValidMonthStr(monthStr)) return '';
    var parts = monthStr.split('-').map(Number);
    return MONTHS_NOMINATIVE[parts[1] - 1] + ' ' + parts[0];
  }

  function formatSlot(dateStr, time, endTime) {
    var base = formatDateLong(dateStr) + ', ' + time;
    return endTime ? base + '–' + endTime : base;
  }

  function serviceDuration(service) {
    if (service && typeof service.durationMinutes === 'number' && service.durationMinutes > 0) {
      return service.durationMinutes;
    }
    // Для послуг без фіксованої тривалості (напр. «Дизайн — за елемент») резервуємо
    // мінімальний крок сітки, щоб не вигадувати тривалість процедури.
    return SLOT_STEP_MINUTES;
  }

  function overlap(aStart, aEnd, bStart, bEnd) {
    return aStart < bEnd && aEnd > bStart;
  }

  function normalizeBookings(bookings) {
    if (!Array.isArray(bookings)) return [];
    return bookings.map(function (b) {
      if (!b) return null;
      var start = typeof b.start === 'number' ? b.start : timeToMinutes(b.start);
      var end = typeof b.end === 'number' ? b.end : timeToMinutes(b.end);
      if (start === null || end === null || end <= start) return null;
      return { start: start, end: end };
    }).filter(Boolean);
  }

  function buildSlots(site, service, weekday, bookings, options) {
    var day = site.schedule.weekdays[String(weekday)];
    if (!day) return [];
    var open = timeToMinutes(day.open);
    var close = timeToMinutes(day.close);
    if (open === null || close === null || close <= open) return [];
    var duration = serviceDuration(service);
    var step = site.schedule.slotStepMinutes || SLOT_STEP_MINUTES;
    var booked = normalizeBookings(bookings);
    var isToday = !!(options && options.isToday);
    var nowMinutes = options && typeof options.nowMinutes === 'number' ? options.nowMinutes : -1;
    var slots = [];
    for (var start = open; start + duration <= close; start += step) {
      var end = start + duration;
      var available = true;
      var reason = '';
      if (isToday && start <= nowMinutes) {
        available = false;
        reason = 'past';
      }
      if (available && booked.some(function (b) { return overlap(start, end, b.start, b.end); })) {
        available = false;
        reason = 'busy';
      }
      slots.push({
        time: minutesToTime(start),
        end: minutesToTime(end),
        available: available,
        reason: reason
      });
    }
    return slots;
  }

  function dateBounds(site, today) {
    return {
      today: today,
      maxDate: addDays(today, site.schedule.horizonDays),
      minMonth: monthOf(today),
      maxMonth: monthOf(addDays(today, site.schedule.horizonDays))
    };
  }

  function getDayAvailability(siteKey, serviceId, dateStr, bookings, nowInput) {
    var site = getSite(siteKey);
    if (!site) return null;
    var service = getService(siteKey, serviceId);
    if (!service) return null;
    if (!isValidDateStr(dateStr)) return null;

    var now = nowInput || getNowInTimeZone(site.schedule.timezone);
    var bounds = dateBounds(site, now.date);
    var weekday = weekdayOf(dateStr);
    var dayConfig = site.schedule.weekdays[String(weekday)];

    if (dateStr < bounds.today) {
      return { date: dateStr, weekday: weekday, status: 'past', availableCount: 0, slots: [] };
    }
    if (dateStr > bounds.maxDate) {
      return { date: dateStr, weekday: weekday, status: 'beyond', availableCount: 0, slots: [] };
    }
    if (!dayConfig) {
      return { date: dateStr, weekday: weekday, status: 'closed', availableCount: 0, slots: [] };
    }

    var slots = buildSlots(site, service, weekday, bookings, {
      isToday: dateStr === bounds.today,
      nowMinutes: now.minutes
    });
    var availableCount = slots.filter(function (s) { return s.available; }).length;
    return {
      date: dateStr,
      weekday: weekday,
      status: availableCount > 0 ? 'available' : 'full',
      availableCount: availableCount,
      slots: slots
    };
  }

  function isSlotOffered(siteKey, serviceId, dateStr, time, nowInput) {
    var site = getSite(siteKey);
    if (!site) return { ok: false, error: 'unknown_site' };
    var service = getService(siteKey, serviceId);
    if (!service) return { ok: false, error: 'unknown_service' };
    if (!isValidDateStr(dateStr) || timeToMinutes(time) === null) return { ok: false, error: 'invalid' };
    var now = nowInput || getNowInTimeZone(site.schedule.timezone);
    var bounds = dateBounds(site, now.date);
    if (dateStr < bounds.today) return { ok: false, error: 'past' };
    if (dateStr > bounds.maxDate) return { ok: false, error: 'beyond' };
    var weekday = weekdayOf(dateStr);
    var dayConfig = site.schedule.weekdays[String(weekday)];
    if (!dayConfig) return { ok: false, error: 'closed' };
    var slots = buildSlots(site, service, weekday, [], {
      isToday: dateStr === bounds.today,
      nowMinutes: now.minutes
    });
    for (var i = 0; i < slots.length; i += 1) {
      if (slots[i].time === time && slots[i].available) {
        return {
          ok: true,
          time: slots[i].time,
          end: slots[i].end,
          startMinutes: timeToMinutes(slots[i].time),
          endMinutes: timeToMinutes(slots[i].end),
          durationMinutes: serviceDuration(service),
          service: service
        };
      }
    }
    return { ok: false, error: 'unavailable' };
  }

  function getMonthAvailability(siteKey, serviceId, monthStr, bookingsByDate, nowInput) {
    var site = getSite(siteKey);
    if (!site) return null;
    var service = getService(siteKey, serviceId);
    if (!service) return null;
    if (!isValidMonthStr(monthStr)) return null;
    var now = nowInput || getNowInTimeZone(site.schedule.timezone);
    var bounds = dateBounds(site, now.date);
    var parts = monthStr.split('-').map(Number);
    var total = daysInMonth(parts[0], parts[1]);
    var days = [];
    for (var day = 1; day <= total; day += 1) {
      var dateStr = monthStr + '-' + pad2(day);
      var bookings = bookingsByDate && bookingsByDate[dateStr] ? bookingsByDate[dateStr] : [];
      var info = getDayAvailability(siteKey, serviceId, dateStr, bookings, now);
      days.push({
        date: dateStr,
        weekday: info.weekday,
        status: info.status,
        availableCount: info.availableCount
      });
    }
    return {
      month: monthStr,
      days: days,
      bounds: bounds,
      timezone: site.schedule.timezone
    };
  }

  function normalizeUkrPhoneDigits(value) {
    var raw = String(value === null || value === undefined ? '' : value).trim();
    var digits = raw.replace(/\D/g, '');
    if (!digits) return '';
    var compact = raw.replace(/[\s\-().]/g, '');
    var hasPlus = compact.charAt(0) === '+';
    // Вставка повного номера: +380XXXXXXXXX / 380XXXXXXXXX / 80XXXXXXXXX
    if (hasPlus && digits.indexOf('380') === 0) {
      digits = digits.slice(3);
    } else if (!hasPlus && digits.indexOf('380') === 0 && digits.length > 11) {
      digits = digits.slice(3);
    } else if (!hasPlus && digits.indexOf('80') === 0 && digits.length > 10) {
      digits = digits.slice(2);
    }
    // Національний формат 0XXXXXXXXX → відкидаємо провідний 0 (у т.ч. під час набору).
    if (digits.charAt(0) === '0') digits = digits.slice(1);
    return digits.slice(0, 9);
  }

  function formatUkrPhone(value) {
    var digits = normalizeUkrPhoneDigits(value);
    if (!digits) return '';
    var out = '+380';
    if (digits.length > 0) out += ' ' + digits.slice(0, 2);
    if (digits.length > 2) out += ' ' + digits.slice(2, 5);
    if (digits.length > 5) out += ' ' + digits.slice(5, 7);
    if (digits.length > 7) out += ' ' + digits.slice(7, 9);
    return out;
  }

  function isValidUkrPhone(value) {
    var raw = String(value === null || value === undefined ? '' : value).trim();
    var all = raw.replace(/\D/g, '');
    if (!all) return false;
    var hasPlus = raw.replace(/[\s\-().]/g, '').charAt(0) === '+';
    if (hasPlus) {
      if (all.indexOf('380') !== 0) return false;
      all = all.slice(3);
    } else if (all.indexOf('380') === 0) {
      if (all.length !== 12) return false;
      all = all.slice(3);
    } else if (all.indexOf('80') === 0) {
      if (all.length !== 11) return false;
      all = all.slice(2);
    } else if (all.charAt(0) === '0') {
      if (all.length !== 10) return false;
      all = all.slice(1);
    }
    return /^[3-9]\d{8}$/.test(all);
  }

  function normalizeTelegram(value) {
    var text = String(value === null || value === undefined ? '' : value).trim();
    if (!text) return '';
    text = text.replace(/^@+/, '');
    return text ? '@' + text : '';
  }

  function isValidTelegram(value) {
    var raw = String(value === null || value === undefined ? '' : value).trim();
    if (!raw) return true;
    var normalized = normalizeTelegram(raw);
    return /^@[A-Za-z][A-Za-z0-9_]{4,31}$/.test(normalized);
  }

  return {
    TIMEZONE: TIMEZONE,
    SLOT_STEP_MINUTES: SLOT_STEP_MINUTES,
    HORIZON_DAYS: HORIZON_DAYS,
    SITES: SITES,
    WEEKDAYS_SHORT: WEEKDAYS_SHORT,
    WEEKDAYS_LONG: WEEKDAYS_LONG,
    CALENDAR_WEEKDAYS: CALENDAR_WEEKDAYS,
    MONTHS_NOMINATIVE: MONTHS_NOMINATIVE,
    MONTHS_GENITIVE: MONTHS_GENITIVE,
    resolveSiteKey: resolveSiteKey,
    getSite: getSite,
    getService: getService,
    getDefaultService: getDefaultService,
    findServiceByName: findServiceByName,
    isValidDateStr: isValidDateStr,
    isValidMonthStr: isValidMonthStr,
    parseDate: parseDate,
    dateToStr: dateToStr,
    addDays: addDays,
    daysInMonth: daysInMonth,
    monthOf: monthOf,
    addMonths: addMonths,
    weekdayOf: weekdayOf,
    timeToMinutes: timeToMinutes,
    minutesToTime: minutesToTime,
    getNowInTimeZone: getNowInTimeZone,
    formatDateLong: formatDateLong,
    formatDateFull: formatDateFull,
    formatDateFullCap: formatDateFullCap,
    formatDateShort: formatDateShort,
    formatMonthLabel: formatMonthLabel,
    formatSlot: formatSlot,
    serviceDuration: serviceDuration,
    overlap: overlap,
    buildSlots: buildSlots,
    dateBounds: dateBounds,
    getDayAvailability: getDayAvailability,
    isSlotOffered: isSlotOffered,
    getMonthAvailability: getMonthAvailability,
    normalizeUkrPhoneDigits: normalizeUkrPhoneDigits,
    formatUkrPhone: formatUkrPhone,
    isValidUkrPhone: isValidUkrPhone,
    normalizeTelegram: normalizeTelegram,
    isValidTelegram: isValidTelegram
  };
});
