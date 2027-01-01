/* Модальна форма заявки + відправка на /api/send-lead (Vercel Serverless). */
(function () {
  'use strict';

  var bookBtn = document.getElementById('bookBtn');
  if (!bookBtn) return;

  var TG = document.body.dataset.tg || 'cutzyvibe';
  var telegramUrl = 'https://t.me/' + TG;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var FALLBACK_SERVICE = 'Потрібна консультація / інша послуга';
  var FALLBACK_SLOT = 'Будь-який зручний час';
  var initialService = String(bookBtn.dataset.service || '').replace(/\s+/g, ' ').trim();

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

  // Беремо палітру й шрифти з поточної сторінки, щоб не змінювати її дизайн.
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
      btnBg: copper,
      btnInk: '#140D08',
      hoverBg: cssVar(rootStyles, '--copper-l', '#D9A277'),
      hoverInk: '#140D08',
      radius: '0px',
      fieldRadius: '0px',
      btnRadius: '0px',
      overlay: 'rgba(0, 0, 0, 0.72)',
      error: '#E08A74',
      success: '#9CC7A0'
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
      btnBg: cssVar(rootStyles, '--ink', '#1A1614'),
      btnInk: cssVar(rootStyles, '--paper', '#FFFDFA'),
      hoverBg: accent,
      hoverInk: '#FFFFFF',
      radius: '22px',
      fieldRadius: '12px',
      btnRadius: '100px',
      overlay: 'rgba(18, 14, 12, 0.48)',
      error: '#B4493A',
      success: '#3F6A4C'
    };
  }

  var displayFont = getComputedStyle(document.querySelector('h2') || document.body).fontFamily;
  var bodyFont = getComputedStyle(document.body).fontFamily;

  var overlay = document.createElement('div');
  overlay.className = 'lf-overlay';
  overlay.hidden = true;
  overlay.innerHTML = [
    '<div class="lf-dialog" role="dialog" aria-modal="true" aria-labelledby="lf-title" aria-describedby="lf-desc" tabindex="-1">',
      '<button class="lf-close" type="button" aria-label="Закрити форму" data-lead-close>&times;</button>',
      '<div class="lf-form-view" data-lead-form-view>',
        '<div class="lf-eyebrow">Онлайн-запис</div>',
        '<h2 class="lf-title" id="lf-title">Залишити заявку</h2>',
        '<p class="lf-desc" id="lf-desc">',
          '<span class="lf-desc-long">Оберіть час у розкладі або просто залиште контакт — я зв\'яжуся з вами в Telegram і підтверджу запис.</span>',
          '<span class="lf-desc-short">Оберіть послугу й час — підтверджу в Telegram.</span>',
        '</p>',
        '<form class="lf-form" data-lead-form novalidate>',
          '<div class="lf-selects">',
            '<div class="lf-field">',
              '<label for="lf-service">Послуга</label>',
              '<select id="lf-service" name="service" data-lead-service></select>',
            '</div>',
            '<div class="lf-field">',
              '<label for="lf-slot">Бажаний час</label>',
              '<select id="lf-slot" name="slot" data-lead-slot></select>',
            '</div>',
          '</div>',
          '<div class="lf-field">',
            '<label for="lf-name">Ім\'я</label>',
            '<input id="lf-name" name="name" type="text" autocomplete="name" enterkeyhint="next" placeholder="Як до вас звертатися" maxlength="120" required aria-describedby="lf-name-error">',
            '<p class="lf-field-error" id="lf-name-error" data-lead-error="name" role="alert" hidden></p>',
          '</div>',
          '<div class="lf-field">',
            '<label for="lf-contact">Телефон або Telegram</label>',
            '<input id="lf-contact" name="contact" type="text" autocomplete="tel" enterkeyhint="next" placeholder="+380… або @nickname" maxlength="120" required aria-describedby="lf-contact-error">',
            '<p class="lf-field-error" id="lf-contact-error" data-lead-error="contact" role="alert" hidden></p>',
          '</div>',
          '<div class="lf-field">',
            '<label for="lf-message">Коментар <span>необов\'язково</span></label>',
            '<textarea id="lf-message" name="message" rows="3" placeholder="Побажання до запису" maxlength="800"></textarea>',
          '</div>',
          '<div class="lf-hp" aria-hidden="true">',
            '<label for="lf-website">Website</label>',
            '<input id="lf-website" name="website" type="text" tabindex="-1" autocomplete="off" data-lead-website>',
          '</div>',
          '<p class="lf-status" data-lead-status role="status" aria-live="polite"></p>',
          '<div class="lf-actions">',
            '<button class="lf-submit" type="submit" data-lead-submit>Надіслати заявку</button>',
            '<a class="lf-alt" data-lead-telegram href="https://t.me/cutzyvibe" target="_blank" rel="noopener">Написати в Telegram</a>',
          '</div>',
        '</form>',
      '</div>',
      '<div class="lf-success" data-lead-success hidden>',
        '<div class="lf-success-icon" aria-hidden="true">',
          '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
        '</div>',
        '<div class="lf-eyebrow">Заявка прийнята</div>',
        '<h2 class="lf-title" id="lf-success-title">Заявку надіслано!</h2>',
        '<p class="lf-desc">Ми скоро зв\'яжемося з вами.</p>',
        '<button class="lf-submit" type="button" data-lead-success-close>Закрити</button>',
      '</div>',
    '</div>'
  ].join('');

  var formView = overlay.querySelector('[data-lead-form-view]');
  var successView = overlay.querySelector('[data-lead-success]');
  var successCloseBtn = overlay.querySelector('[data-lead-success-close]');
  var form = overlay.querySelector('[data-lead-form]');
  var closeBtn = overlay.querySelector('[data-lead-close]');
  var serviceSelect = overlay.querySelector('[data-lead-service]');
  var slotSelect = overlay.querySelector('[data-lead-slot]');
  var statusEl = overlay.querySelector('[data-lead-status]');
  var nameInput = overlay.querySelector('#lf-name');
  var contactInput = overlay.querySelector('#lf-contact');
  var messageInput = overlay.querySelector('#lf-message');
  var websiteInput = overlay.querySelector('[data-lead-website]');
  var nameError = overlay.querySelector('[data-lead-error="name"]');
  var contactError = overlay.querySelector('[data-lead-error="contact"]');
  var submitBtn = overlay.querySelector('[data-lead-submit]');
  var telegramLink = overlay.querySelector('[data-lead-telegram]');

  overlay.style.setProperty('--lf-surface', theme.surface);
  overlay.style.setProperty('--lf-surface-2', theme.surface2);
  overlay.style.setProperty('--lf-ink', theme.ink);
  overlay.style.setProperty('--lf-muted', theme.muted);
  overlay.style.setProperty('--lf-line', theme.line);
  overlay.style.setProperty('--lf-accent', theme.accent);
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
  overlay.style.setProperty('--lf-btn-bg', theme.btnBg);
  overlay.style.setProperty('--lf-btn-ink', theme.btnInk);
  overlay.style.setProperty('--lf-btn-hover-bg', theme.hoverBg);
  overlay.style.setProperty('--lf-btn-hover-ink', theme.hoverInk);

  document.body.appendChild(overlay);

  telegramLink.href = telegramUrl;
  // Якщо JS вимкнено або сторінку відкрито без нього, посилання веде прямо в Telegram.
  bookBtn.setAttribute('href', telegramUrl);
  bookBtn.setAttribute('target', '_blank');
  bookBtn.setAttribute('rel', 'noopener');

  var lastFocus = null;
  var closeTimer = null;
  var isSubmitting = false;
  var focusableSelector = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function setViewportHeight() {
    var vv = window.visualViewport;
    var height = vv ? vv.height : window.innerHeight;
    var offsetTop = vv ? vv.offsetTop : 0;
    document.documentElement.style.setProperty('--vvh', Math.max(1, Math.round(height)) + 'px');
    document.documentElement.style.setProperty('--vvo', Math.max(0, Math.round(offsetTop)) + 'px');
  }

  setViewportHeight();
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', setViewportHeight);
    window.visualViewport.addEventListener('scroll', setViewportHeight);
  }
  window.addEventListener('resize', setViewportHeight);
  window.addEventListener('orientationchange', setViewportHeight);

  function setStatus(text, state) {
    statusEl.textContent = text || '';
    if (state) statusEl.setAttribute('data-state', state);
    else statusEl.removeAttribute('data-state');
  }

  function setFieldError(field, text) {
    var input = field === 'name' ? nameInput : contactInput;
    var errorEl = field === 'name' ? nameError : contactError;
    if (text) {
      input.setAttribute('aria-invalid', 'true');
      errorEl.textContent = text;
      errorEl.hidden = false;
    } else {
      input.removeAttribute('aria-invalid');
      errorEl.textContent = '';
      errorEl.hidden = true;
    }
  }

  function clearFieldErrors() {
    setFieldError('name', '');
    setFieldError('contact', '');
  }

  function normalizeText(value) {
    return String(value === null || value === undefined ? '' : value).replace(/\s+/g, ' ').trim();
  }

  function uniquePush(list, value) {
    var text = normalizeText(value);
    if (text && list.indexOf(text) === -1) list.push(text);
  }

  function collectServices() {
    var services = [];
    uniquePush(services, bookBtn.dataset.service);
    uniquePush(services, initialService);

    var nodes = document.querySelectorAll('#services [data-service-option], #services h3, #services .name');
    Array.prototype.forEach.call(nodes, function (node) {
      var explicit = node.getAttribute('data-service-option');
      uniquePush(services, explicit || node.textContent);
    });

    uniquePush(services, FALLBACK_SERVICE);
    return services;
  }

  function collectSlots() {
    var slots = [];
    var buttons = document.querySelectorAll('#slots .slot:not([disabled])');
    Array.prototype.forEach.call(buttons, function (button) {
      var time = normalizeText(button.textContent);
      if (!time) return;
      var dayEl = button.closest('.day') ? button.closest('.day').querySelector('.d') : null;
      var day = dayEl ? normalizeText(dayEl.textContent) : '';
      uniquePush(slots, day ? day + ', ' + time : time);
    });
    return slots;
  }

  function addOption(select, value, label) {
    var option = document.createElement('option');
    option.value = value;
    option.textContent = label || value;
    select.appendChild(option);
  }

  function populateServiceSelect() {
    var services = collectServices();
    var current = normalizeText(bookBtn.dataset.service);
    serviceSelect.innerHTML = '';
    services.forEach(function (service) {
      addOption(serviceSelect, service, service);
    });
    if (!current || services.indexOf(current) === -1) current = services[0];
    serviceSelect.value = current;
  }

  function populateSlotSelect() {
    var slots = collectSlots();
    var current = normalizeText(bookBtn.dataset.slot);
    if (!current) {
      var pressed = document.querySelector('#slots .slot[aria-pressed="true"]:not([disabled])');
      if (pressed) {
        var pressedTime = normalizeText(pressed.textContent);
        var pressedDayEl = pressed.closest('.day') ? pressed.closest('.day').querySelector('.d') : null;
        var pressedDay = pressedDayEl ? normalizeText(pressedDayEl.textContent) : '';
        if (pressedTime) current = pressedDay ? pressedDay + ', ' + pressedTime : pressedTime;
      }
    }

    slotSelect.innerHTML = '';
    addOption(slotSelect, FALLBACK_SLOT, FALLBACK_SLOT);
    slots.forEach(function (slot) {
      addOption(slotSelect, slot, slot);
    });

    if (current) {
      var exists = Array.prototype.some.call(slotSelect.options, function (option) {
        return option.value === current;
      });
      if (!exists) addOption(slotSelect, current, current);
      slotSelect.value = current;
    } else {
      slotSelect.value = FALLBACK_SLOT;
    }
  }

  function populateSelects() {
    populateServiceSelect();
    populateSlotSelect();
  }

  // Клік по картці послуги на сторінці робить її вибраною за замовчуванням у селекті.
  var servicesRoot = document.getElementById('services');
  if (servicesRoot) {
    servicesRoot.addEventListener('click', function (ev) {
      var card = ev.target.closest ? ev.target.closest('.svc, .service, .card') : null;
      if (!card || !servicesRoot.contains(card)) return;
      var nameEl = card.querySelector('[data-service-option], .name, h3');
      if (!nameEl) return;
      var service = normalizeText(nameEl.getAttribute('data-service-option') || nameEl.textContent);
      if (service) bookBtn.dataset.service = service;
    });
  }

  // Автоскрол до активного поля, коли на телефоні відкривається клавіатура.
  [nameInput, contactInput, messageInput, serviceSelect, slotSelect].forEach(function (field) {
    field.addEventListener('focus', function () {
      window.setTimeout(function () {
        if (overlay.hidden) return;
        try {
          field.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
        } catch (err) {
          field.scrollIntoView();
        }
      }, 250);
    });
  });

  // «Далі» на клавіатурі перемикає поля, не відправляючи форму передчасно.
  nameInput.addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
      ev.preventDefault();
      contactInput.focus();
    }
  });
  contactInput.addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
      ev.preventDefault();
      messageInput.focus();
    }
  });

  function onKeydown(ev) {
    if (ev.key === 'Escape' || ev.key === 'Esc') {
      ev.preventDefault();
      closeModal();
      return;
    }
    if (ev.key !== 'Tab') return;

    var items = Array.prototype.filter.call(overlay.querySelectorAll(focusableSelector), function (el) {
      return !el.disabled && el.tabIndex >= 0 && el.offsetParent !== null;
    });
    if (!items.length) return;

    var first = items[0];
    var last = items[items.length - 1];
    var active = document.activeElement;

    if (ev.shiftKey && (active === first || !overlay.contains(active))) {
      ev.preventDefault();
      last.focus();
    } else if (!ev.shiftKey && (active === last || !overlay.contains(active))) {
      ev.preventDefault();
      first.focus();
    }
  }

  function openModal() {
    if (closeTimer) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
    if (!overlay.hidden && overlay.classList.contains('is-open')) return;

    setViewportHeight();
    populateSelects();

    if (!successView.hidden) {
      successView.hidden = true;
      formView.hidden = false;
    }
    clearFieldErrors();
    setStatus('', '');

    lastFocus = document.activeElement;
    overlay.style.pointerEvents = '';
    overlay.hidden = false;
    document.documentElement.classList.add('lf-open');
    document.body.classList.add('lf-open');
    document.addEventListener('keydown', onKeydown);

    requestAnimationFrame(function () {
      overlay.classList.add('is-open');
      window.setTimeout(function () {
        if (!overlay.hidden) nameInput.focus();
      }, reduceMotion ? 0 : 40);
    });
  }

  function closeModal() {
    if (overlay.hidden || isSubmitting) return;

    overlay.classList.remove('is-open');
    overlay.style.pointerEvents = 'none';
    document.documentElement.classList.remove('lf-open');
    document.body.classList.remove('lf-open');
    document.removeEventListener('keydown', onKeydown);

    if (closeTimer) clearTimeout(closeTimer);
    closeTimer = window.setTimeout(function () {
      overlay.hidden = true;
      closeTimer = null;
      if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
    }, reduceMotion ? 0 : 220);
  }

  async function submitLeadForm(data) {
    var button = data.submitBtn;
    var originalText = button ? button.textContent : '';
    if (button) {
      button.disabled = true;
      button.textContent = 'Відправка...';
    }
    setStatus('', '');

    try {
      var res = await fetch('/api/send-lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: data.name,
          contact: data.contact,
          service: data.service,
          slot: data.slot,
          message: data.message,
          page: window.location.pathname,
          website: data.website
        })
      });

      var payload = {};
      try {
        payload = await res.json();
      } catch (parseError) {
        payload = {};
      }
      if (!res.ok) {
        var fallback = (res.status === 404 || res.status === 405)
          ? 'Сервіс заявок недоступний. Напишіть, будь ласка, у Telegram.'
          : 'Помилка відправки';
        throw new Error(payload.error || fallback);
      }
      if (payload.ok !== true) {
        throw new Error('Сервіс заявок недоступний. Напишіть, будь ласка, у Telegram.');
      }
      return true;
    } catch (err) {
      var text = (err && err.message && !(err instanceof TypeError))
        ? err.message
        : 'Щось пішло не так. Спробуйте ще раз або напишіть у Telegram.';
      setStatus(text, 'error');
      return false;
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = originalText;
      }
    }
  }

  function resetFormState() {
    form.reset();
    clearFieldErrors();
    setStatus('', '');
  }

  function showSuccess() {
    resetFormState();
    formView.hidden = true;
    successView.hidden = false;
    window.setTimeout(function () {
      if (!overlay.hidden) successCloseBtn.focus();
    }, reduceMotion ? 0 : 60);
  }

  function charLength(value) {
    return Array.from(String(value)).length;
  }

  function validateContact(value) {
    var contact = value.trim();
    if (charLength(contact) < 5) {
      return 'Вкажіть телефон або @telegram (мінімум 5 символів).';
    }
    var isTelegram = /^@[A-Za-z0-9_]{4,}$/.test(contact);
    var digits = (contact.match(/\d/g) || []).length;
    var isPhone = /^[+\d(][\d\s\-().]*$/.test(contact) && digits >= 5;
    if (!isTelegram && !isPhone) {
      return 'Вкажіть телефон або @telegram у коректному форматі.';
    }
    return '';
  }

  bookBtn.addEventListener('click', function (ev) {
    ev.preventDefault();
    openModal();
  });

  closeBtn.addEventListener('click', closeModal);
  successCloseBtn.addEventListener('click', closeModal);

  overlay.addEventListener('mousedown', function (ev) {
    if (ev.target === overlay) closeModal();
  });

  form.addEventListener('submit', async function (ev) {
    ev.preventDefault();
    if (isSubmitting) return;

    var name = nameInput.value.trim();
    var contact = contactInput.value.trim();
    var comment = messageInput.value.trim();

    clearFieldErrors();
    setStatus('', '');

    var firstInvalid = null;
    if (charLength(name) < 2) {
      setFieldError('name', 'Вкажіть ім\'я (мінімум 2 символи).');
      firstInvalid = firstInvalid || nameInput;
    }

    var contactErrorText = validateContact(contact);
    if (contactErrorText) {
      setFieldError('contact', contactErrorText);
      firstInvalid = firstInvalid || contactInput;
    }

    if (firstInvalid) {
      firstInvalid.focus();
      return;
    }

    var service = (serviceSelect.value || '').trim();
    var slot = (slotSelect.value || '').trim();

    isSubmitting = true;
    var ok = await submitLeadForm({
      name: name,
      contact: contact,
      service: service,
      slot: slot,
      message: comment,
      website: websiteInput.value,
      submitBtn: submitBtn
    });
    isSubmitting = false;

    if (ok) showSuccess();
  });

  [nameInput, contactInput].forEach(function (input) {
    input.addEventListener('input', function () {
      var field = input === nameInput ? 'name' : 'contact';
      setFieldError(field, '');
      if (statusEl.getAttribute('data-state') === 'error') setStatus('', '');
    });
  });

  populateSelects();
})();
