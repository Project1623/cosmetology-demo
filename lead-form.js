/* Онлайн-запис: 3-крокова модальна форма (послуга → дата/час → контакти) + серверна доступність.
   Дані послуг і графіка — booking-data.js. Доступність і бронювання — /api/availability та /api/send-lead. */
(function () {
  'use strict';

  var BD = window.BookingData;
  var bookBtn = document.getElementById('bookBtn');
  if (!BD || !bookBtn) return;

  var siteKey = BD.resolveSiteKey(window.location.pathname);
  var site = siteKey ? BD.getSite(siteKey) : null;
  if (!site) return;

  var TG = document.body.dataset.tg || 'cutzyvibe';
  var telegramUrl = 'https://t.me/' + TG;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var REQUEST_TIMEOUT_MS = 15000;
  var FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

  // Пороги для повідомлення про доступність обраного дня (реальна кількість вільних годин із сервера):
  //   >= MANY_MIN_FREE_SLOTS — «багато вільного часу»;
  //   1 .. MANY_MIN_FREE_SLOTS - 1 — «залишилося декілька віконець»;
  //   0 — «вільного часу немає».
  var AVAILABILITY_THRESHOLDS = {
    MANY_MIN_FREE_SLOTS: 6
  };
  var QUICK_DATES_LIMIT = 7; // максимум днів у панелі швидкого вибору дат

  /* ---------- Тема зі змінних поточної сторінки ---------- */
  function cssVar(styles, name, fallback) {
    return (styles.getPropertyValue(name) || '').trim() || fallback;
  }

  function rgba(hex, alpha) {
    var match = /^#?([a-f\d]{3}|[a-f\d]{6})$/i.exec(String(hex).trim());
    if (!match) return 'rgba(128, 128, 128, ' + alpha + ')';
    var value = match[1];
    if (value.length === 3) {
      value = value[0] + value[0] + value[1] + value[1] + value[2] + value[2];
    }
    var number = parseInt(value, 16);
    return 'rgba(' + ((number >> 16) & 255) + ', ' + ((number >> 8) & 255) + ', ' + (number & 255) + ', ' + alpha + ')';
  }

  var rootStyles = getComputedStyle(document.documentElement);
  var isDark = !cssVar(rootStyles, '--paper', '') && !!cssVar(rootStyles, '--cream', '');
  var theme;

  if (isDark) {
    var copper = cssVar(rootStyles, '--copper', '#BE7A44');
    theme = {
      surface: cssVar(rootStyles, '--panel-2', '#17171A'),
      surface2: cssVar(rootStyles, '--panel', '#121214'),
      ink: cssVar(rootStyles, '--cream', '#EDE6DC'),
      muted: cssVar(rootStyles, '--muted', '#9A948B'),
      line: cssVar(rootStyles, '--line', 'rgba(237, 230, 220, 0.13)'),
      accent: copper,
      onAccent: '#140D08',
      btnBg: copper,
      btnInk: '#140D08',
      hoverBg: cssVar(rootStyles, '--copper-l', '#D9A277'),
      hoverInk: '#140D08',
      radius: '0px',
      fieldRadius: '0px',
      btnRadius: '0px',
      overlay: 'rgba(0, 0, 0, 0.72)',
      error: '#E08A74',
      success: '#9CC7A0',
      warn: '#E3B36A',
      warnBg: 'rgba(227, 179, 106, 0.14)'
    };
  } else {
    var accent = cssVar(rootStyles, '--rose-d', '') || cssVar(rootStyles, '--bronze', '#A87F58');
    theme = {
      surface: cssVar(rootStyles, '--paper', '#FFFDFA'),
      surface2: cssVar(rootStyles, '--bg', '#F6F5F1'),
      ink: cssVar(rootStyles, '--ink', '#1A1614'),
      muted: cssVar(rootStyles, '--muted', '#7B8078'),
      line: cssVar(rootStyles, '--line', 'rgba(26, 22, 20, 0.12)'),
      accent: accent,
      onAccent: '#FFFFFF',
      btnBg: cssVar(rootStyles, '--ink', '#1A1614'),
      btnInk: cssVar(rootStyles, '--paper', '#FFFDFA'),
      hoverBg: accent,
      hoverInk: '#FFFFFF',
      radius: '22px',
      fieldRadius: '12px',
      btnRadius: '100px',
      overlay: 'rgba(18, 14, 12, 0.48)',
      error: '#B4493A',
      success: '#3F6A4C',
      warn: '#9A6B24',
      warnBg: 'rgba(154, 107, 36, 0.12)'
    };
  }

  var displayFont = getComputedStyle(document.querySelector('h2') || document.body).fontFamily;
  var bodyFont = getComputedStyle(document.body).fontFamily;

  /* ---------- Розмітка модалки ---------- */
  var overlay = document.createElement('div');
  overlay.className = 'lf-overlay';
  overlay.hidden = true;
  overlay.innerHTML = [
    '<div class="lf-dialog" role="dialog" aria-modal="true" aria-labelledby="lf-title" aria-describedby="lf-desc" tabindex="-1" data-lead-dialog>',
      '<button class="lf-close" type="button" aria-label="Закрити форму" data-lead-close>&times;</button>',
      '<div class="lf-form-view" data-lead-form-view>',
        '<div class="lf-head">',
          '<div class="lf-eyebrow">Онлайн-запис</div>',
          '<h2 class="lf-title" id="lf-title">Запишіться на процедуру</h2>',
          '<p class="lf-desc" id="lf-desc">Оберіть послугу, дату й час — майстер зв’яжеться з вами, щоб підтвердити візит.</p>',
          '<ol class="lf-progress" aria-label="Етапи запису" data-lead-progress>',
            '<li class="lf-progress-item" data-progress="1"><span class="lf-progress-track"><span class="lf-progress-fill"></span></span><span class="lf-progress-text"><span class="lf-progress-num">1</span><span class="lf-progress-label">Послуга</span></span></li>',
            '<li class="lf-progress-item" data-progress="2"><span class="lf-progress-track"><span class="lf-progress-fill"></span></span><span class="lf-progress-text"><span class="lf-progress-num">2</span><span class="lf-progress-label">Дата та час</span></span></li>',
            '<li class="lf-progress-item" data-progress="3"><span class="lf-progress-track"><span class="lf-progress-fill"></span></span><span class="lf-progress-text"><span class="lf-progress-num">3</span><span class="lf-progress-label">Контакти</span></span></li>',
          '</ol>',
        '</div>',
        '<form class="lf-form" data-lead-form novalidate>',
          '<div class="lf-body" data-lead-body>',
            '<section class="lf-step" data-step="1" data-lead-step="1" aria-labelledby="lf-step1-title">',
              '<div class="lf-step-head">',
                '<span class="lf-step-kicker">Крок 1 з 3</span>',
                '<h3 class="lf-step-title" id="lf-step1-title" tabindex="-1">Оберіть послугу</h3>',
                '<p class="lf-step-hint">Ціна й тривалість фіксовані — без «від» і сюрпризів у кінці.</p>',
              '</div>',
              '<div class="lf-services" role="radiogroup" aria-labelledby="lf-step1-title" data-lead-services></div>',
              '<p class="lf-field-error" data-lead-error="service" role="alert" hidden></p>',
            '</section>',
            '<section class="lf-step" data-step="2" data-lead-step="2" aria-labelledby="lf-step2-title" hidden>',
              '<div class="lf-step-head">',
                '<span class="lf-step-kicker">Крок 2 з 3</span>',
                '<h3 class="lf-step-title" id="lf-step2-title" tabindex="-1">Дата та час</h3>',
                '<p class="lf-step-hint">Виберіть день у календарі — вільні години підвантажаться автоматично.</p>',
              '</div>',
              '<div class="lf-picked">',
                '<div class="lf-picked-info">Послуга: <strong data-lead-picked-service></strong></div>',
                '<button class="lf-link-btn" type="button" data-lead-edit-service>Змінити</button>',
              '</div>',
              '<div class="lf-calendar">',
                '<div class="lf-quick" data-lead-quick-wrap>',
                  '<div class="lf-quick-head"><span class="lf-quick-title">Найближчі дати</span><span class="lf-quick-sub">швидкий вибір</span></div>',
                  '<div class="lf-quick-list" data-lead-quick role="group" aria-label="Найближчі дати для запису"></div>',
                '</div>',
                '<div class="lf-cal-head">',
                  '<button class="lf-cal-nav" type="button" data-lead-prev-month aria-label="Попередній місяць"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>',
                  '<div class="lf-cal-month" data-lead-month aria-live="polite"></div>',
                  '<button class="lf-cal-nav" type="button" data-lead-next-month aria-label="Наступний місяць"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button>',
                '</div>',
                '<div class="lf-cal-weekdays" aria-hidden="true"><span>Пн</span><span>Вт</span><span>Ср</span><span>Чт</span><span>Пт</span><span>Сб</span><span>Нд</span></div>',
                '<div class="lf-cal-grid" data-lead-calendar role="group" aria-label="Дні місяця"></div>',
                '<div class="lf-cal-state" data-lead-cal-state role="status" aria-live="polite"></div>',
                '<div class="lf-cal-legend" aria-hidden="true"><span><i class="lf-dot lf-dot-free"></i>є вільні години</span><span><i class="lf-dot lf-dot-busy"></i>немає місць / вихідний</span><span><i class="lf-dot lf-dot-selected"></i>обраний день</span></div>',
              '</div>',
              '<div class="lf-times" data-lead-times hidden>',
                '<div class="lf-times-head"><span class="lf-times-title">Вільний час</span><span class="lf-times-date" data-lead-times-date></span></div>',
                '<div class="lf-times-msg" data-lead-times-msg role="status" aria-live="polite" hidden></div>',
                '<div class="lf-avail" data-lead-avail role="status" aria-live="polite" hidden></div>',
                '<div class="lf-slots" data-lead-slots role="group" aria-label="Вільний час"></div>',
              '</div>',
              '<p class="lf-field-error" data-lead-error="slot" role="alert" hidden></p>',
            '</section>',
            '<section class="lf-step" data-step="3" data-lead-step="3" aria-labelledby="lf-step3-title" hidden>',
              '<div class="lf-step-head">',
                '<span class="lf-step-kicker">Крок 3 з 3</span>',
                '<h3 class="lf-step-title" id="lf-step3-title" tabindex="-1">Контакти</h3>',
                '<p class="lf-step-hint">Майстер зателефонує або напише в Telegram, щоб підтвердити візит.</p>',
              '</div>',
              '<div class="lf-order" data-lead-order aria-label="Підсумок замовлення"></div>',
              '<div class="lf-fields">',
                '<div class="lf-field">',
                  '<label for="lf-name">Ім’я</label>',
                  '<input id="lf-name" name="name" type="text" autocomplete="name" autocapitalize="words" enterkeyhint="next" placeholder="Наприклад, Анна" maxlength="120" required aria-describedby="lf-name-error">',
                  '<p class="lf-field-error" id="lf-name-error" data-lead-error="name" role="alert" hidden></p>',
                '</div>',
                '<div class="lf-field">',
                  '<label for="lf-phone">Телефон</label>',
                  '<input id="lf-phone" name="contact" type="tel" inputmode="numeric" autocomplete="tel" autocapitalize="off" enterkeyhint="next" placeholder="+380 XX XXX XX XX" maxlength="19" required aria-describedby="lf-phone-hint lf-phone-error">',
                  '<p class="lf-field-hint" id="lf-phone-hint">Потрібен для підтвердження запису</p>',
                  '<p class="lf-field-error" id="lf-phone-error" data-lead-error="phone" role="alert" hidden></p>',
                '</div>',
                '<div class="lf-field">',
                  '<label for="lf-telegram">Telegram <span>необов’язково</span></label>',
                  '<input id="lf-telegram" name="telegram" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="next" placeholder="@username" maxlength="40" aria-describedby="lf-telegram-error">',
                  '<p class="lf-field-error" id="lf-telegram-error" data-lead-error="telegram" role="alert" hidden></p>',
                '</div>',
                '<div class="lf-field lf-field-message">',
                  '<label for="lf-message">Коментар <span>необов’язково</span></label>',
                  '<textarea id="lf-message" name="message" rows="1" enterkeyhint="next" placeholder="Додаткові побажання (необов’язково)" maxlength="800" aria-describedby="lf-message-error"></textarea>',
                  '<p class="lf-field-error" id="lf-message-error" data-lead-error="message" role="alert" hidden></p>',
                '</div>',
              '</div>',
              '<label class="lf-consent" for="lf-consent">',
                '<input id="lf-consent" type="checkbox" data-lead-consent aria-describedby="lf-consent-error">',
                '<span class="lf-consent-text">Погоджуюся на обробку персональних даних відповідно до <a href="privacy.html" target="_blank" rel="noopener">політики конфіденційності</a>.</span>',
              '</label>',
              '<p class="lf-field-error" id="lf-consent-error" data-lead-error="consent" role="alert" hidden></p>',
              '<div class="lf-hp" aria-hidden="true"><label for="lf-website">Website</label><input id="lf-website" name="website" type="text" tabindex="-1" autocomplete="off" data-lead-website></div>',
              '<div class="lf-status" data-lead-status role="alert" tabindex="-1" hidden></div>',
            '</section>',
          '</div>',
          '<div class="lf-footer" data-lead-footer>',
            '<p class="lf-footer-hint" data-lead-hint></p>',
            '<div class="lf-footer-actions">',
              '<button class="lf-btn lf-btn-ghost" type="button" data-lead-back hidden>Назад</button>',
              '<button class="lf-btn lf-btn-primary" type="submit" data-lead-next>Продовжити</button>',
            '</div>',
          '</div>',
        '</form>',
      '</div>',
      '<div class="lf-success" data-lead-success hidden>',
        '<div class="lf-success-icon" aria-hidden="true">',
          '<span class="lf-success-ring"></span>',
          '<span class="lf-success-badge"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path class="lf-success-check" d="M20 6 9 17l-5-5"/></svg></span>',
        '</div>',
        '<div class="lf-eyebrow">Заявку прийнято</div>',
        '<h2 class="lf-title" id="lf-success-title" tabindex="-1">Ви успішно записані!</h2>',
        '<p class="lf-desc lf-success-sub">Вашу заявку отримано. Майстер зв’яжеться з вами для підтвердження деталей.</p>',
        '<div class="lf-success-card" data-lead-success-order aria-label="Деталі запису"></div>',
        '<p class="lf-success-note">Зверніть увагу: запис ще очікує підтвердження майстром. Якщо плани зміняться — напишіть у Telegram, і ми підберемо інший час.</p>',
        '<div class="lf-success-actions">',
          '<a class="lf-btn lf-btn-primary lf-btn-tg" data-lead-success-telegram href="' + telegramUrl + '" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg><span>Написати майстру в Telegram</span></a>',
          '<button class="lf-btn lf-btn-ghost" type="button" data-lead-success-close>Закрити</button>',
        '</div>',
      '</div>',
    '</div>'
  ].join('');

  overlay.style.setProperty('--lf-surface', theme.surface);
  overlay.style.setProperty('--lf-surface-2', theme.surface2);
  overlay.style.setProperty('--lf-ink', theme.ink);
  overlay.style.setProperty('--lf-muted', theme.muted);
  overlay.style.setProperty('--lf-line', theme.line);
  overlay.style.setProperty('--lf-accent', theme.accent);
  overlay.style.setProperty('--lf-on-accent', theme.onAccent);
  overlay.style.setProperty('--lf-accent-soft', rgba(theme.accent, isDark ? 0.16 : 0.1));
  overlay.style.setProperty('--lf-radius', theme.radius);
  overlay.style.setProperty('--lf-field-radius', theme.fieldRadius);
  overlay.style.setProperty('--lf-btn-radius', theme.btnRadius);
  overlay.style.setProperty('--lf-display', displayFont);
  overlay.style.setProperty('--lf-body', bodyFont);
  overlay.style.setProperty('--lf-overlay-bg', theme.overlay);
  overlay.style.setProperty('--lf-ring', rgba(theme.accent, isDark ? 0.32 : 0.18));
  overlay.style.setProperty('--lf-error', theme.error);
  overlay.style.setProperty('--lf-error-bg', rgba(theme.error, 0.1));
  overlay.style.setProperty('--lf-success', theme.success);
  overlay.style.setProperty('--lf-success-bg', rgba(theme.success, 0.12));
  overlay.style.setProperty('--lf-warn', theme.warn);
  overlay.style.setProperty('--lf-warn-bg', theme.warnBg);
  overlay.style.setProperty('--lf-btn-bg', theme.btnBg);
  overlay.style.setProperty('--lf-btn-ink', theme.btnInk);
  overlay.style.setProperty('--lf-btn-hover-bg', theme.hoverBg);
  overlay.style.setProperty('--lf-btn-hover-ink', theme.hoverInk);

  document.body.appendChild(overlay);

  /* ---------- Посилання на DOM ---------- */
  function q(selector) { return overlay.querySelector(selector); }
  var dialog = q('[data-lead-dialog]');
  var formView = q('[data-lead-form-view]');
  var successView = q('[data-lead-success]');
  var form = q('[data-lead-form]');
  var bodyEl = q('[data-lead-body]');
  var closeBtn = q('[data-lead-close]');
  var backBtn = q('[data-lead-back]');
  var nextBtn = q('[data-lead-next]');
  var hintEl = q('[data-lead-hint]');
  var progressItems = Array.prototype.slice.call(overlay.querySelectorAll('[data-progress]'));
  var steps = [
    overlay.querySelector('[data-lead-step="1"]'),
    overlay.querySelector('[data-lead-step="2"]'),
    overlay.querySelector('[data-lead-step="3"]')
  ];
  var servicesEl = q('[data-lead-services]');
  var pickedServiceEl = q('[data-lead-picked-service]');
  var quickListEl = q('[data-lead-quick]');
  var monthLabelEl = q('[data-lead-month]');
  var prevMonthBtn = q('[data-lead-prev-month]');
  var nextMonthBtn = q('[data-lead-next-month]');
  var calendarGridEl = q('[data-lead-calendar]');
  var calStateEl = q('[data-lead-cal-state]');
  var timesEl = q('[data-lead-times]');
  var timesDateEl = q('[data-lead-times-date]');
  var timesMsgEl = q('[data-lead-times-msg]');
  var availEl = q('[data-lead-avail]');
  var slotsEl = q('[data-lead-slots]');
  var orderEl = q('[data-lead-order]');
  var statusEl = q('[data-lead-status]');
  var successOrderEl = q('[data-lead-success-order]');
  var successTitle = q('#lf-success-title');
  var successCloseBtn = q('[data-lead-success-close]');
  var nameInput = q('#lf-name');
  var phoneInput = q('#lf-phone');
  var telegramInput = q('#lf-telegram');
  var messageInput = q('#lf-message');
  var consentInput = q('#lf-consent');
  var websiteInput = q('[data-lead-website]');

  var fieldInputs = {
    name: nameInput,
    phone: phoneInput,
    telegram: telegramInput,
    message: messageInput,
    consent: consentInput
  };

  /* ---------- Стан ---------- */
  var state = {
    open: false,
    view: 'form',
    step: 1,
    serviceId: null,
    date: null,
    time: null,
    pendingTime: null,
    month: null,
    calendar: null,
    calendarServiceId: null,
    calendarLoading: false,
    calendarError: '',
    day: null,
    dayServiceId: null,
    dayLoading: false,
    dayError: '',
    timeNotice: '',
    quick: null,
    quickServiceId: null,
    quickLoading: false,
    quickError: '',
    success: null,
    submitting: false,
    form: { name: '', phone: '', telegram: '', message: '', consent: false }
  };

  var monthRid = 0;
  var dayRid = 0;
  var quickRid = 0;
  var closeTimer = null;
  var lastFocus = null;
  var liveValidation = false;

  /* ---------- Дрібні helpers ---------- */
  function escapeHtml(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function normalizeSpaces(value) {
    return String(value === null || value === undefined ? '' : value).replace(/\s+/g, ' ').trim();
  }

  function charLength(value) {
    return Array.from(String(value === null || value === undefined ? '' : value)).length;
  }

  function pluralSlots(n) {
    var m10 = n % 10;
    var m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return 'година';
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'години';
    return 'годин';
  }

  // Тексти та іконки трьох станів доступності дня (визначаються за реальною кількістю вільних годин).
  var AVAILABILITY_INFO = {
    many: {
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8.3 12.4 2.7 2.7 4.9-5.4"/></svg>',
      text: 'На цей день є багато вільних годин для запису'
    },
    limited: {
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5.2l3.2 1.9"/></svg>',
      text: 'Залишилося декілька вільних віконець'
    },
    none: {
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M8 3v4M16 3v4M3.5 10h17M10 13.8l4 4M14 13.8l-4 4"/></svg>',
      text: 'На цей день вільного часу немає. Оберіть іншу дату'
    }
  };

  function availabilityLevel(freeCount) {
    if (freeCount >= AVAILABILITY_THRESHOLDS.MANY_MIN_FREE_SLOTS) return 'many';
    if (freeCount > 0) return 'limited';
    return 'none';
  }

  function ApiError(message, status, code) {
    this.name = 'ApiError';
    this.message = message;
    this.status = status || 0;
    this.code = code || '';
  }
  ApiError.prototype = Object.create(Error.prototype);

  async function fetchJson(url, options) {
    var opts = Object.assign({ headers: { Accept: 'application/json' } }, options || {});
    if (options && options.headers) opts.headers = options.headers;
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller ? window.setTimeout(function () { controller.abort(); }, REQUEST_TIMEOUT_MS) : null;
    if (controller) opts.signal = controller.signal;
    var res;
    try {
      res = await fetch(url, opts);
    } catch (err) {
      throw new ApiError('Не вдалося з’єднатися із сервером. Перевірте інтернет і спробуйте ще раз.', 0, 'NETWORK');
    } finally {
      if (timer) window.clearTimeout(timer);
    }
    var payload = {};
    try { payload = await res.json(); } catch (err) { payload = {}; }
    if (!res.ok) {
      var fallback = res.status === 429
        ? 'Забагато запитів. Спробуйте за хвилину.'
        : 'Сервер тимчасово недоступний. Спробуйте ще раз.';
      throw new ApiError((payload && payload.error) || fallback, res.status, (payload && payload.code) || ('HTTP_' + res.status));
    }
    return payload || {};
  }

  function availabilityUrl(params) {
    var query = ['site=' + encodeURIComponent(siteKey), 'service=' + encodeURIComponent(state.serviceId)];
    Object.keys(params).forEach(function (key) {
      if (params[key] !== null && params[key] !== undefined && params[key] !== '') {
        query.push(key + '=' + encodeURIComponent(params[key]));
      }
    });
    return '/api/availability?' + query.join('&');
  }

  /* ---------- Крок 1: послуги ---------- */
  function buildServices() {
    servicesEl.innerHTML = '';
    site.services.forEach(function (svc) {
      var label = document.createElement('label');
      label.className = 'lf-service-card';
      label.setAttribute('data-service-card', svc.id);
      var input = document.createElement('input');
      input.type = 'radio';
      input.name = 'serviceId';
      input.value = svc.id;
      input.id = 'lf-svc-' + svc.id;
      input.className = 'lf-service-input';
      input.setAttribute('aria-label', svc.name + ', ' + svc.priceLabel + ', ' + svc.durationLabel);
      label.appendChild(input);
      label.insertAdjacentHTML('beforeend',
        '<span class="lf-service-mark" aria-hidden="true"></span>' +
        '<span class="lf-service-body">' +
          '<span class="lf-service-top"><span class="lf-service-name">' + escapeHtml(svc.name) + '</span><span class="lf-service-price">' + escapeHtml(svc.priceLabel) + '</span></span>' +
          '<span class="lf-service-desc">' + escapeHtml(svc.description) + '</span>' +
          '<span class="lf-service-foot"><span class="lf-service-duration"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>' + escapeHtml(svc.durationLabel) + '</span></span>' +
        '</span>');
      servicesEl.appendChild(label);
    });
    syncServiceCards();
  }

  function syncServiceCards() {
    Array.prototype.forEach.call(servicesEl.querySelectorAll('.lf-service-card'), function (card) {
      var input = card.querySelector('input[name="serviceId"]');
      var selected = !!input && input.value === state.serviceId;
      card.classList.toggle('is-selected', selected);
      if (input) input.checked = selected;
    });
  }

  function setServiceError(text) {
    var el = overlay.querySelector('[data-lead-error="service"]');
    if (!el) return;
    el.textContent = text || '';
    el.hidden = !text;
  }

  function setSlotError(text) {
    var el = overlay.querySelector('[data-lead-error="slot"]');
    if (!el) return;
    el.textContent = text || '';
    el.hidden = !text;
  }

  function clearSlotError() { setSlotError(''); }

  /* ---------- Крок 2: календар ---------- */
  function bounds() {
    // Найсвіжіші межі — з даних швидкого вибору дат (вони оновлюються при кожному вході на крок 2).
    if (state.quick && state.quick.bounds && state.quick.bounds.minMonth && state.quick.bounds.maxMonth) {
      return state.quick.bounds;
    }
    if (state.calendar && state.calendar.bounds && state.calendar.bounds.minMonth && state.calendar.bounds.maxMonth) {
      return state.calendar.bounds;
    }
    return BD.dateBounds(site, BD.getNowInTimeZone(site.schedule.timezone).date);
  }

  function firstAvailable(cal) {
    if (!cal || !Array.isArray(cal.days)) return null;
    for (var i = 0; i < cal.days.length; i += 1) {
      if (cal.days[i].status === 'available') return cal.days[i];
    }
    return null;
  }

  function setCalState(kind, text, visible) {
    calStateEl.className = 'lf-cal-state' + (visible ? ' is-visible' : '') + (kind === 'error' ? ' is-error' : '');
    calStateEl.innerHTML = '';
    if (!visible) return;
    if (kind === 'loading') {
      calStateEl.innerHTML = '<span class="lf-spinner" aria-hidden="true"></span><span>' + escapeHtml(text) + '</span>';
      return;
    }
    if (kind === 'error') {
      calStateEl.innerHTML = '<span>' + escapeHtml(text) + '</span>' +
        '<button class="lf-retry" type="button" data-lead-cal-retry>Спробувати ще раз</button>' +
        '<a class="lf-retry" href="' + escapeHtml(telegramUrl) + '" target="_blank" rel="noopener">Написати в Telegram</a>';
      return;
    }
    calStateEl.innerHTML = '<span>' + escapeHtml(text) + '</span>';
  }

  function dayAriaLabel(day) {
    var label = BD.formatDateFullCap(day.date);
    if (day.status === 'available') return label + ' — вільно: ' + day.availableCount + ' ' + pluralSlots(day.availableCount);
    if (day.status === 'full') return label + ' — немає вільних годин';
    if (day.status === 'closed') return label + ' — вихідний';
    if (day.status === 'past') return label + ' — минув';
    if (day.status === 'beyond') return label + ' — онлайн-запис ще не відкрито';
    return label;
  }

  /* ---------- Швидкий вибір найближчих дат ---------- */
  function resetQuick() {
    quickRid += 1;
    state.quick = null;
    state.quickServiceId = null;
    state.quickLoading = false;
    state.quickError = '';
  }

  function renderQuick() {
    var localToday = BD.getNowInTimeZone(site.schedule.timezone).date;
    var boundsToday = bounds().today;
    var today = localToday > boundsToday ? localToday : boundsToday;
    var focusedDate = null;
    if (document.activeElement && quickListEl.contains(document.activeElement)) {
      focusedDate = document.activeElement.getAttribute('data-quick-date');
    }

    if (state.quickLoading && !state.quick) {
      quickListEl.className = 'lf-quick-list is-loading';
      quickListEl.innerHTML = '<span class="lf-quick-state"><span class="lf-spinner" aria-hidden="true"></span><span>Завантажую найближчі дати…</span></span>';
      return;
    }
    if (state.quickError && !state.quick) {
      quickListEl.className = 'lf-quick-list is-error';
      quickListEl.innerHTML = '<span class="lf-quick-state">Не вдалося завантажити найближчі дати.</span>' +
        '<button class="lf-retry lf-quick-retry" type="button" data-lead-quick-retry>Повторити</button>';
      return;
    }

    quickListEl.className = 'lf-quick-list';
    var seen = {};
    var days = (state.quick && Array.isArray(state.quick.days) ? state.quick.days : []).filter(function (day) {
      if (!day || !BD.isValidDateStr(day.date) || day.date < today || seen[day.date]) return false;
      seen[day.date] = true;
      return true;
    }).slice(0, QUICK_DATES_LIMIT);

    if (!days.length) {
      quickListEl.innerHTML = '<span class="lf-quick-state">Найближчими днями вільного часу немає — оберіть дату в календарі.</span>';
      return;
    }

    var frag = document.createDocumentFragment();
    days.forEach(function (day) {
      var available = day.status === 'available' && day.date >= today;
      var selected = state.date === day.date;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lf-quick-day is-' + day.status + (selected ? ' is-selected' : '') + (day.date === today || day.isToday ? ' is-today' : '');
      btn.disabled = !available;
      btn.setAttribute('data-quick-date', day.date);
      btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
      btn.setAttribute('aria-label', dayAriaLabel(day) + (selected ? ', обрано' : ''));
      var dow = day.weekdayShort || BD.WEEKDAYS_SHORT[BD.weekdayOf(day.date)];
      var num = day.dayNumber || Number(day.date.slice(8, 10));
      btn.innerHTML = '<span class="lf-quick-dow">' + escapeHtml(dow) + '</span> <span class="lf-quick-num">' + escapeHtml(String(num)) + '</span><span class="lf-quick-dot" aria-hidden="true"></span>';
      frag.appendChild(btn);
    });
    quickListEl.innerHTML = '';
    quickListEl.appendChild(frag);

    if (focusedDate) {
      var toFocus = quickListEl.querySelector('.lf-quick-day[data-quick-date="' + focusedDate + '"]');
      if (toFocus && !toFocus.disabled) { focusEl(toFocus); return; }
    }
    var selectedBtn = quickListEl.querySelector('.lf-quick-day.is-selected');
    if (selectedBtn && typeof selectedBtn.scrollIntoView === 'function') {
      try { selectedBtn.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (err) { /* ignore */ }
    }
  }

  function loadUpcoming(opts) {
    opts = opts || {};
    var rid = ++quickRid;
    var silent = !!opts.silent;
    if (!silent) {
      if (state.quickServiceId !== state.serviceId) state.quick = null;
      state.quickLoading = true;
      state.quickError = '';
    }
    renderQuick();
    return fetchJson(availabilityUrl({ mode: 'upcoming' })).then(function (payload) {
      if (rid !== quickRid) return;
      state.quickLoading = false;
      state.quickError = '';
      state.quick = { days: Array.isArray(payload.days) ? payload.days : [], bounds: payload.bounds || null };
      state.quickServiceId = state.serviceId;
      var freshBounds = state.quick.bounds;
      // Якщо раніше вибрана дата вже минула за серверним «сьогодні» — скидаємо вибір.
      if (freshBounds && freshBounds.today && state.date && state.date < freshBounds.today) {
        state.date = null;
        state.time = null;
        state.pendingTime = null;
        state.day = null;
        state.dayServiceId = null;
        state.timeNotice = '';
        clearSlotError();
        if (state.month && freshBounds.minMonth && state.month < freshBounds.minMonth) {
          state.month = freshBounds.minMonth;
          state.calendar = null;
          state.calendarServiceId = null;
          if (state.step === 2) loadMonth(state.month);
        }
        renderCalendar();
        renderTimes();
        updatePicked();
        updateFooter();
      }
      renderQuick();
    }, function (err) {
      if (rid !== quickRid) return;
      state.quickLoading = false;
      state.quickError = (err && err.message) || 'Не вдалося завантажити найближчі дати.';
      renderQuick();
    });
  }

  function setAvailabilityBanner(level, subText) {
    if (!level || !AVAILABILITY_INFO[level]) {
      availEl.hidden = true;
      availEl.className = 'lf-avail';
      availEl.removeAttribute('data-level');
      availEl.innerHTML = '';
      return;
    }
    var info = AVAILABILITY_INFO[level];
    availEl.hidden = false;
    availEl.className = 'lf-avail is-' + level;
    availEl.setAttribute('data-level', level);
    availEl.innerHTML = '<span class="lf-avail-icon" aria-hidden="true">' + info.icon + '</span>' +
      '<span class="lf-avail-text"><span class="lf-avail-title">' + escapeHtml(info.text) + '</span>' +
      (subText ? '<span class="lf-avail-sub">' + escapeHtml(subText) + '</span>' : '') +
      '</span>';
  }

  function renderCalendar() {
    var b = bounds();
    var month = state.month || b.minMonth;
    monthLabelEl.textContent = BD.formatMonthLabel(month);
    prevMonthBtn.disabled = state.calendarLoading || month <= b.minMonth;
    nextMonthBtn.disabled = state.calendarLoading || month >= b.maxMonth;

    if (state.calendarLoading) {
      calendarGridEl.innerHTML = '';
      calendarGridEl.hidden = true;
      setCalState('loading', 'Завантажую розклад…', true);
      return;
    }
    if (state.calendarError) {
      calendarGridEl.innerHTML = '';
      calendarGridEl.hidden = true;
      setCalState('error', state.calendarError, true);
      return;
    }
    var cal = state.calendar;
    if (!cal || cal.month !== month) {
      calendarGridEl.innerHTML = '';
      calendarGridEl.hidden = true;
      setCalState('loading', 'Завантажую розклад…', true);
      return;
    }

    setCalState('', '', false);
    calendarGridEl.hidden = false;
    var frag = document.createDocumentFragment();
    var firstWeekday = BD.weekdayOf(cal.month + '-01'); // 0 = неділя
    var offset = (firstWeekday + 6) % 7; // сітка починається з понеділка
    for (var i = 0; i < offset; i += 1) {
      var empty = document.createElement('span');
      empty.className = 'lf-cal-empty';
      empty.setAttribute('aria-hidden', 'true');
      frag.appendChild(empty);
    }
    var today = cal.bounds && cal.bounds.today ? cal.bounds.today : b.today;
    (cal.days || []).forEach(function (day) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lf-cal-day is-' + day.status;
      btn.setAttribute('data-date', day.date);
      btn.textContent = String(Number(day.date.slice(8, 10)));
      var selected = state.date === day.date;
      if (selected) btn.classList.add('is-selected');
      if (day.date === today) {
        btn.classList.add('is-today');
        btn.setAttribute('aria-current', 'date');
      }
      btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
      btn.disabled = day.status !== 'available';
      btn.setAttribute('aria-label', dayAriaLabel(day));
      frag.appendChild(btn);
    });
    calendarGridEl.innerHTML = '';
    calendarGridEl.appendChild(frag);
  }

  function renderTimes() {
    var hasDate = !!state.date;
    timesEl.hidden = !hasDate;
    if (!hasDate) {
      hideTimesMsg();
      setAvailabilityBanner(null);
      slotsEl.innerHTML = '';
      return;
    }
    timesDateEl.textContent = BD.formatDateFullCap(state.date);
    slotsEl.innerHTML = '';

    // Поки дані завантажуються (або їх ще немає), повідомлення про відсутність місць не показуємо.
    if (state.dayLoading || (!state.dayError && !(state.day && state.day.date === state.date))) {
      setAvailabilityBanner(null);
      showTimesMsg('loading', '<span class="lf-spinner" aria-hidden="true"></span><span>Шукаю вільні години…</span>');
      return;
    }
    if (state.dayError) {
      setAvailabilityBanner(null);
      showTimesMsg('error', '<span>' + escapeHtml(state.dayError) + '</span>' +
        '<button class="lf-retry" type="button" data-lead-day-retry>Спробувати ще раз</button>' +
        '<a class="lf-retry" href="' + escapeHtml(telegramUrl) + '" target="_blank" rel="noopener">Написати в Telegram</a>');
      return;
    }
    var day = state.day;
    var slots = day.slots || [];
    var free = slots.filter(function (slot) { return slot.available; });
    var level = availabilityLevel(free.length);

    if (state.timeNotice) {
      showTimesMsg('error', '<span>' + escapeHtml(state.timeNotice) + '</span>');
    } else {
      hideTimesMsg();
    }

    if (level === 'none') {
      var sub = '';
      if (day.status === 'closed') sub = 'Цього дня онлайн-запису немає — оберіть інший день.';
      else if (day.status === 'past') sub = 'Ця дата вже минула — оберіть інший день.';
      else if (day.status === 'beyond') sub = 'На цю дату онлайн-запис ще не відкрито — оберіть ближчий день.';
      setAvailabilityBanner('none', sub);
      return;
    }

    setAvailabilityBanner(level, '');
    var frag = document.createDocumentFragment();
    slots.forEach(function (slot) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('data-time', slot.time);
      if (slot.available) {
        var selected = state.time === slot.time;
        btn.className = 'lf-slot is-available' + (selected ? ' is-selected' : '');
        btn.textContent = slot.time;
        btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
        btn.setAttribute('aria-label', slot.time + ' — вільно' + (selected ? ', обрано' : ''));
      } else {
        var isPast = slot.reason === 'past';
        btn.className = 'lf-slot is-busy';
        btn.textContent = slot.time;
        btn.disabled = true;
        btn.title = isPast ? 'Час уже минув' : 'Зайнято';
        btn.setAttribute('aria-label', slot.time + (isPast ? ' — час уже минув' : ' — зайнято'));
      }
      frag.appendChild(btn);
    });
    slotsEl.appendChild(frag);
  }

  function showTimesMsg(kind, html) {
    timesMsgEl.hidden = false;
    timesMsgEl.className = 'lf-times-msg' + (kind === 'loading' ? ' is-loading' : kind === 'empty' ? ' is-empty' : kind === 'error' ? ' is-error' : '');
    timesMsgEl.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    timesMsgEl.innerHTML = html;
  }

  function hideTimesMsg() {
    timesMsgEl.hidden = true;
    timesMsgEl.innerHTML = '';
    timesMsgEl.className = 'lf-times-msg';
  }

  /* ---------- Підсумок замовлення ---------- */
  function orderMarkup(service, date, time, opts) {
    opts = opts || {};
    var duration = service.durationMinutes ? 'Тривалість: ' + escapeHtml(service.durationLabel) : escapeHtml(service.durationLabel || '');
    return '' +
      '<div class="lf-order-head"><span class="lf-order-label">' + escapeHtml(opts.label || 'Ваш запис') + '</span>' +
        (opts.edit ? '<button class="lf-link-btn" type="button" data-lead-edit-slot>Змінити час</button>' : '') +
      '</div>' +
      '<div class="lf-order-service">' +
        '<div><div class="lf-order-name">' + escapeHtml(service.name) + '</div><div class="lf-order-duration">' + duration + '</div></div>' +
        '<div class="lf-order-price">' + escapeHtml(service.priceLabel) + '</div>' +
      '</div>' +
      '<div class="lf-order-grid">' +
        '<div><span>Дата</span><b>' + escapeHtml(BD.formatDateFullCap(date)) + '</b></div>' +
        '<div><span>Час</span><b>' + escapeHtml(time) + '</b></div>' +
      '</div>';
  }

  function renderOrder() {
    var service = BD.getService(siteKey, state.serviceId);
    if (!service || !state.date || !state.time) {
      orderEl.innerHTML = '';
      return;
    }
    orderEl.innerHTML = orderMarkup(service, state.date, state.time, { edit: true });
  }

  function updatePicked() {
    var service = BD.getService(siteKey, state.serviceId);
    if (!service) {
      pickedServiceEl.textContent = '—';
      return;
    }
    pickedServiceEl.textContent = service.name + ' · ' + service.priceLabel + (service.durationMinutes ? ' · ' + service.durationLabel : '');
  }

  function updateProgress() {
    progressItems.forEach(function (item, index) {
      var n = index + 1;
      item.classList.toggle('is-current', n === state.step);
      item.classList.toggle('is-done', n < state.step);
      if (n === state.step) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
  }

  function updateFooter() {
    var step = state.step;
    var busy = state.submitting;
    backBtn.hidden = step === 1;
    backBtn.disabled = busy;
    closeBtn.disabled = busy;
    overlay.setAttribute('aria-busy', busy ? 'true' : 'false');

    var label;
    var hint;
    var canProceed;
    if (step === 1) {
      label = 'Продовжити';
      hint = 'Оберіть послугу — далі покажемо вільні дати й години.';
      canProceed = !!BD.getService(siteKey, state.serviceId);
    } else if (step === 2) {
      label = 'Продовжити';
      if (!state.date) {
        var cal = state.calendar;
        var noDays = !!(cal && cal.month === state.month && !state.calendarLoading && !state.calendarError && !firstAvailable(cal));
        hint = noDays ? 'У цьому місяці вільних днів немає. Спробуйте наступний місяць.' : 'Оберіть дату у календарі.';
      } else if (state.dayLoading) hint = 'Завантажую вільні години…';
      else if (state.dayError) hint = 'Не вдалося завантажити час. Спробуйте ще раз.';
      else if (state.time) hint = 'Обрано ' + BD.formatDateLong(state.date) + ', ' + state.time + '.';
      else hint = 'Оберіть вільний час.';
      canProceed = !!state.date && !!state.time && !state.dayLoading && !state.dayError && !busy;
    } else {
      label = busy ? 'Надсилаю…' : 'Надіслати заявку';
      hint = 'Перевірте дані — майстер зв’яжеться для підтвердження.';
      canProceed = !busy;
    }
    nextBtn.disabled = !canProceed;
    nextBtn.dataset.loading = busy ? 'true' : 'false';
    nextBtn.innerHTML = (busy ? '<span class="lf-spinner" aria-hidden="true"></span>' : '') + escapeHtml(label);
    hintEl.textContent = hint;
  }

  /* ---------- Завантаження доступності із сервера ---------- */
  function loadMonth(month, opts) {
    opts = opts || {};
    var rid = ++monthRid;
    var silent = !!opts.silent;
    state.month = month;
    if (!silent) {
      if (state.calendar && state.calendar.month !== month) state.calendar = null;
      state.calendarLoading = true;
      state.calendarError = '';
      renderCalendar();
      updateFooter();
    }
    return fetchJson(availabilityUrl({ month: month })).then(function (payload) {
      if (rid !== monthRid) return;
      state.calendar = payload;
      state.calendarLoading = false;
      state.calendarError = '';
      state.calendarServiceId = state.serviceId;
      state.month = payload.month || month;
      renderCalendar();
      if (!silent) {
        if (state.date) {
          if (state.dayServiceId !== state.serviceId || !state.day || state.day.date !== state.date || state.dayError) {
            loadDay(state.date);
          } else {
            renderTimes();
          }
        } else {
          var first = firstAvailable(payload);
          if (first) selectDate(first.date);
          else { renderTimes(); updateFooter(); }
        }
      }
      updateFooter();
    }, function (err) {
      if (rid !== monthRid) return;
      if (silent) { updateFooter(); return; }
      state.calendarLoading = false;
      state.calendarError = (err && err.message) || 'Не вдалося завантажити розклад.';
      state.calendar = null;
      state.calendarServiceId = null;
      renderCalendar();
      updateFooter();
    });
  }

  function loadDay(date, opts) {
    var rid = ++dayRid;
    state.dayLoading = true;
    state.dayError = '';
    renderTimes();
    updateFooter();
    return fetchJson(availabilityUrl({ date: date })).then(function (payload) {
      if (rid !== dayRid || state.date !== date) return;
      state.dayLoading = false;
      state.day = payload;
      state.dayServiceId = state.serviceId;
      var free = (payload.slots || []).filter(function (s) { return s.available; });
      if (state.pendingTime) {
        var wanted = state.pendingTime;
        state.pendingTime = null;
        if (free.some(function (s) { return s.time === wanted; })) {
          state.time = wanted;
          state.timeNotice = '';
        } else if (!state.time) {
          state.timeNotice = 'Обраний час уже недоступний. Оберіть інший, будь ласка.';
        }
      }
      if (state.time) {
        var still = free.some(function (s) { return s.time === state.time; });
        if (!still) {
          state.time = null;
          if (!state.timeNotice) state.timeNotice = 'Обраний час уже недоступний. Оберіть інший, будь ласка.';
        }
      }
      renderTimes();
      updateFooter();
    }, function (err) {
      if (rid !== dayRid || state.date !== date) return;
      state.dayLoading = false;
      state.dayError = (err && err.message) || 'Не вдалося завантажити вільний час.';
      state.day = null;
      state.dayServiceId = null;
      renderTimes();
      updateFooter();
    });
  }

  function selectDate(date, opts) {
    opts = opts || {};
    if (state.submitting) return;
    var changed = state.date !== date;
    state.date = date;
    if (changed && !opts.keepTime) state.time = null;
    if (!opts.keepPending) state.pendingTime = null;
    state.timeNotice = opts.notice || '';
    state.day = null;
    state.dayServiceId = null;
    state.dayError = '';
    clearSlotError();
    renderQuick();
    updatePicked();

    var b = bounds();
    var targetMonth = BD.monthOf(date);
    if (targetMonth < b.minMonth) targetMonth = b.minMonth;
    if (targetMonth > b.maxMonth) targetMonth = b.maxMonth;
    var monthChanged = state.month !== targetMonth || !state.calendar || state.calendar.month !== targetMonth;

    if (monthChanged) {
      // Дата зі швидкої панелі може належати іншому місяцю — підвантажуємо його,
      // а loadMonth після успіху сам викличе loadDay для вибраної дати.
      state.month = targetMonth;
      renderCalendar();
      updateFooter();
      return loadMonth(targetMonth);
    }

    renderCalendar();
    updateFooter();
    if (opts.focusDay) {
      var btn = calendarGridEl.querySelector('.lf-cal-day[data-date="' + date + '"]');
      if (btn && !btn.disabled) focusEl(btn);
    }
    if (opts.focusQuick) {
      var quickBtn = quickListEl.querySelector('.lf-quick-day[data-quick-date="' + date + '"]');
      if (quickBtn && !quickBtn.disabled) focusEl(quickBtn);
    }
    return loadDay(date);
  }

  function selectTime(time) {
    if (state.submitting) return;
    state.time = time;
    state.timeNotice = '';
    clearSlotError();
    renderTimes();
    updateFooter();
    var btn = slotsEl.querySelector('.lf-slot[data-time="' + time + '"]');
    if (btn && !btn.disabled) focusEl(btn);
  }

  function ensureStep2Data() {
    var b = bounds();
    if (state.date && (state.date < b.today || state.date > b.maxDate)) {
      state.date = null;
      state.time = null;
      state.pendingTime = null;
      state.day = null;
      state.dayServiceId = null;
      state.timeNotice = '';
    }
    var serviceChanged = state.calendarServiceId !== state.serviceId;
    if (serviceChanged && state.time) {
      state.time = null;
      state.timeNotice = 'Послугу змінено — оберіть час ще раз, будь ласка.';
    }

    // Панель найближчих дат: свіжі дані з сервера (з урахуванням поточної дати) при кожному вході на крок 2.
    if (!state.quick || state.quickServiceId !== state.serviceId) {
      state.quick = null;
      state.quickServiceId = null;
      loadUpcoming();
    } else if (!state.quickLoading) {
      loadUpcoming({ silent: true });
    } else {
      renderQuick();
    }

    var month = state.month || (state.date ? BD.monthOf(state.date) : BD.monthOf(b.today));
    if (month < b.minMonth) month = b.minMonth;
    if (month > b.maxMonth) month = b.maxMonth;
    state.month = month;

    if (!state.calendar || serviceChanged || state.calendar.month !== month || state.calendarError) {
      loadMonth(month);
      return;
    }
    renderCalendar();
    if (state.date) {
      if (state.dayServiceId === state.serviceId && state.day && state.day.date === state.date && !state.dayError) {
        renderTimes();
        updateFooter();
      } else {
        loadDay(state.date);
      }
    } else if (!state.dayLoading) {
      var first = firstAvailable(state.calendar);
      if (first) selectDate(first.date);
      else { renderTimes(); updateFooter(); }
    }
  }

  function shiftMonth(delta) {
    var b = bounds();
    var current = state.month || b.minMonth;
    var next = BD.addMonths(current, delta);
    if (next < b.minMonth || next > b.maxMonth) return;
    loadMonth(next);
  }

  async function recheckSlot() {
    if (!state.date || !state.time) return { ok: false, message: 'Оберіть дату й вільний час, будь ласка.' };
    try {
      var payload = await fetchJson(availabilityUrl({ date: state.date }));
      var free = (payload.slots || []).filter(function (s) { return s.available; });
      if (!free.some(function (s) { return s.time === state.time; })) {
        return { ok: false, message: 'Цей час щойно зайняли. Оберіть інший, будь ласка.' };
      }
      return { ok: true };
    } catch (err) {
      // Якщо перевірка не вдалася через мережу, остаточну перевірку зробить сервер під час POST.
      return { ok: true, skipped: true };
    }
  }

  function handleConflict(message) {
    if (state.submitting) return;
    state.time = null;
    state.pendingTime = null;
    state.timeNotice = message || 'Цей час щойно зайняли. Оберіть інший, будь ласка.';
    state.day = null;
    state.dayServiceId = null;
    clearStatus();
    clearSlotError();
    goToStep(2);
    if (state.date && state.month && state.calendar) loadMonth(state.month, { silent: true });
  }

  /* ---------- Помилки полів і валідація ---------- */
  function setFieldError(field, text) {
    var input = fieldInputs[field];
    var el = overlay.querySelector('[data-lead-error="' + field + '"]');
    if (!el) return;
    el.textContent = text || '';
    el.hidden = !text;
    if (input) {
      if (text) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    }
  }

  function nameError() {
    var value = normalizeSpaces(state.form.name);
    if (charLength(value) < 2) return 'Вкажіть ім’я (мінімум 2 символи).';
    if (charLength(value) > 120) return 'Ім’я задовге (максимум 120 символів).';
    return '';
  }

  function phoneError() {
    if (!state.form.phone) return 'Вкажіть номер телефону.';
    if (!BD.isValidUkrPhone(state.form.phone)) {
      var digits = BD.normalizeUkrPhoneDigits(state.form.phone);
      if (digits.length < 9) return 'Введіть номер повністю у форматі +380 XX XXX XX XX.';
      return 'Перевірте номер — формат +380 XX XXX XX XX.';
    }
    return '';
  }

  function telegramError() {
    var value = normalizeSpaces(state.form.telegram);
    if (!value) return '';
    if (!BD.isValidTelegram(value)) return 'Вкажіть Telegram у форматі @username: 5–32 символи, латиниця, цифри або «_».';
    return '';
  }

  function messageError() {
    if (charLength(normalizeSpaces(state.form.message)) > 800) return 'Коментар задовгий (максимум 800 символів).';
    return '';
  }

  function consentError() {
    return state.form.consent ? '' : 'Потрібна згода на обробку персональних даних.';
  }

  function syncFormFromInputs() {
    state.form.name = nameInput.value;
    state.form.phone = BD.formatUkrPhone(phoneInput.value) || phoneInput.value;
    state.form.telegram = telegramInput.value;
    state.form.message = messageInput.value;
    state.form.consent = !!consentInput.checked;
  }

  function validateContacts(opts) {
    opts = opts || {};
    syncFormFromInputs();
    liveValidation = true;
    var errors = {
      name: nameError(),
      phone: phoneError(),
      telegram: telegramError(),
      message: messageError(),
      consent: consentError()
    };
    var order = ['name', 'phone', 'telegram', 'message', 'consent'];
    order.forEach(function (field) { setFieldError(field, errors[field]); });
    var first = null;
    for (var i = 0; i < order.length; i += 1) {
      if (errors[order[i]]) { first = order[i]; break; }
    }
    if (first) {
      if (!opts.silent) {
        var input = fieldInputs[first];
        if (input) focusEl(input);
      }
      return false;
    }
    return true;
  }

  function revalidateField(field) {
    if (!liveValidation) return;
    var map = { name: nameError, phone: phoneError, telegram: telegramError, message: messageError, consent: consentError };
    if (map[field]) setFieldError(field, map[field]());
  }

  function validateStep1() {
    if (!state.serviceId || !BD.getService(siteKey, state.serviceId)) {
      setServiceError('Оберіть послугу, щоб продовжити.');
      var first = servicesEl.querySelector('input[name="serviceId"]');
      if (first) focusEl(first);
      return false;
    }
    setServiceError('');
    return true;
  }

  function validateStep2() {
    if (!state.date) {
      setSlotError('Оберіть дату у календарі.');
      return false;
    }
    if (state.dayLoading) {
      setSlotError('Зачекайте, будь ласка, розклад ще завантажується.');
      return false;
    }
    if (state.dayError) {
      setSlotError('Не вдалося перевірити вільний час. Спробуйте завантажити ще раз.');
      return false;
    }
    if (!state.time) {
      var day = state.day;
      var noFree = !!(day && Array.isArray(day.slots) && !day.slots.some(function (s) { return s.available; }));
      setSlotError(noFree ? 'На цю дату немає вільних годин — оберіть інший день.' : 'Оберіть вільний час, щоб продовжити.');
      return false;
    }
    clearSlotError();
    return true;
  }

  /* ---------- Статус відправки ---------- */
  function showStatus(text, stateName, action) {
    statusEl.innerHTML = '';
    statusEl.hidden = !text;
    if (!text) {
      statusEl.removeAttribute('data-state');
      return;
    }
    statusEl.setAttribute('data-state', stateName || 'error');
    var span = document.createElement('span');
    span.className = 'lf-status-text';
    span.textContent = text;
    statusEl.appendChild(span);
    if (action === 'telegram') {
      var link = document.createElement('a');
      link.className = 'lf-status-action';
      link.href = telegramUrl;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = 'Написати в Telegram';
      statusEl.appendChild(link);
    }
  }

  function clearStatus() { showStatus('', ''); }

  function focusEl(el) {
    if (!el) return;
    try { el.focus({ preventScroll: true }); } catch (err) { el.focus(); }
  }

  /* ---------- Відправка заявки ---------- */
  function setSubmittingUI(on) {
    state.submitting = !!on;
    closeBtn.disabled = state.submitting;
    overlay.setAttribute('aria-busy', state.submitting ? 'true' : 'false');
    updateFooter();
    backBtn.disabled = state.submitting;
    Array.prototype.forEach.call(orderEl.querySelectorAll('button'), function (btn) {
      btn.disabled = state.submitting;
    });
  }

  function handleSubmitError(err) {
    var status = err && err.status;
    var code = err && err.code;
    var message = (err && err.message) || 'Щось пішло не так. Спробуйте ще раз або напишіть у Telegram.';
    if (status === 409 || code === 'SLOT_TAKEN' || code === 'SLOT_UNAVAILABLE') {
      handleConflict(message);
      return;
    }
    if (code === 'INVALID_PHONE') { setFieldError('phone', message); focusEl(phoneInput); return; }
    if (code === 'INVALID_TELEGRAM') { setFieldError('telegram', message); focusEl(telegramInput); return; }
    if (code === 'CONSENT_REQUIRED') { setFieldError('consent', message); focusEl(consentInput); return; }
    if (status === 429 || code === 'RATE_LIMITED') {
      showStatus(message || 'Забагато спроб. Спробуйте за хвилину.', 'error');
      focusEl(statusEl);
      return;
    }
    showStatus(message, 'error', 'telegram');
    focusEl(statusEl);
  }

  async function handleSubmit() {
    if (state.submitting) return;
    clearStatus();
    if (!validateContacts()) return;
    var service = BD.getService(siteKey, state.serviceId);
    if (!service) {
      goToStep(1);
      setServiceError('Оберіть послугу, будь ласка.');
      return;
    }
    if (!state.date || !state.time) {
      goToStep(state.date ? 2 : 1);
      if (state.date) setSlotError('Оберіть вільний час, будь ласка.');
      return;
    }
    setSubmittingUI(true);

    // Перевірка доступності часу перед відправленням (остаточна — на сервері під час POST).
    var check = await recheckSlot();
    if (!check.ok) {
      setSubmittingUI(false);
      handleConflict(check.message);
      return;
    }

    var payload = {
      name: normalizeSpaces(state.form.name),
      contact: BD.formatUkrPhone(state.form.phone),
      telegram: BD.normalizeTelegram(state.form.telegram),
      message: normalizeSpaces(state.form.message),
      service: service.name,
      slot: BD.formatSlot(state.date, state.time),
      serviceId: state.serviceId,
      date: state.date,
      time: state.time,
      consent: true,
      page: window.location.pathname || '/',
      website: websiteInput.value || ''
    };

    try {
      var res = await fetchJson('/api/send-lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res || res.ok !== true) {
        throw new ApiError('Сервіс заявок тимчасово недоступний. Спробуйте ще раз або напишіть у Telegram.', 502, 'BAD_RESPONSE');
      }
      // Фіксуємо фактичні дані саме цієї успішно відправленої заявки для екрана підтвердження.
      showSuccess({
        serviceId: service.id,
        name: service.name,
        priceLabel: service.priceLabel,
        durationLabel: service.durationLabel,
        durationMinutes: service.durationMinutes,
        date: payload.date,
        time: payload.time
      });
      setSubmittingUI(false);
    } catch (err) {
      setSubmittingUI(false);
      handleSubmitError(err);
    }
  }

  // Картка деталей запису на екрані успіху (усі значення — з фактично відправленої заявки).
  function successCardMarkup(sent) {
    var service = sent.serviceId ? BD.getService(siteKey, sent.serviceId) : null;
    var timeRange = sent.time;
    if (service && service.durationMinutes) {
      var start = BD.timeToMinutes(sent.time);
      if (start !== null) timeRange = sent.time + '–' + BD.minutesToTime(start + BD.serviceDuration(service));
    }
    var duration = sent.durationLabel || (service && service.durationLabel) || '—';
    return '' +
      '<div class="lf-success-card-head"><span class="lf-order-label">Деталі запису</span><span class="lf-chip">Очікує підтвердження</span></div>' +
      '<div class="lf-success-field"><span>Послуга</span><b class="lf-success-name">' + escapeHtml(sent.name || '') + '</b></div>' +
      '<div class="lf-success-grid">' +
        '<div><span>Дата</span><b>' + escapeHtml(BD.formatDateFullCap(sent.date)) + '</b></div>' +
        '<div><span>Час</span><b>' + escapeHtml(timeRange) + '</b></div>' +
        '<div><span>Вартість</span><b>' + escapeHtml(sent.priceLabel || '') + '</b></div>' +
        '<div><span>Тривалість</span><b>' + escapeHtml(duration) + '</b></div>' +
      '</div>';
  }

  function showSuccess(sent) {
    state.view = 'success';
    state.success = sent || null;
    successOrderEl.innerHTML = sent ? successCardMarkup(sent) : '';
    formView.hidden = true;
    successView.hidden = false;
    successView.scrollTop = 0;
    successOrderEl.scrollTop = 0;
    dialog.setAttribute('aria-labelledby', 'lf-success-title');
    dialog.removeAttribute('aria-describedby');
    document.dispatchEvent(new CustomEvent('booking:changed'));
    window.setTimeout(function () {
      if (state.open && state.view === 'success') focusEl(successTitle);
    }, reduceMotion ? 0 : 60);
  }

  function resetFlow() {
    state.view = 'form';
    state.step = 1;
    state.serviceId = null;
    state.date = null;
    state.time = null;
    state.pendingTime = null;
    state.month = null;
    state.calendar = null;
    state.calendarServiceId = null;
    state.calendarLoading = false;
    state.calendarError = '';
    state.day = null;
    state.dayServiceId = null;
    state.dayLoading = false;
    state.dayError = '';
    state.timeNotice = '';
    state.success = null;
    state.submitting = false;
    state.form = { name: '', phone: '', telegram: '', message: '', consent: false };
    liveValidation = false;
    monthRid += 1;
    dayRid += 1;
    resetQuick();
    quickListEl.innerHTML = '';
    quickListEl.className = 'lf-quick-list';
    form.reset();
    messageInput.style.height = '';
    messageInput.style.overflowY = '';
    websiteInput.value = '';
    orderEl.innerHTML = '';
    successOrderEl.innerHTML = '';
    setAvailabilityBanner(null);
    hideTimesMsg();
    slotsEl.innerHTML = '';
    timesEl.hidden = true;
    statusEl.innerHTML = '';
    statusEl.hidden = true;
    statusEl.removeAttribute('data-state');
    setServiceError('');
    clearSlotError();
    ['name', 'phone', 'telegram', 'message', 'consent'].forEach(function (field) { setFieldError(field, ''); });
    syncServiceCards();
    formView.hidden = false;
    successView.hidden = true;
    dialog.setAttribute('aria-labelledby', 'lf-title');
    dialog.setAttribute('aria-describedby', 'lf-desc');
    setSubmittingUI(false);
  }

  /* ---------- Кроки, відкриття та закриття модалки ---------- */
  function showStep(step, opts) {
    opts = opts || {};
    var prev = state.step;
    var dir = opts.dir || (step < prev ? 'back' : step > prev ? 'forward' : 'none');
    state.step = step;
    var active = null;
    steps.forEach(function (section, index) {
      var n = index + 1;
      if (n === step) {
        section.classList.toggle('is-back', dir === 'back');
        section.hidden = false;
        active = section;
      } else {
        section.hidden = true;
      }
    });
    bodyEl.scrollTop = 0;
    updateProgress();
    if (step === 1) syncServiceCards();
    updatePicked();
    updateFooter();
    if (step === 2) ensureStep2Data();
    if (step === 3) renderOrder();
    var title = active ? active.querySelector('.lf-step-title') : null;
    if (title) {
      var delay = opts.initial ? (reduceMotion ? 0 : 90) : 30;
      window.setTimeout(function () {
        if (state.open && state.view === 'form' && state.step === step) focusEl(title);
      }, delay);
    }
  }

  function hasChosenService() {
    return !!(state.serviceId && BD.getService(siteKey, state.serviceId));
  }

  function goToStep(step) {
    if (state.submitting) return;
    if (step < 1 || step > 3) return;
    // Не можна перейти до дати/контактів, доки клієнт самостійно не обрав послугу.
    if (!hasChosenService()) step = 1;
    else if (step === 3 && (!state.date || !state.time)) step = state.date ? 2 : 1;
    if (step !== 3) clearStatus();
    if (step !== 2) clearSlotError();
    if (step !== 1) setServiceError('');
    showStep(step);
  }

  function onPrimary() {
    if (state.submitting) return;
    if (state.step === 1) {
      if (!validateStep1()) return;
      goToStep(2);
      return;
    }
    if (state.step === 2) {
      if (!validateStep2()) return;
      goToStep(3);
      return;
    }
    handleSubmit();
  }

  function openModal(opts) {
    opts = opts || {};
    if (closeTimer) {
      clearTimeout(closeTimer);
      closeTimer = null;
      if (state.view === 'success') resetFlow();
    }
    setViewportHeight();

    // Послугу клієнт завжди обирає самостійно на кроці 1. Не підставляємо автоматично
    // ні послугу за замовчуванням («Чистка обличчя»), ні послугу з картки/кнопки на сторінці.
    // Зберігаємо лише той вибір, який клієнт уже зробив у поточному процесі бронювання.
    if (state.serviceId && !BD.getService(siteKey, state.serviceId)) state.serviceId = null;
    syncServiceCards();

    if (opts.date && BD.isValidDateStr(opts.date)) {
      var b = bounds();
      if (opts.date >= b.today && opts.date <= b.maxDate) {
        // Дата/час із превʼю — це нове побажання: скидаємо кеш дня, щоб loadDay
        // на кроці 2 застосував pendingTime саме для обраної клієнтом послуги.
        state.day = null;
        state.dayServiceId = null;
        state.dayError = '';
        dayRid += 1;
        if (opts.time || state.date !== opts.date) state.time = null;
        state.date = opts.date;
        state.pendingTime = opts.time || null;
        state.month = BD.monthOf(opts.date);
        state.timeNotice = '';
      }
    }

    // Крок 1 не можна пропустити без явно обраної послуги; крок 3 — без дати й часу.
    var hasService = hasChosenService();
    var requestedStep = opts.step === 1 || opts.step === 2 || opts.step === 3 ? opts.step : (state.step || 1);
    var startStep = requestedStep;
    if (startStep === 2 && !(hasService && (state.date || opts.date))) startStep = 1;
    if (startStep === 3 && !(hasService && state.date && state.time)) startStep = hasService && state.date ? 2 : 1;
    if (!hasService) startStep = 1;
    if (startStep < 1 || startStep > 3) startStep = 1;

    if (overlay.hidden) {
      lastFocus = document.activeElement;
      overlay.hidden = false;
      overlay.style.pointerEvents = '';
      document.documentElement.classList.add('lf-open');
      document.body.classList.add('lf-open');
      document.addEventListener('keydown', onKeydown);
      state.view = 'form';
      formView.hidden = false;
      successView.hidden = true;
      dialog.setAttribute('aria-labelledby', 'lf-title');
      dialog.setAttribute('aria-describedby', 'lf-desc');
      clearStatus();
      // Помилки попередньої спроби не переносимо на нове відкриття модалки.
      setServiceError('');
      clearSlotError();
    }
    state.open = true;
    overlay.classList.remove('is-open');
    requestAnimationFrame(function () {
      if (state.open && !overlay.hidden) overlay.classList.add('is-open');
    });
    showStep(startStep, { initial: true, dir: 'none' });
  }

  function closeModal() {
    if (!state.open || state.submitting) return;
    state.open = false;
    var resetAfter = state.view === 'success';
    overlay.classList.remove('is-open');
    overlay.style.pointerEvents = 'none';
    document.documentElement.classList.remove('lf-open');
    document.body.classList.remove('lf-open');
    document.removeEventListener('keydown', onKeydown);
    if (closeTimer) clearTimeout(closeTimer);
    closeTimer = window.setTimeout(function () {
      closeTimer = null;
      overlay.hidden = true;
      if (resetAfter) resetFlow();
      if (lastFocus && typeof lastFocus.focus === 'function') focusEl(lastFocus);
    }, reduceMotion ? 0 : 220);
  }

  function onKeydown(ev) {
    if (!state.open) return;
    if (ev.key === 'Escape' || ev.key === 'Esc') {
      if (state.submitting) return;
      ev.preventDefault();
      closeModal();
      return;
    }
    if (ev.key !== 'Tab') return;
    var items = Array.prototype.filter.call(overlay.querySelectorAll(FOCUSABLE), function (el) {
      return !el.disabled && el.tabIndex >= 0 && el.offsetParent !== null;
    });
    if (!items.length) return;
    var first = items[0];
    var last = items[items.length - 1];
    var activeEl = document.activeElement;
    if (ev.shiftKey && (activeEl === first || !overlay.contains(activeEl))) {
      ev.preventDefault();
      last.focus();
    } else if (!ev.shiftKey && (activeEl === last || !overlay.contains(activeEl))) {
      ev.preventDefault();
      first.focus();
    }
  }

  // Коли на мобільному відкривається клавіатура, тримаємо активне поле в зоні видимості.
  function keepActiveFieldVisible() {
    if (!state.open || state.view !== 'form' || state.step !== 3) return;
    var active = document.activeElement;
    if (!active || !bodyEl.contains(active)) return;
    if (active.tagName !== 'INPUT' && active.tagName !== 'TEXTAREA') return;
    try {
      active.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
    } catch (err) {
      try { active.scrollIntoView(); } catch (e) { /* ignore */ }
    }
  }

  function setViewportHeight() {
    var vv = window.visualViewport;
    var height = vv ? vv.height : window.innerHeight;
    var offsetTop = vv ? vv.offsetTop : 0;
    var root = document.documentElement;
    root.style.setProperty('--vvh', Math.max(1, Math.round(height)) + 'px');
    root.style.setProperty('--vvo', Math.max(0, Math.round(offsetTop)) + 'px');
    if (state.open) window.setTimeout(keepActiveFieldVisible, 60);
  }

  /* ---------- Події форми ---------- */
  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    onPrimary();
  });

  backBtn.addEventListener('click', function () {
    if (state.submitting) return;
    if (state.step === 3) goToStep(2);
    else if (state.step === 2) goToStep(1);
  });

  closeBtn.addEventListener('click', closeModal);
  successCloseBtn.addEventListener('click', closeModal);
  overlay.addEventListener('click', function (ev) {
    if (ev.target === overlay) closeModal();
  });

  prevMonthBtn.addEventListener('click', function () {
    if (state.calendarLoading || !state.month) return;
    shiftMonth(-1);
  });
  nextMonthBtn.addEventListener('click', function () {
    if (state.calendarLoading || !state.month) return;
    shiftMonth(1);
  });

  calendarGridEl.addEventListener('click', function (ev) {
    var btn = ev.target.closest ? ev.target.closest('.lf-cal-day') : null;
    if (!btn || btn.disabled || !calendarGridEl.contains(btn)) return;
    var date = btn.getAttribute('data-date');
    if (date) selectDate(date, { focusDay: true });
  });

  calendarGridEl.addEventListener('keydown', function (ev) {
    var deltas = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (!(ev.key in deltas)) return;
    var btn = ev.target.closest ? ev.target.closest('.lf-cal-day') : null;
    if (!btn) return;
    ev.preventDefault();
    var cells = Array.prototype.slice.call(calendarGridEl.children);
    var idx = cells.indexOf(btn);
    if (idx === -1) return;
    var next = cells[idx + deltas[ev.key]];
    if (next && next.classList && next.classList.contains('lf-cal-day') && !next.disabled) next.focus();
  });

  calStateEl.addEventListener('click', function (ev) {
    var retry = ev.target.closest ? ev.target.closest('[data-lead-cal-retry]') : null;
    if (retry && state.month) loadMonth(state.month);
  });

  quickListEl.addEventListener('click', function (ev) {
    var retry = ev.target.closest ? ev.target.closest('[data-lead-quick-retry]') : null;
    if (retry) {
      loadUpcoming();
      return;
    }
    var btn = ev.target.closest ? ev.target.closest('.lf-quick-day') : null;
    if (!btn || btn.disabled || !quickListEl.contains(btn) || state.submitting) return;
    var date = btn.getAttribute('data-quick-date');
    if (date) selectDate(date, { focusQuick: true });
  });

  slotsEl.addEventListener('click', function (ev) {
    var btn = ev.target.closest ? ev.target.closest('.lf-slot') : null;
    if (!btn || btn.disabled || !slotsEl.contains(btn)) return;
    var time = btn.getAttribute('data-time');
    if (time) selectTime(time);
  });

  timesMsgEl.addEventListener('click', function (ev) {
    var retry = ev.target.closest ? ev.target.closest('[data-lead-day-retry]') : null;
    if (retry && state.date) loadDay(state.date);
  });

  var editServiceBtn = q('[data-lead-edit-service]');
  if (editServiceBtn) {
    editServiceBtn.addEventListener('click', function () {
      if (!state.submitting) goToStep(1);
    });
  }

  orderEl.addEventListener('click', function (ev) {
    var btn = ev.target.closest ? ev.target.closest('[data-lead-edit-slot]') : null;
    if (btn && !btn.disabled && !state.submitting) goToStep(2);
  });

  servicesEl.addEventListener('change', function (ev) {
    var input = ev.target;
    if (!input || input.name !== 'serviceId' || !input.checked) return;
    if (state.serviceId === input.value) {
      syncServiceCards();
      return;
    }
    var hadService = !!state.serviceId;
    state.serviceId = input.value;
    if (hadService) {
      state.time = null;
      state.pendingTime = null;
      state.timeNotice = state.date ? 'Послугу змінено — оберіть час ще раз, будь ласка.' : '';
    }
    resetQuick();
    setServiceError('');
    syncServiceCards();
    updatePicked();
    updateFooter();
  });

  // Компактне текстове поле коментаря, яке плавно підростає до 3–4 рядків.
  function autoGrowMessage() {
    if (!messageInput) return;
    var max = 132;
    messageInput.style.height = 'auto';
    var next = Math.min(max, Math.max(48, messageInput.scrollHeight));
    messageInput.style.height = next + 'px';
    messageInput.style.overflowY = messageInput.scrollHeight > max ? 'auto' : 'hidden';
  }

  function validateFieldOnInput(field) {
    if (field === 'phone') {
      var raw = phoneInput.value;
      // Форматуємо +380, 380…, 80… та локальний 0XXXXXXXXX у єдиний вигляд «+380 XX XXX XX XX».
      var formatted = BD.formatUkrPhone(raw);
      if (formatted !== raw) {
        var atEnd = phoneInput.selectionStart === null || phoneInput.selectionStart >= raw.length;
        phoneInput.value = formatted;
        if (atEnd) {
          try { phoneInput.setSelectionRange(formatted.length, formatted.length); } catch (err) { /* ignore */ }
        }
      }
      state.form.phone = formatted;
    } else if (field === 'name') {
      state.form.name = nameInput.value;
    } else if (field === 'telegram') {
      state.form.telegram = telegramInput.value;
    } else if (field === 'message') {
      state.form.message = messageInput.value;
      autoGrowMessage();
    }
    revalidateField(field);
  }

  nameInput.addEventListener('input', function () { validateFieldOnInput('name'); });
  phoneInput.addEventListener('input', function () { validateFieldOnInput('phone'); });
  telegramInput.addEventListener('input', function () { validateFieldOnInput('telegram'); });
  messageInput.addEventListener('input', function () { validateFieldOnInput('message'); });

  nameInput.addEventListener('blur', function () {
    if (liveValidation) { state.form.name = nameInput.value; revalidateField('name'); }
  });
  phoneInput.addEventListener('blur', function () {
    if (liveValidation) { state.form.phone = BD.formatUkrPhone(phoneInput.value) || phoneInput.value; revalidateField('phone'); }
  });
  telegramInput.addEventListener('blur', function () {
    var raw = telegramInput.value.trim();
    if (raw) {
      var normalized = BD.normalizeTelegram(raw);
      if (normalized && normalized !== telegramInput.value) telegramInput.value = normalized;
      state.form.telegram = telegramInput.value;
      if (liveValidation) revalidateField('telegram');
    }
  });
  messageInput.addEventListener('blur', function () {
    if (liveValidation) { state.form.message = messageInput.value; revalidateField('message'); }
  });

  consentInput.addEventListener('change', function () {
    state.form.consent = !!consentInput.checked;
    if (liveValidation || state.form.consent) setFieldError('consent', consentError());
  });

  // Перехід до наступного поля з клавіатури («Далі» / Enter) — лише якщо поточне поле валідне.
  function advanceFromField(field, input, validator, nextInput) {
    state.form[field] = input.value;
    var error = validator();
    if (error) {
      liveValidation = true;
      setFieldError(field, error);
      return false;
    }
    setFieldError(field, '');
    if (nextInput) nextInput.focus();
    return true;
  }

  nameInput.addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
      ev.preventDefault();
      advanceFromField('name', nameInput, nameError, phoneInput);
    }
  });
  phoneInput.addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
      ev.preventDefault();
      state.form.phone = BD.formatUkrPhone(phoneInput.value) || phoneInput.value;
      // Якщо номер неповний або некоректний — не переводимо фокус далі, показуємо помилку.
      if (phoneError()) {
        liveValidation = true;
        setFieldError('phone', phoneError());
        return;
      }
      setFieldError('phone', '');
      telegramInput.focus();
    }
  });
  telegramInput.addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
      ev.preventDefault();
      if (advanceFromField('telegram', telegramInput, telegramError, messageInput)) {
        var normalized = BD.normalizeTelegram(telegramInput.value);
        if (normalized) {
          telegramInput.value = normalized;
          state.form.telegram = normalized;
        }
      }
    }
  });
  messageInput.addEventListener('keydown', function (ev) {
    // Enter у коментарі — перехід до згоди; Shift+Enter — новий рядок.
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
      ev.preventDefault();
      consentInput.focus();
    }
  });

  // Автоскрол до активного поля, коли на телефоні відкривається клавіатура.
  [nameInput, phoneInput, telegramInput, messageInput].forEach(function (field) {
    field.addEventListener('focus', function () {
      window.setTimeout(function () {
        if (!state.open || state.step !== 3 || document.activeElement !== field) return;
        try {
          field.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
        } catch (err) {
          field.scrollIntoView();
        }
      }, 250);
    });
  });

  /* ---------- Прев’ю вільних вікон на сторінці (#slots) ---------- */
  function initPreview() {
    var container = document.getElementById('slots');
    if (!container) return null;
    var initial = BD.findServiceByName(siteKey, bookBtn.getAttribute('data-service')) || BD.getDefaultService(siteKey);
    var serviceId = initial ? initial.id : null;
    var rid = 0;

    function current() { return serviceId ? BD.getService(siteKey, serviceId) : null; }

    function markPressed(active) {
      Array.prototype.forEach.call(container.querySelectorAll('.slot'), function (btn) {
        btn.setAttribute('aria-pressed', btn === active ? 'true' : 'false');
      });
    }

    function render(days) {
      container.innerHTML = '';
      if (!days.length) {
        var empty = document.createElement('p');
        empty.className = 'slots-msg';
        empty.textContent = 'Найближчими днями вільних вікон немає. Натисніть «Записатися», щоб побачити весь календар.';
        container.appendChild(empty);
        return;
      }
      days.forEach(function (day) {
        var col = document.createElement('div');
        col.className = 'day';
        var head = document.createElement('div');
        head.className = 'd';
        head.textContent = day.weekdayShort || BD.WEEKDAYS_SHORT[day.weekday] || '';
        head.title = BD.formatDateFullCap(day.date);
        col.appendChild(head);
        (day.slots || []).forEach(function (slot) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'slot';
          btn.textContent = String(slot.time).replace(/^0/, '');
          btn.setAttribute('data-date', day.date);
          btn.setAttribute('data-time', slot.time);
          btn.setAttribute('aria-label', BD.formatDateFullCap(day.date) + ', ' + slot.time);
          btn.setAttribute('aria-pressed', 'false');
          btn.addEventListener('click', function () {
            markPressed(btn);
            // Клік по часу в превʼю не обирає послугу й не пропускає крок 1:
            // відкриваємо вибір послуги, а дату й час зберігаємо як побажання для кроку 2.
            openModal({
              step: 1,
              date: day.date,
              time: slot.time
            });
          });
          col.appendChild(btn);
        });
        container.appendChild(col);
      });
    }

    function renderError() {
      container.innerHTML = '';
      var box = document.createElement('div');
      box.className = 'slots-msg slots-msg--error';
      var text = document.createElement('span');
      text.textContent = 'Не вдалося завантажити вільні вікна.';
      var retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'slots-retry';
      retry.textContent = 'Спробувати ще раз';
      retry.addEventListener('click', load);
      box.appendChild(text);
      box.appendChild(retry);
      container.appendChild(box);
    }

    function load() {
      var svc = current();
      if (!svc) return;
      var myRid = ++rid;
      container.setAttribute('aria-busy', 'true');
      if (!container.children.length) {
        container.innerHTML = '';
        var msg = document.createElement('p');
        msg.className = 'slots-msg';
        msg.textContent = 'Завантажую вільні вікна…';
        container.appendChild(msg);
      }
      fetchJson('/api/availability?site=' + encodeURIComponent(siteKey) + '&service=' + encodeURIComponent(svc.id) + '&mode=week')
        .then(function (payload) {
          if (myRid !== rid) return;
          render(Array.isArray(payload.days) ? payload.days : []);
        }, function () {
          if (myRid !== rid) return;
          renderError();
        })
        .then(function () {
          if (myRid === rid) container.removeAttribute('aria-busy');
        });
    }

    document.addEventListener('booking:changed', load);
    load();

    return {
      setService: function (id) {
        if (!BD.getService(siteKey, id) || id === serviceId) return;
        serviceId = id;
        load();
      },
      reload: load
    };
  }

  /* ---------- Ініціалізація ---------- */
  setViewportHeight();
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', setViewportHeight);
    window.visualViewport.addEventListener('scroll', setViewportHeight);
  }
  window.addEventListener('resize', setViewportHeight);
  window.addEventListener('orientationchange', setViewportHeight);

  buildServices();
  var preview = initPreview();

  // Клік по картці послуги на сторінці робить її пріоритетною для запису й прев’ю вільних вікон.
  var servicesRoot = document.getElementById('services');
  if (servicesRoot) {
    servicesRoot.addEventListener('click', function (ev) {
      var card = ev.target.closest ? ev.target.closest('.card, .svc, .service') : null;
      if (!card || !servicesRoot.contains(card)) return;
      var id = card.getAttribute('data-service-id');
      if (!id) {
        var nameEl = card.querySelector('h3, .name');
        var found = nameEl ? BD.findServiceByName(siteKey, nameEl.textContent) : null;
        id = found ? found.id : '';
      }
      var svc = id ? BD.getService(siteKey, id) : null;
      if (!svc) return;
      bookBtn.setAttribute('data-service-id', svc.id);
      if (preview && preview.setService) preview.setService(svc.id);
    });
  }

  bookBtn.addEventListener('click', function (ev) {
    ev.preventDefault();
    if (state.open) return;
    openModal({});
  });

  // Якщо JS вимкнено або сторінку відкрито без нього, посилання веде прямо в Telegram.
  bookBtn.setAttribute('href', telegramUrl);
  bookBtn.setAttribute('target', '_blank');
  bookBtn.setAttribute('rel', 'noopener');
})();
