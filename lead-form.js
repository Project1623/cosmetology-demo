/* Модальна форма заявки + відправка на /api/send-lead (Vercel Serverless). */
(function () {
  'use strict';

  var bookBtn = document.getElementById('bookBtn');
  if (!bookBtn) return;

  var TG = document.body.dataset.tg || 'cutzyvibe';
  var telegramUrl = 'https://t.me/' + TG;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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
      '<div class="lf-eyebrow">Онлайн-запис</div>',
      '<h2 class="lf-title" id="lf-title">Залишити заявку</h2>',
      '<p class="lf-desc" id="lf-desc">Оберіть час у розкладі або просто залиште контакт — я зв\'яжуся з вами в Telegram і підтверджу запис.</p>',
      '<div class="lf-slot" data-lead-slot hidden></div>',
      '<form class="lf-form" data-lead-form novalidate>',
        '<div class="lf-field">',
          '<label for="lf-name">Ім\'я</label>',
          '<input id="lf-name" name="name" type="text" autocomplete="name" placeholder="Як до вас звертатися" maxlength="100" required>',
        '</div>',
        '<div class="lf-field">',
          '<label for="lf-contact">Телефон або Telegram</label>',
          '<input id="lf-contact" name="contact" type="text" autocomplete="tel" placeholder="+380… або @nickname" maxlength="200" required>',
        '</div>',
        '<div class="lf-field">',
          '<label for="lf-message">Коментар <span>необов\'язково</span></label>',
          '<textarea id="lf-message" name="message" rows="3" placeholder="Послуга, побажання, зручний час" maxlength="1500"></textarea>',
        '</div>',
        '<p class="lf-status" data-lead-status role="status" aria-live="polite"></p>',
        '<div class="lf-actions">',
          '<button class="lf-submit" type="submit" data-lead-submit>Надіслати заявку</button>',
          '<a class="lf-alt" data-lead-telegram href="#" target="_blank" rel="noopener">Написати в Telegram</a>',
        '</div>',
      '</form>',
    '</div>'
  ].join('');

  var form = overlay.querySelector('[data-lead-form]');
  var closeBtn = overlay.querySelector('[data-lead-close]');
  var slotEl = overlay.querySelector('[data-lead-slot]');
  var statusEl = overlay.querySelector('[data-lead-status]');
  var nameInput = overlay.querySelector('#lf-name');
  var contactInput = overlay.querySelector('#lf-contact');
  var messageInput = overlay.querySelector('#lf-message');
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

  function setStatus(text, state) {
    statusEl.textContent = text || '';
    if (state) statusEl.setAttribute('data-state', state);
    else statusEl.removeAttribute('data-state');
  }

  function onKeydown(ev) {
    if (ev.key === 'Escape' || ev.key === 'Esc') {
      ev.preventDefault();
      closeModal();
      return;
    }
    if (ev.key !== 'Tab') return;

    var items = Array.prototype.filter.call(overlay.querySelectorAll(focusableSelector), function (el) {
      return !el.disabled && el.offsetParent !== null;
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

    if (form.dataset.sent === '1') {
      form.reset();
      delete form.dataset.sent;
    }
    nameInput.removeAttribute('aria-invalid');
    contactInput.removeAttribute('aria-invalid');
    setStatus('', '');

    var slot = (bookBtn.dataset.slot || '').trim();
    if (slot) {
      slotEl.textContent = 'Обраний час: ' + slot;
      slotEl.hidden = false;
    } else {
      slotEl.textContent = '';
      slotEl.hidden = true;
    }

    lastFocus = document.activeElement;
    overlay.style.pointerEvents = '';
    overlay.hidden = false;
    document.documentElement.classList.add('lf-open');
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
    document.removeEventListener('keydown', onKeydown);

    if (closeTimer) clearTimeout(closeTimer);
    closeTimer = window.setTimeout(function () {
      overlay.hidden = true;
      closeTimer = null;
      if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
    }, reduceMotion ? 0 : 220);
  }

  async function submitLeadForm({ name, contact, message, submitBtn: button, statusEl: status }) {
    var originalText = button ? button.textContent : '';
    if (button) {
      button.disabled = true;
      button.textContent = 'Відправка...';
    }
    if (status) {
      status.textContent = '';
      status.removeAttribute('data-state');
    }

    try {
      var res = await fetch('/api/send-lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name,
          contact: contact,
          message: message,
          page: window.location.pathname
        })
      });

      var data = {};
      try {
        data = await res.json();
      } catch (parseError) {
        data = {};
      }
      if (!res.ok) {
        var fallback = (res.status === 404 || res.status === 405)
          ? 'Сервіс заявок недоступний. Напишіть, будь ласка, у Telegram.'
          : 'Помилка відправки';
        throw new Error(data.error || fallback);
      }
      if (data.ok !== true) {
        throw new Error('Сервіс заявок недоступний. Напишіть, будь ласка, у Telegram.');
      }

      if (status) {
        status.textContent = 'Дякуємо! Заявку надіслано.';
        status.setAttribute('data-state', 'success');
      }
      return true;
    } catch (err) {
      if (status) {
        var text = (err && err.message && !(err instanceof TypeError))
          ? err.message
          : 'Щось пішло не так. Спробуйте ще раз або напишіть у Telegram.';
        status.textContent = text;
        status.setAttribute('data-state', 'error');
      }
      return false;
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = originalText;
      }
    }
  }

  bookBtn.addEventListener('click', function (ev) {
    ev.preventDefault();
    openModal();
  });

  closeBtn.addEventListener('click', closeModal);

  overlay.addEventListener('mousedown', function (ev) {
    if (ev.target === overlay) closeModal();
  });

  form.addEventListener('submit', async function (ev) {
    ev.preventDefault();
    if (isSubmitting) return;

    var name = nameInput.value.trim();
    var contact = contactInput.value.trim();
    var comment = messageInput.value.trim();

    nameInput.removeAttribute('aria-invalid');
    contactInput.removeAttribute('aria-invalid');

    if (name.length < 2) {
      nameInput.setAttribute('aria-invalid', 'true');
      setStatus('Вкажіть ім\'я (мінімум 2 символи).', 'error');
      nameInput.focus();
      return;
    }
    if (contact.length < 3) {
      contactInput.setAttribute('aria-invalid', 'true');
      setStatus('Вкажіть телефон або Telegram (мінімум 3 символи).', 'error');
      contactInput.focus();
      return;
    }

    var service = (bookBtn.dataset.service || '').trim();
    var slot = (bookBtn.dataset.slot || '').trim();
    var lines = [];
    if (service) lines.push('Послуга: ' + service);
    if (slot) lines.push('Бажаний час: ' + slot);
    if (comment) lines.push('Коментар: ' + comment);

    isSubmitting = true;
    var ok = await submitLeadForm({
      name: name,
      contact: contact,
      message: lines.join('\n'),
      submitBtn: submitBtn,
      statusEl: statusEl
    });
    isSubmitting = false;

    if (ok) {
      form.dataset.sent = '1';
      form.reset();
      nameInput.removeAttribute('aria-invalid');
      contactInput.removeAttribute('aria-invalid');
    }
  });

  [nameInput, contactInput].forEach(function (input) {
    input.addEventListener('input', function () {
      input.removeAttribute('aria-invalid');
      if (statusEl.getAttribute('data-state') === 'error') setStatus('', '');
    });
  });
})();
