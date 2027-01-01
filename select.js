/* Плавні випадаючі списки замість системних.
   Справжній <select> лишається у формі (значення, name, required, change),
   тому код відправки заявки міняти не треба.
   Не чіпати якийсь список: <select data-native> */
(() => {
  if (!HTMLElement.prototype.showPopover || !Element.prototype.animate) return; // старий браузер: лишаємо звичайний

  const EASE = 'cubic-bezier(.32,.72,0,1)';
  const OUT = 'cubic-bezier(.4,0,1,1)';
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const ms = (t) => (calm.matches ? 1 : t);

  const css = document.createElement('style');
  css.textContent = `
  .dd-native{position:absolute!important;width:1px!important;height:1px!important;min-height:0!important;
    padding:0!important;margin:0!important;border:0!important;opacity:0!important;pointer-events:none!important}
  .dd-btn{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;box-sizing:border-box;
    cursor:pointer;text-align:left;-webkit-tap-highlight-color:transparent;outline:none;
    transition:border-color .2s,box-shadow .2s,background-color .2s}
  .dd-btn:focus-visible,.dd-btn[aria-expanded=true]{border-color:var(--dd-accent,#3f5c47)!important;
    box-shadow:0 0 0 3px color-mix(in srgb,var(--dd-accent,#3f5c47) 18%,transparent)}
  .dd-btn:disabled{opacity:.5;cursor:default}
  .dd-text{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
  .dd-btn svg{flex:none;width:16px;height:16px;transition:transform .34s ${EASE}}
  .dd-btn[aria-expanded=true] svg{transform:rotate(180deg)}
  .dd-list{position:fixed;inset:auto;margin:0;padding:6px;box-sizing:border-box;overflow-y:auto;
    overscroll-behavior:contain;border:1px solid var(--dd-line,#e4e1da);border-radius:18px;
    background:var(--dd-bg,#fffdf9);color:var(--dd-ink,#23241f);box-shadow:0 18px 40px -12px #1d22192e}
  .dd-opt{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:46px;
    padding:10px 14px;border-radius:12px;cursor:pointer;line-height:1.3;user-select:none;
    -webkit-tap-highlight-color:transparent;transition:background-color .15s}
  .dd-opt.on{background:color-mix(in srgb,var(--dd-accent,#3f5c47) 10%,transparent)}
  .dd-opt[aria-selected=true]{color:var(--dd-accent,#3f5c47);font-weight:600}
  .dd-opt[aria-selected=true]::after{content:'✓';flex:none}
  .dd-opt[aria-disabled=true]{opacity:.4;cursor:default}`;
  document.head.append(css);

  let opened = null; // одночасно відкритий тільки один
  let uid = 0;
  const all = new Set();

  function enhance(sel) {
    if (sel.dataset.dd || sel.multiple || sel.size > 1 || 'native' in sel.dataset) return;
    sel.dataset.dd = '1';
    const id = 'dd' + ++uid;
    const look = getComputedStyle(sel); // переносимо вигляд вашого поля на кнопку
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dd-btn';
    for (const p of ['font-family','font-size','font-weight','letter-spacing','color','background-color',
      'border-top-width','border-top-style','border-top-color','border-radius',
      'padding-top','padding-bottom','padding-left','margin-top','margin-bottom'])
      btn.style.setProperty(p, look.getPropertyValue(p));
    btn.style.borderWidth = look.borderTopWidth;
    btn.style.borderStyle = look.borderTopStyle;
    btn.style.borderColor = look.borderTopColor;
    btn.style.paddingRight = '14px';
    btn.style.minHeight = parseFloat(look.height) > 20 ? look.height : '48px';
    btn.innerHTML = '<span class="dd-text"></span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
    const text = btn.firstChild;
    const list = document.createElement('div');
    list.className = 'dd-list';
    list.popover = 'manual'; // верхній шар: список не обріжеться краями модального вікна
    list.id = id;
    list.setAttribute('role', 'listbox');
    for (const [k, v] of [['role','combobox'], ['aria-haspopup','listbox'], ['aria-expanded','false'], ['aria-controls', id]])
      btn.setAttribute(k, v);
    const label = sel.labels?.[0];
    const name = sel.getAttribute('aria-label') ||
      [...(label?.childNodes || [])].filter((n) => n !== sel).map((n) => n.textContent).join(' ').trim();
    if (name) { btn.setAttribute('aria-label', name); list.setAttribute('aria-label', name); }

    sel.classList.add('dd-native');
    sel.tabIndex = -1;
    sel.after(btn, list);

    let active = -1;
    let shut = null; // анімація закриття, яку можна перервати

    const sync = () => {
      const t = sel.options[sel.selectedIndex]?.text ?? '';
      if (text.textContent !== t) text.textContent = t;
      btn.disabled = sel.disabled;
    };

    // якщо ваш код сам ставить значення (наприклад, клік по часу в розкладі), напис оновиться
    for (const prop of ['value', 'selectedIndex']) {
      const d = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, prop);
      Object.defineProperty(sel, prop, {
        configurable: true,
        get() { return d.get.call(this); },
        set(v) { d.set.call(this, v); sync(); },
      });
    }

    const place = () => {
      const r = btn.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const vh = window.visualViewport?.height ?? innerHeight;
      const w = Math.min(Math.max(r.width, 260), vw - 24);
      const below = vh - r.bottom - 16;
      const above = r.top - 16;
      list.style.width = w + 'px';
      list.style.maxHeight = 'none';
      const need = list.scrollHeight + 2;
      const up = need > below && above > below;
      const h = Math.min(need, up ? above : below, 380);
      list.style.maxHeight = h + 'px';
      list.style.left = Math.max(12, Math.min(r.left, vw - w - 12)) + 'px';
      list.style.top = (up ? r.top - h - 8 : r.bottom + 8) + 'px';
      return up;
    };

    const mark = (i, scroll) => {
      active = i;
      [...list.children].forEach((o, n) => o.classList.toggle('on', n === i));
      const o = list.children[i];
      if (!o) return;
      btn.setAttribute('aria-activedescendant', o.id);
      if (scroll) o.scrollIntoView({ block: 'nearest' });
    };

    // кадри: список "виростає" з поля; від’ємні відступи, щоб не обрізати тінь
    const frames = (up) => [
      { clipPath: up ? 'inset(100% 0 0 0 round 18px)' : 'inset(0 0 100% 0 round 18px)',
        transform: `translateY(${up ? 10 : -10}px) scale(.97)`, opacity: 0 },
      { clipPath: 'inset(-60px -60px -60px -60px round 18px)', transform: 'none', opacity: 1 },
    ];
    let up = false;

    const open = () => {
      if (btn.disabled) return;
      opened?.close();
      shut?.cancel();
      shut = null;
      list.replaceChildren(...[...sel.options].map((o, i) => {
        const el = document.createElement('div');
        el.className = 'dd-opt';
        el.id = id + '-' + i;
        el.setAttribute('role', 'option');
        el.setAttribute('aria-selected', i === sel.selectedIndex);
        if (o.disabled) el.setAttribute('aria-disabled', 'true');
        el.textContent = o.text; // тільки textContent, HTML не вставляється
        return el;
      }));
      list.style.font = getComputedStyle(btn).font;
      list.style.pointerEvents = '';
      if (!list.matches(':popover-open')) list.showPopover();
      btn.setAttribute('aria-expanded', 'true');
      up = place();
      list.style.transformOrigin = up ? 'bottom' : 'top';
      list.animate(frames(up), { duration: ms(360), easing: EASE });
      [...list.children].forEach((o, i) =>
        o.animate([{ opacity: 0, translate: `0 ${up ? 8 : -8}px` }, { opacity: o.ariaDisabled ? 0.4 : 1, translate: '0 0' }],
          { duration: ms(300), delay: ms(40 + Math.min(i, 8) * 28), easing: EASE, fill: 'backwards' }));
      mark(sel.selectedIndex, true);
      opened = self;
    };

    const close = () => {
      if (btn.getAttribute('aria-expanded') !== 'true') return;
      btn.setAttribute('aria-expanded', 'false');
      btn.removeAttribute('aria-activedescendant');
      list.style.pointerEvents = 'none';
      if (opened === self) opened = null;
      const [from, to] = frames(up);
      shut = list.animate([to, from], { duration: ms(180), easing: OUT, fill: 'forwards' });
      shut.onfinish = () => { list.hidePopover(); shut.cancel(); shut = null; };
    };

    const pick = (i) => {
      const o = sel.options[i];
      if (!o || o.disabled) return;
      const changed = i !== sel.selectedIndex;
      sel.selectedIndex = i;
      [...list.children].forEach((el, n) => el.setAttribute('aria-selected', n === i));
      close();
      if (!changed) return;
      sel.dispatchEvent(new Event('input', { bubbles: true }));
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      text.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
        { duration: ms(280), easing: EASE });
    };

    const move = (from, d) => {
      for (let i = from + d; i >= 0 && i < sel.options.length; i += d)
        if (!sel.options[i].disabled) return mark(i, true);
    };

    btn.addEventListener('click', (e) => {
      e.preventDefault();
      btn.getAttribute('aria-expanded') === 'true' ? close() : open();
    });
    btn.addEventListener('keydown', (e) => {
      const isOpen = btn.getAttribute('aria-expanded') === 'true';
      const k = e.key;
      if (!isOpen) {
        if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); open(); }
        return;
      }
      if (k === 'Tab') return close();
      if (!['ArrowDown','ArrowUp','Home','End','Enter',' ','Escape'].includes(k)) return;
      e.preventDefault();
      e.stopPropagation(); // Escape закриває список, а не всю форму
      if (k === 'ArrowDown') move(active, 1);
      else if (k === 'ArrowUp') move(active, -1);
      else if (k === 'Home') move(-1, 1);
      else if (k === 'End') move(sel.options.length, -1);
      else if (k === 'Escape') close();
      else pick(active);
    });
    list.addEventListener('click', (e) => {
      e.preventDefault(); // щоб <label> навколо не "перенаправив" клік
      const o = e.target.closest('.dd-opt');
      if (o) pick([...list.children].indexOf(o));
    });
    list.addEventListener('pointerover', (e) => {
      const o = e.target.closest('.dd-opt');
      if (o && e.pointerType === 'mouse') mark([...list.children].indexOf(o), false);
    });
    list.addEventListener('mousedown', (e) => e.preventDefault()); // фокус лишається на кнопці

    sel.addEventListener('change', sync);
    sel.addEventListener('focus', () => btn.focus()); // наприклад, клік по підпису поля
    sel.addEventListener('invalid', () => btn.focus());
    sel.form?.addEventListener('reset', () => setTimeout(sync));

    const self = { sel, btn, list, close, place, sync };
    all.add(self);
    sync();
  }

  // клік поза списком закриває його
  document.addEventListener('pointerdown', (e) => {
    if (opened && !opened.btn.contains(e.target) && !opened.list.contains(e.target)) opened.close();
  }, true);
  document.addEventListener('click', () => setTimeout(() => all.forEach((s) => s.sync())));
  const follow = (e) => { if (opened && !opened.list.contains(e.target)) opened.place(); };
  addEventListener('scroll', follow, true);
  addEventListener('resize', follow);

  // списки, які з’являються пізніше (форма в модалці), теж підхоплюємо
  const scan = () => {
    for (const s of all) if (!s.sel.isConnected) { s.list.remove(); s.btn.remove(); all.delete(s); }
    if (opened && !opened.btn.checkVisibility?.()) opened.close();
    document.querySelectorAll('select:not([data-dd])').forEach(enhance);
  };
  const start = () => {
    scan();
    new MutationObserver(scan).observe(document.body,
      { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class', 'open'] });
  };
  document.readyState === 'loading' ? addEventListener('DOMContentLoaded', start) : start();
})();
