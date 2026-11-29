/**
 * app.js — Ccino's Homepage: рендер, события и интерфейс.
 *
 * Зависит от storage.js (window.CcinoStorage) и dnd.js (window.CcinoDnD).
 *
 * Поток данных простой: `state` — единственный источник истины.
 * Любое изменение -> commit() -> сохранение в localStorage + render().
 * Пользовательский ввод никогда не попадает в innerHTML: DOM строится
 * через h() и textContent.
 */
(function () {
  'use strict';

  const Storage = window.CcinoStorage;
  const DnD = window.CcinoDnD;

  /* ------------------------------------------------------------------ */
  /* Константы                                                           */
  /* ------------------------------------------------------------------ */

  const ENGINES = {
    google: { name: 'Google', badge: 'G', placeholder: 'Поиск в Google', url: 'https://www.google.com/search?q=' },
    yandex: { name: 'Яндекс', badge: 'Я', placeholder: 'Поиск в Яндексе', url: 'https://yandex.ru/search/?text=' },
  };

  const THEMES = {
    dark: { label: 'Тёмная', icon: 'moon' },
    light: { label: 'Светлая', icon: 'sun' },
    system: { label: 'Системная', icon: 'monitor' },
  };
  const THEME_ORDER = ['dark', 'light', 'system'];

  /** Встроенные фоны; список id для валидации — BG_PRESETS в storage.js. */
  const BACKGROUNDS = { dusk: 'Сумерки', aurora: 'Сияние', waves: 'Волны', nebula: 'Туманность', none: 'Без фона' };
  const PARALLAX_SHIFT = 15;    // максимальный сдвиг, px
  const PARALLAX_SCALE = 1.06;  // запас, чтобы при сдвиге не было пустых краёв

  const EMOJI = ['🔗', '💼', '📁', '📝', '📚', '🎵', '🎬', '🛒', '⭐', '🧪'];

  /** Иконки (stroke, viewBox 24). Константы — безопасно вставлять разметкой. */
  const ICONS = {
    focus: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.3"/>',
    edit: '<path d="M4 20h4L19 9a2.83 2.83 0 0 0-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/>',
    monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    settings: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    chevron: '<path d="M6 9l6 6 6-6"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    upload: '<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>',
    reset: '<path d="M4 12a8 8 0 1 0 2.34-5.66L4 8.5"/><path d="M4 4v4.5h4.5"/>',
    briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/>',
  };

  /* ------------------------------------------------------------------ */
  /* Состояние                                                           */
  /* ------------------------------------------------------------------ */

  let state = null;                         // сохраняемые данные
  const ui = { editMode: false, filter: '' }; // временное состояние интерфейса
  const els = {};                           // кэш DOM-узлов
  const dialogStack = [];                   // открытые <dialog>, верхний — последний
  let editing = null;                       // { linkId, ownFocus } в редакторе ссылки
  let storageWarned = false;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  // Параллакс — только с мышью и на широком экране.
  const parallaxMedia = window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 641px)');
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)');

  /* ------------------------------------------------------------------ */
  /* DOM-хелперы                                                         */
  /* ------------------------------------------------------------------ */

  /**
   * Создаёт элемент: h('a', { class: 'x', href, onclick }, ...children).
   * Атрибуты со значением null/false пропускаются; строки-дети — текст.
   */
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const [key, value] of Object.entries(attrs)) {
        if (value == null || value === false) continue;
        if (key === 'class') el.className = value;
        else if (key === 'text') el.textContent = value;
        else if (key === 'dataset') Object.assign(el.dataset, value);
        else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
        else el.setAttribute(key, value === true ? '' : value);
      }
    }
    for (const child of children.flat()) {
      if (child == null || child === false) continue;
      el.append(child instanceof Node ? child : String(child));
    }
    return el;
  }

  function icon(name, extraClass) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'icon' + (extraClass ? ' ' + extraClass : ''));
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = ICONS[name] || '';
    return svg;
  }

  /** Заменяет статические <span data-icon="..."> в разметке на SVG. */
  function hydrateIcons(root) {
    root.querySelectorAll('[data-icon]').forEach((el) => el.replaceWith(icon(el.dataset.icon, el.className)));
  }

  const norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').trim();
  const hostOf = (url) => Storage.hostname(url);

  function plural(n, forms) {
    const m10 = n % 10;
    const m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return forms[0];
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return forms[1];
    return forms[2];
  }

  function findCategory(id) {
    return state.categories.find((c) => c.id === id) || null;
  }

  function findLink(id) {
    for (const cat of state.categories) {
      const index = cat.links.findIndex((l) => l.id === id);
      if (index !== -1) return { cat, link: cat.links[index], index };
    }
    return null;
  }

  /* ------------------------------------------------------------------ */
  /* Сохранение                                                          */
  /* ------------------------------------------------------------------ */

  function persist() {
    if (!Storage.save(state) && !storageWarned) {
      storageWarned = true;
      toast('Не удалось сохранить: хранилище браузера недоступно или переполнено', { type: 'error' });
    }
  }

  /** Сохранить и перерисовать доску. */
  function commit() {
    persist();
    render();
  }

  /* ------------------------------------------------------------------ */
  /* Тема                                                                */
  /* ------------------------------------------------------------------ */

  function applyTheme() {
    const t = state.settings.theme;
    const resolved = t === 'system' ? (prefersDark.matches ? 'dark' : 'light') : t;
    document.documentElement.dataset.theme = resolved;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = resolved === 'light' ? '#f5f5f7' : '#0e0f12';
    updateThemeButton();
    applyBackground(); // у фона и затемнения свой вариант для каждой темы
  }

  function updateThemeButton() {
    const meta = THEMES[state.settings.theme];
    const btn = els.themeToggle;
    btn.querySelector('.icon').replaceWith(icon(meta.icon));
    btn.title = `Тема: ${meta.label} (Alt+T)`;
    btn.setAttribute('aria-label', `Тема: ${meta.label}. Нажмите, чтобы сменить`);
  }

  function setTheme(theme) {
    if (!THEMES[theme]) return;
    state.settings.theme = theme;
    persist();
    applyTheme();
    syncSettingsControls();
  }

  function cycleTheme() {
    const next = THEME_ORDER[(THEME_ORDER.indexOf(state.settings.theme) + 1) % THEME_ORDER.length];
    setTheme(next);
    toast('Тема: ' + THEMES[next].label);
  }

  /* ------------------------------------------------------------------ */
  /* Фон                                                                 */
  /* ------------------------------------------------------------------ */

  const isLight = () => document.documentElement.dataset.theme === 'light';
  const presetSrc = (id) => (id === 'none' ? '' : `assets/img/bg/${id}${isLight() ? '-light' : ''}.svg`);

  let shownBg = null; // src показанной или загружаемой картинки

  function applyBackground() {
    const bg = state.settings.background;
    const custom = bg.source === 'custom';
    document.documentElement.classList.toggle('has-custom-bg', custom);
    applyBackgroundLevels(bg.overlay, bg.blur);
    showBackground(custom ? bg.image : presetSrc(bg.preset), custom ? presetSrc(bg.preset) : null);
    updateParallax();
  }

  function applyBackgroundLevels(overlay, blur) {
    const { style } = document.documentElement;
    style.setProperty('--bg-overlay', String(overlay / 100));
    style.setProperty('--bg-blur', blur + 'px');
  }

  /** Плавно меняет картинку. fallback показывается, если src не загрузился. */
  function showBackground(src, fallback) {
    if (src === shownBg) return;
    shownBg = src;

    const dropOthers = (keep) => {
      for (const el of [...els.bgImage.children]) {
        if (el === keep || el.dataset.leaving) continue;
        el.dataset.leaving = '1';
        // Старая картинка остаётся под новой, пока та проявляется.
        if (!keep) el.classList.remove('is-loaded');
        setTimeout(() => el.remove(), 650);
      }
    };
    if (!src) { dropOthers(null); return; }

    const img = h('img', { alt: '', draggable: 'false', referrerpolicy: 'no-referrer' });
    img.addEventListener('load', () => {
      if (shownBg !== src || img.dataset.leaving) { img.remove(); return; }
      void img.offsetWidth; // чтобы сработал transition
      img.classList.add('is-loaded');
      dropOthers(img);
    });
    img.addEventListener('error', () => {
      img.remove();
      if (shownBg === src && fallback != null) showBackground(fallback, null);
    });
    els.bgImage.append(img);
    img.src = src;
  }

  /* Параллакс: цель задаёт мышь, кадры догоняют её и останавливаются сами. */
  const parallax = { on: false, frame: 0, last: 0, x: 0, y: 0, tx: 0, ty: 0 };

  function parallaxFrame(now) {
    const p = parallax;
    const dt = Math.max(0, Math.min(now - p.last, 50));
    p.last = now;
    const k = 1 - Math.exp(-dt / 140); // одинаковая плавность при 60 и 144 Гц
    p.x += (p.tx - p.x) * k;
    p.y += (p.ty - p.y) * k;
    const done = Math.abs(p.tx - p.x) < 0.05 && Math.abs(p.ty - p.y) < 0.05;
    if (done) { p.x = p.tx; p.y = p.ty; }
    els.bgMove.style.transform = `translate3d(${p.x.toFixed(2)}px, ${p.y.toFixed(2)}px, 0) scale(${PARALLAX_SCALE})`;
    p.frame = done ? 0 : requestAnimationFrame(parallaxFrame);
  }

  function moveParallax(tx, ty) {
    const p = parallax;
    p.tx = tx;
    p.ty = ty;
    if (p.frame) return;
    p.last = performance.now();
    p.frame = requestAnimationFrame(parallaxFrame);
  }

  function onParallaxPointer(e) {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    // В маленьком окне запас от scale меньше 15px — ограничиваем сдвиг им.
    const limit = (size) => Math.min(PARALLAX_SHIFT, size * (PARALLAX_SCALE - 1) / 2);
    const ratio = (pos, size) => Math.max(-1, Math.min(1, 1 - (2 * pos) / size));
    moveParallax(ratio(e.clientX, width) * limit(width), ratio(e.clientY, height) * limit(height));
  }

  const resetParallax = () => moveParallax(0, 0);
  const parallaxAvailable = () => parallaxMedia.matches && !reducedMotion.matches;

  function updateParallax() {
    const on = state.settings.background.parallax && parallaxAvailable();
    if (on === parallax.on) return;
    parallax.on = on;
    const method = on ? 'addEventListener' : 'removeEventListener';
    window[method]('pointermove', onParallaxPointer, { passive: true });
    window[method]('resize', resetParallax);
    document.documentElement[method]('pointerleave', resetParallax);
    els.bgMove.style.willChange = on ? 'transform' : '';
    if (!on) resetParallax();
  }

  /* ------------------------------------------------------------------ */
  /* Часы                                                                */
  /* ------------------------------------------------------------------ */

  const timeFmt = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const dateFmt = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });

  function tick() {
    const now = new Date();
    const time = timeFmt.format(now);
    if (els.clock.textContent !== time) {
      els.clock.textContent = time;
      els.clock.dateTime = now.toISOString();
    }
    const date = dateFmt.format(now);
    if (els.date.textContent !== date) els.date.textContent = date;
  }

  /* ------------------------------------------------------------------ */
  /* Поиск в интернете                                                   */
  /* ------------------------------------------------------------------ */

  const otherEngine = () => (state.settings.defaultSearch === 'google' ? 'yandex' : 'google');

  function setEngine(key) {
    if (!ENGINES[key]) return;
    state.settings.defaultSearch = key;
    persist();
    updateEngineUI(true);
    syncSettingsControls();
  }

  function updateEngineUI(animate) {
    const key = state.settings.defaultSearch;
    const engine = ENGINES[key];
    els.searchForm.dataset.engine = key;
    els.engineBadge.textContent = engine.badge;
    els.searchInput.placeholder = engine.placeholder;
    els.engineToggle.title = `${engine.name} — нажмите или Tab, чтобы сменить`;
    els.engineToggle.setAttribute('aria-label', `Поисковик: ${engine.name}. Нажмите, чтобы сменить`);
    if (animate) restartAnimation(els.engineToggle, 'is-switching');
  }

  function runSearch(engineKey, newTab) {
    const q = els.searchInput.value.trim();
    if (!q) { els.searchInput.focus(); return; }
    // Явный адрес открываем напрямую.
    const target = /^https?:\/\/\S+$/i.test(q) ? q : ENGINES[engineKey].url + encodeURIComponent(q);
    if (newTab) window.open(target, '_blank', 'noopener');
    else window.location.assign(target);
  }

  function bindSearch() {
    els.searchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      runSearch(state.settings.defaultSearch, false);
    });
    els.engineToggle.addEventListener('click', () => {
      setEngine(otherEngine());
      els.searchInput.focus();
    });
    els.searchInput.addEventListener('keydown', (e) => {
      const plain = !e.altKey && !e.ctrlKey && !e.metaKey;
      if (e.key === 'Tab' && plain && !e.shiftKey) {
        e.preventDefault();
        setEngine(otherEngine());
      } else if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        runSearch(e.shiftKey ? otherEngine() : state.settings.defaultSearch, e.ctrlKey || e.metaKey);
      } else if (e.key === 'Escape' && els.searchInput.value) {
        e.preventDefault();
        els.searchInput.value = '';
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Режимы                                                              */
  /* ------------------------------------------------------------------ */

  /** Видна ли ссылка с учётом режима концентрации. */
  function isVisibleInFocus(cat, link) {
    return !state.settings.focusMode || cat.isWork || link.showInFocus;
  }

  function setFocusMode(on) {
    if (state.settings.focusMode === on) return;
    state.settings.focusMode = on;
    commit();
    restartAnimation(els.categories, 'is-switching');
    syncSettingsControls();
    toast(on ? 'Режим концентрации включён' : 'Режим концентрации выключен');
  }

  function setEditMode(on) {
    if (ui.editMode === on) return;
    ui.editMode = on;
    render();
    syncSettingsControls();
    if (on) toast('Нажмите на ссылку, чтобы изменить её, или перетащите на новое место');
  }

  /* ------------------------------------------------------------------ */
  /* Рендер доски                                                        */
  /* ------------------------------------------------------------------ */

  function render() {
    const { focusMode } = state.settings;
    document.body.classList.toggle('is-focus', focusMode);
    document.body.classList.toggle('is-editing', ui.editMode);
    els.focusToggle.setAttribute('aria-pressed', String(focusMode));
    els.editToggle.setAttribute('aria-pressed', String(ui.editMode));
    els.focusBadge.hidden = !focusMode;
    els.editBadge.hidden = !ui.editMode;
    hideTooltip();

    const frag = document.createDocumentFragment();
    state.categories.forEach((cat, i) => {
      const links = cat.links.filter((l) => isVisibleInFocus(cat, l));
      // В фокусе прячем категории без видимых ссылок (рабочую оставляем при редактировании).
      if (focusMode && !links.length && !(ui.editMode && cat.isWork)) return;
      frag.append(renderCategory(cat, links, i));
    });
    if (ui.editMode) {
      frag.append(h('button', { type: 'button', class: 'cat-new', onclick: () => openSettings({ focusAddCategory: true }) },
        icon('plus'), 'Новая категория'));
    }
    els.categories.replaceChildren(frag);
    applyFilter();
  }

  function renderCategory(cat, links, index) {
    const bodyId = 'cat-body-' + cat.id;
    const block = h('section', {
      class: 'category' + (cat.collapsed ? ' is-collapsed' : ''),
      style: `--i:${index}`,
      'aria-label': cat.name,
      dataset: { categoryId: cat.id },
    },
      h('header', { class: 'cat-head' },
        h('button', {
          type: 'button',
          class: 'cat-toggle',
          'aria-expanded': String(!cat.collapsed),
          'aria-controls': bodyId,
          onclick: (e) => toggleCollapse(cat.id, e.currentTarget.closest('.category')),
        },
          icon('chevron', 'cat-chevron'),
          h('span', { class: 'cat-name', text: cat.name }),
          cat.isWork ? h('span', { class: 'cat-work', title: 'Рабочая категория — видна в режиме концентрации' }, icon('briefcase')) : null,
          h('span', { class: 'cat-count' })
        ),
        h('button', {
          type: 'button',
          class: 'icon-btn sm cat-add',
          title: 'Добавить ссылку',
          'aria-label': `Добавить ссылку в «${cat.name}»`,
          onclick: () => openLinkEditor(null, cat.id),
        }, icon('plus'))
      ),
      h('div', { class: 'cat-body', id: bodyId },
        h('div', { class: 'cat-inner' },
          h('div', { class: 'link-list' }, links.map(renderLink)),
          links.length ? null : h('p', { class: 'cat-empty', text: 'Пока пусто' }),
          h('button', { type: 'button', class: 'link-add', onclick: () => openLinkEditor(null, cat.id) },
            icon('plus'), 'Добавить ссылку')
        )
      )
    );
    return block;
  }

  function renderLink(link) {
    return h('div', { class: 'link-item', dataset: { linkId: link.id } },
      h('a', {
        class: 'link',
        href: link.url,
        rel: 'noopener noreferrer',
        draggable: 'false',
        'aria-label': link.tooltip ? `${link.title} — ${link.tooltip}` : link.title,
      },
        renderIcon(link),
        h('span', { class: 'link-title', text: link.title })
      ),
      h('button', {
        type: 'button',
        class: 'link-edit',
        title: 'Изменить',
        'aria-label': `Изменить «${link.title}»`,
        dataset: { noDrag: '' },
        onclick: () => openLinkEditor(link.id),
      }, icon('edit'))
    );
  }

  /** Иконка ссылки: своя картинка / эмодзи / фавиконка / буква-заглушка. */
  function renderIcon({ icon: raw, url, title }) {
    const wrap = h('span', { class: 'link-icon', 'aria-hidden': 'true' });
    const value = (raw || '').trim();

    const letter = () => {
      const base = (title || hostOf(url) || '?').trim();
      let hash = 0;
      for (const ch of base) hash = (hash * 31 + ch.codePointAt(0)) % 360;
      wrap.replaceChildren();
      wrap.className = 'link-icon is-letter';
      wrap.style.setProperty('--h', String(hash));
      wrap.textContent = Array.from(base)[0].toUpperCase();
    };

    let src = null;
    if (value && Storage.isImageSource(value)) src = value;
    else if (!value) src = faviconUrl(url);

    if (value && !src) {
      wrap.classList.add('is-emoji');
      wrap.textContent = value;
    } else if (src) {
      const img = h('img', { src, alt: '', width: '20', height: '20', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer', draggable: 'false' });
      img.addEventListener('error', letter, { once: true });
      wrap.append(img);
    } else {
      letter();
    }
    return wrap;
  }

  function faviconUrl(url) {
    try {
      const host = new URL(url).hostname;
      return host ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64` : null;
    } catch (e) {
      return null;
    }
  }

  /** Сворачивание меняет DOM на месте — так работает CSS-анимация. */
  function toggleCollapse(catId, block) {
    if (ui.filter.trim()) return; // во время фильтра все категории развёрнуты
    const cat = findCategory(catId);
    if (!cat) return;
    cat.collapsed = !cat.collapsed;
    persist();
    block.classList.toggle('is-collapsed', cat.collapsed);
    block.querySelector('.cat-toggle').setAttribute('aria-expanded', String(!cat.collapsed));
  }

  /* ------------------------------------------------------------------ */
  /* Фильтр по закладкам                                                 */
  /* ------------------------------------------------------------------ */

  /** Прячет несовпадающие ссылки без перерисовки (быстро и без мерцания иконок). */
  function applyFilter() {
    const tokens = norm(ui.filter).split(/\s+/).filter(Boolean);
    const filtering = tokens.length > 0;
    els.categories.classList.toggle('is-filtering', filtering);

    let firstMarked = false;
    let anyVisible = false;

    for (const block of els.categories.querySelectorAll('.category')) {
      const cat = findCategory(block.dataset.categoryId);
      const items = block.querySelectorAll('.link-item');
      let visible = 0;

      for (const item of items) {
        const found = findLink(item.dataset.linkId);
        const ok = !filtering || (found && matches(found.link, cat, tokens));
        item.hidden = !ok;
        item.classList.toggle('is-first', ok && filtering && !firstMarked);
        if (ok) {
          visible++;
          if (filtering) firstMarked = true;
        }
      }

      block.hidden = filtering && visible === 0;
      if (!block.hidden) anyVisible = true;
      block.querySelector('.cat-count').textContent = filtering ? `${visible}/${items.length}` : String(items.length);
    }

    els.boardEmpty.hidden = anyVisible;
    if (!anyVisible) {
      els.boardEmpty.textContent = filtering
        ? `Ничего не найдено по запросу «${ui.filter.trim()}»`
        : state.settings.focusMode
          ? 'В режиме концентрации пока ничего нет. Отметьте ссылки в редакторе или сделайте категорию рабочей.'
          : 'Здесь пока пусто. Откройте настройки, чтобы создать категорию.';
    }
  }

  function matches(link, cat, tokens) {
    const haystack = norm([link.title, link.tooltip, hostOf(link.url), cat ? cat.name : ''].join(' '));
    return tokens.every((t) => haystack.includes(t));
  }

  function bindFilter() {
    els.filterInput.addEventListener('input', () => {
      ui.filter = els.filterInput.value;
      applyFilter();
    });
    els.filterInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const first = els.categories.querySelector('.link-item.is-first .link')
          || els.categories.querySelector('.link-item:not([hidden]) .link');
        if (!first) return;
        if (ui.editMode) openLinkEditor(first.closest('.link-item').dataset.linkId);
        else if (e.ctrlKey || e.metaKey) window.open(first.href, '_blank', 'noopener');
        else window.location.assign(first.href);
      } else if (e.key === 'ArrowDown') {
        const first = els.categories.querySelector('.link-item:not([hidden]) .link');
        if (first) { e.preventDefault(); first.focus(); }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (els.filterInput.value) {
          els.filterInput.value = '';
          ui.filter = '';
          applyFilter();
        } else {
          els.filterInput.blur();
        }
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Перемещение ссылок (Drag-and-Drop)                                  */
  /* ------------------------------------------------------------------ */

  function moveLink({ id, zoneId, beforeId, afterId }) {
    const from = findLink(id);
    const to = findCategory(zoneId);
    if (!from || !to) return;

    from.cat.links.splice(from.index, 1);
    let index = to.links.length;
    if (beforeId) {
      const i = to.links.findIndex((l) => l.id === beforeId);
      if (i !== -1) index = i;
    } else if (afterId) {
      const i = to.links.findIndex((l) => l.id === afterId);
      if (i !== -1) index = i + 1;
    }
    to.links.splice(index, 0, from.link);
    commit();

    if (from.cat !== to) {
      toast(`«${from.link.title}» → ${to.name}`);
      if (!isVisibleInFocus(to, from.link)) toast('Ссылка скрыта в режиме концентрации');
    }
  }

  /* ------------------------------------------------------------------ */
  /* Подсказки при наведении                                             */
  /* ------------------------------------------------------------------ */

  let tooltipTimer = 0;
  let tooltipItem = null;

  function bindTooltip() {
    els.categories.addEventListener('pointerover', (e) => {
      if (e.pointerType !== 'mouse') return;
      const item = e.target.closest('.link-item');
      if (!item || item === tooltipItem) return;
      scheduleTooltip(item, 380);
    });
    els.categories.addEventListener('pointerout', (e) => {
      const item = e.target.closest('.link-item');
      if (item && !item.contains(e.relatedTarget)) hideTooltip();
    });
    els.categories.addEventListener('focusin', (e) => {
      if (e.target.matches('.link:focus-visible')) scheduleTooltip(e.target.closest('.link-item'), 0);
    });
    els.categories.addEventListener('focusout', hideTooltip);
    els.categories.addEventListener('pointerdown', hideTooltip);
    window.addEventListener('scroll', hideTooltip, { passive: true, capture: true });
  }

  function scheduleTooltip(item, delay) {
    hideTooltip();
    tooltipItem = item;
    tooltipTimer = setTimeout(() => showTooltip(item), delay);
  }

  function showTooltip(item) {
    if (document.body.classList.contains('is-dragging') || !item.isConnected) return;
    const found = findLink(item.dataset.linkId);
    if (!found) return;

    const tt = els.tooltip;
    const host = hostOf(found.link.url);
    tt.replaceChildren(
      found.link.tooltip ? h('div', { class: 'tt-text', text: found.link.tooltip }) : null,
      h('div', { class: found.link.tooltip ? 'tt-host' : 'tt-host is-only', text: host })
    );

    // Позиционируем над карточкой; если места нет — под ней.
    tt.style.left = '0px';
    tt.style.top = '0px';
    const r = item.getBoundingClientRect();
    const t = tt.getBoundingClientRect();
    let top = r.top - t.height - 8;
    tt.dataset.placement = 'top';
    if (top < 8) {
      top = r.bottom + 8;
      tt.dataset.placement = 'bottom';
    }
    const left = Math.min(Math.max(8, r.left + r.width / 2 - t.width / 2), window.innerWidth - t.width - 8);
    tt.style.left = `${Math.round(left)}px`;
    tt.style.top = `${Math.round(top)}px`;
    tt.classList.add('is-visible');
  }

  function hideTooltip() {
    clearTimeout(tooltipTimer);
    tooltipItem = null;
    if (els.tooltip) els.tooltip.classList.remove('is-visible');
  }

  /* ------------------------------------------------------------------ */
  /* Диалоги                                                             */
  /* ------------------------------------------------------------------ */

  function openDialog(d) {
    if (d.open) return;
    hideTooltip();
    d.classList.remove('is-closing');
    d.showModal();
    dialogStack.push(d);
    placeToasts();
  }

  /** Закрывает диалог с анимацией. */
  function closeDialog(d, value) {
    if (!d.open || d.classList.contains('is-closing')) return;
    if (reducedMotion.matches) { d.close(value); return; }

    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      d.removeEventListener('animationend', onEnd);
      d.close(value);
    };
    const onEnd = (e) => { if (e.target === d) finish(); };
    d.addEventListener('animationend', onEnd);
    d.classList.add('is-closing');
    setTimeout(finish, 320); // страховка, если анимация не сработала
  }

  function bindDialog(d) {
    d.addEventListener('cancel', (e) => {
      e.preventDefault();
      closeDialog(d, 'cancel');
    });
    // Клик по подложке закрывает, если и нажатие началось на ней.
    let downOnBackdrop = false;
    d.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target === d; });
    d.addEventListener('click', (e) => {
      if (e.target === d && downOnBackdrop) closeDialog(d, 'cancel');
      else if (e.target.closest('[data-close]')) closeDialog(d, 'cancel');
    });
    d.addEventListener('close', () => {
      const i = dialogStack.indexOf(d);
      if (i !== -1) dialogStack.splice(i, 1);
      d.classList.remove('is-closing');
      placeToasts();
    });
  }

  /** Диалог подтверждения. Резолвится true/false. */
  function confirmDialog({ title, message, okText = 'OK', danger = false }) {
    return new Promise((resolve) => {
      const d = els.confirmDialog;
      els.confirmTitle.textContent = title;
      els.confirmMessage.textContent = message;
      els.confirmOk.textContent = okText;
      els.confirmOk.className = 'btn ' + (danger ? 'btn-danger' : 'btn-primary');
      d.returnValue = '';
      d.addEventListener('close', () => resolve(d.returnValue === 'ok'), { once: true });
      openDialog(d);
      els.confirmOk.focus();
    });
  }

  /* ------------------------------------------------------------------ */
  /* Уведомления                                                         */
  /* ------------------------------------------------------------------ */

  /** Тосты живут в верхнем открытом диалоге, иначе их закроет подложка. */
  function placeToasts() {
    const host = dialogStack[dialogStack.length - 1] || document.body;
    if (els.toasts.parentNode !== host) host.append(els.toasts);
  }

  function toast(message, { type = 'info', action = null } = {}) {
    placeToasts();
    const el = h('div', { class: `toast toast-${type}`, role: type === 'error' ? 'alert' : 'status' },
      h('span', { text: message }));
    const remove = () => {
      if (el.classList.contains('is-leaving')) return;
      el.classList.add('is-leaving');
      setTimeout(() => el.remove(), 200);
    };
    if (action) {
      el.append(h('button', {
        type: 'button',
        class: 'toast-action',
        text: action.label,
        onclick: () => { action.run(); remove(); },
      }));
    }
    els.toasts.append(el);
    while (els.toasts.children.length > 3) els.toasts.firstElementChild.remove();
    setTimeout(remove, action ? 6000 : type === 'error' ? 4500 : 2400);
  }

  /* ------------------------------------------------------------------ */
  /* Редактор ссылки                                                     */
  /* ------------------------------------------------------------------ */

  function openLinkEditor(linkId, categoryId) {
    if (!state.categories.length) {
      toast('Сначала создайте категорию', { type: 'error' });
      openSettings({ focusAddCategory: true });
      return;
    }
    const found = linkId ? findLink(linkId) : null;
    const cat = found ? found.cat : findCategory(categoryId) || state.categories[0];
    editing = { linkId: found ? found.link.id : null, ownFocus: found ? found.link.showInFocus : false };

    els.linkDialogTitle.textContent = found ? 'Изменить ссылку' : 'Новая ссылка';
    els.linkUrl.value = found ? found.link.url : '';
    els.linkTitle.value = found ? found.link.title : '';
    els.linkIcon.value = found ? displayIcon(found.link.icon) : '';
    els.linkTooltip.value = found ? found.link.tooltip : '';
    els.linkCategory.replaceChildren(...state.categories.map((c) => h('option', { value: c.id, text: c.name })));
    els.linkCategory.value = cat.id;
    els.linkDelete.hidden = !found;
    setUrlError('');
    syncFocusCheckbox();
    updateIconPreview();

    openDialog(els.linkDialog);
    (found ? els.linkTitle : els.linkUrl).focus();
  }

  /** SVG из data-URI показываем в поле как исходный код, чтобы его можно было править. */
  function displayIcon(value) {
    const prefix = 'data:image/svg+xml;charset=utf-8,';
    if (value && value.startsWith(prefix)) {
      try { return decodeURIComponent(value.slice(prefix.length)); } catch (e) { /* как есть */ }
    }
    return value || '';
  }

  function syncFocusCheckbox() {
    const cat = findCategory(els.linkCategory.value);
    if (cat && cat.isWork) {
      els.linkFocus.checked = true;
      els.linkFocus.disabled = true;
      els.linkFocusHint.textContent = `«${cat.name}» — рабочая категория, все её ссылки видны в фокусе`;
    } else {
      els.linkFocus.checked = editing.ownFocus;
      els.linkFocus.disabled = false;
      els.linkFocusHint.textContent = 'Ссылка останется на экране, когда включён режим концентрации';
    }
  }

  let previewTimer = 0;
  function updateIconPreview() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      els.iconPreview.replaceChildren(renderIcon({
        icon: Storage.normalizeIcon(els.linkIcon.value),
        url: Storage.normalizeUrl(els.linkUrl.value),
        title: els.linkTitle.value || hostOf(Storage.normalizeUrl(els.linkUrl.value)) || '?',
      }));
    }, 150);
  }

  function setUrlError(message) {
    els.linkUrlError.textContent = message;
    els.linkUrlError.hidden = !message;
    els.linkUrl.classList.toggle('is-invalid', !!message);
    els.linkUrl.setAttribute('aria-invalid', String(!!message));
  }

  function saveLink(e) {
    e.preventDefault();
    const url = Storage.normalizeUrl(els.linkUrl.value);
    if (!url) {
      setUrlError(els.linkUrl.value.trim() ? 'Некорректный адрес. Пример: https://example.com' : 'Укажите адрес');
      els.linkUrl.focus();
      return;
    }
    const target = findCategory(els.linkCategory.value);
    if (!target) return;

    const data = {
      title: els.linkTitle.value.trim().slice(0, 80) || hostOf(url) || url,
      url,
      icon: Storage.normalizeIcon(els.linkIcon.value),
      tooltip: els.linkTooltip.value.trim().slice(0, 300),
      showInFocus: !!editing.ownFocus,
    };

    let link;
    if (editing.linkId) {
      const found = findLink(editing.linkId);
      if (!found) { closeDialog(els.linkDialog); return; }
      link = Object.assign(found.link, data);
      if (found.cat !== target) {
        found.cat.links.splice(found.index, 1);
        target.links.push(link);
      }
    } else {
      link = Object.assign({ id: Storage.uid('link') }, data);
      target.links.push(link);
      target.collapsed = false;
    }
    commit();
    closeDialog(els.linkDialog, 'ok');

    const hidden = !isVisibleInFocus(target, link);
    toast((editing.linkId ? 'Ссылка сохранена' : 'Ссылка добавлена') + (hidden ? ' — скрыта в режиме концентрации' : ''));
  }

  function deleteLink() {
    const found = findLink(editing.linkId);
    if (!found) return;
    found.cat.links.splice(found.index, 1);
    commit();
    closeDialog(els.linkDialog, 'delete');
    toast(`«${found.link.title}» удалена`, {
      action: {
        label: 'Отменить',
        run: () => {
          const cat = findCategory(found.cat.id);
          if (!cat) return;
          cat.links.splice(Math.min(found.index, cat.links.length), 0, found.link);
          commit();
        },
      },
    });
  }

  function bindLinkEditor() {
    els.linkForm.addEventListener('submit', saveLink);
    els.linkDelete.addEventListener('click', deleteLink);
    els.linkCategory.addEventListener('change', syncFocusCheckbox);
    els.linkFocus.addEventListener('change', () => {
      if (!els.linkFocus.disabled) editing.ownFocus = els.linkFocus.checked;
    });
    els.linkIcon.addEventListener('input', updateIconPreview);
    els.linkTitle.addEventListener('input', updateIconPreview);
    els.linkUrl.addEventListener('input', () => {
      setUrlError('');
      updateIconPreview();
    });
    // Название по умолчанию — домен.
    els.linkUrl.addEventListener('blur', () => {
      const url = Storage.normalizeUrl(els.linkUrl.value);
      if (url && !els.linkTitle.value.trim()) {
        els.linkTitle.value = hostOf(url);
        updateIconPreview();
      }
    });

    els.emojiRow.append(
      h('button', { type: 'button', class: 'chip', text: 'Авто', title: 'Фавиконка сайта', onclick: () => pickIcon('') }),
      ...EMOJI.map((emoji) => h('button', { type: 'button', class: 'chip chip-emoji', text: emoji, 'aria-label': `Иконка ${emoji}`, onclick: () => pickIcon(emoji) }))
    );
  }

  function pickIcon(value) {
    els.linkIcon.value = value;
    updateIconPreview();
  }

  /* ------------------------------------------------------------------ */
  /* Панель настроек                                                     */
  /* ------------------------------------------------------------------ */

  function openSettings({ focusAddCategory = false } = {}) {
    syncSettingsControls();
    renderCategoryRows();
    openDialog(els.settingsDialog);
    syncBackgroundControls(); // панель открыта — подгружаем миниатюры
    if (focusAddCategory) els.catAddInput.focus();
  }

  function syncSettingsControls() {
    const s = state.settings;
    els.settingsDialog.querySelectorAll('input[name="theme"]').forEach((r) => { r.checked = r.value === s.theme; });
    els.settingsDialog.querySelectorAll('input[name="engine"]').forEach((r) => { r.checked = r.value === s.defaultSearch; });
    els.sFocus.checked = s.focusMode;
    els.sEdit.checked = ui.editMode;
    syncBackgroundControls();
  }

  /* --- Секция «Фон» --- */

  let bgRequest = 0; // отсекает результат устаревшей загрузки

  function setBackground(patch) {
    const prev = state.settings.background;
    state.settings.background = Object.assign({}, prev, patch);
    let ok = true;
    if (patch.image && /^data:/i.test(patch.image) && !Storage.save(state)) {
      state.settings.background = prev; // большая картинка не влезла — не теряем прежнее
      ok = false;
      toast('Картинка не поместилась в хранилище браузера', { type: 'error' });
    } else {
      persist();
    }
    applyBackground();
    syncBackgroundControls();
    return ok;
  }

  function buildBackgroundTiles() {
    const tile = (value, label) => h('label', { class: 'bg-tile', title: label, dataset: { bg: value } },
      h('input', { type: 'radio', name: 'bg', value, 'aria-label': label }),
      h('span', { class: 'bg-thumb' }, h('img', { alt: '', draggable: 'false', referrerpolicy: 'no-referrer' })),
      h('span', { class: 'bg-tile-label', text: label }));
    els.bgPresets.append(...Object.entries(BACKGROUNDS).map(([id, label]) => tile(id, label)), tile('custom', 'Своя'));
  }

  function syncBackgroundControls() {
    const bg = state.settings.background;
    const current = bg.source === 'custom' ? 'custom' : bg.preset;
    els.bgPresets.querySelectorAll('.bg-tile').forEach((tile) => {
      const id = tile.dataset.bg;
      const img = tile.querySelector('img');
      const src = id === 'custom' ? bg.image : presetSrc(id);
      tile.hidden = id === 'custom' && !bg.image;
      img.hidden = !src;
      if (!src) img.removeAttribute('src');
      // Миниатюры грузим, только когда панель действительно открыта.
      else if (els.settingsDialog.open && img.getAttribute('src') !== src) img.src = src;
      tile.querySelector('input').checked = id === current;
    });
    els.bgRemove.disabled = !bg.image;
    // Пока пользователь печатает адрес, поле не трогаем.
    if (document.activeElement !== els.bgUrl) els.bgUrl.value = /^https?:/i.test(bg.image) ? bg.image : '';

    els.bgOverlayLabel.textContent = isLight() ? 'Осветление' : 'Затемнение';
    els.bgOverlay.value = String(bg.overlay);
    els.bgBlur.value = String(bg.blur);
    syncRangeLabels();

    const available = parallaxAvailable();
    els.bgParallax.checked = bg.parallax;
    els.bgParallax.disabled = !available;
    els.bgParallaxHint.textContent = available
      ? 'Фон слегка следует за мышью'
      : reducedMotion.matches
        ? 'Отключён: в системе включено уменьшение движения'
        : 'Отключён на мобильных и узких экранах';
  }

  function syncRangeLabels() {
    els.bgOverlayValue.textContent = els.bgOverlay.value + '%';
    els.bgBlurValue.textContent = els.bgBlur.value + ' px';
    for (const el of [els.bgOverlay, els.bgBlur]) el.style.setProperty('--fill', `${(el.value / el.max) * 100}%`);
  }

  function setBgError(message) {
    els.bgUrlError.textContent = message;
    els.bgUrlError.hidden = !message;
    els.bgUrl.classList.toggle('is-invalid', !!message);
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('не удалось открыть картинку'));
      img.src = src;
    });
  }

  async function applyBackgroundUrl(e) {
    e.preventDefault();
    const raw = els.bgUrl.value.trim();
    if (!raw) { els.bgUrl.focus(); return; }
    const image = Storage.normalizeImage(raw);
    if (!image) { setBgError('Нужна ссылка на картинку (http или https)'); return; }

    const request = ++bgRequest;
    setBgError('');
    els.bgUrlApply.disabled = true;
    try {
      await loadImage(image);
      if (request === bgRequest && setBackground({ source: 'custom', image })) toast('Фон обновлён');
    } catch (err) {
      if (request === bgRequest) setBgError('По этому адресу картинка не загрузилась');
    } finally {
      els.bgUrlApply.disabled = false;
    }
  }

  /** Уменьшает и сжимает файл, чтобы он поместился в localStorage. */
  async function compressImage(file) {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await loadImage(objectUrl);
      const width = img.naturalWidth || 1920; // у SVG без размеров может быть 0
      const height = img.naturalHeight || 1200;
      for (const [side, quality] of [[1920, 0.86], [1920, 0.72], [1600, 0.7], [1280, 0.65]]) {
        const k = Math.min(1, side / Math.max(width, height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(width * k));
        canvas.height = Math.max(1, Math.round(height * k));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#0e0f12'; // подложка для прозрачных PNG
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const data = canvas.toDataURL('image/jpeg', quality);
        if (Storage.normalizeImage(data)) return data;
      }
      throw new Error('картинка слишком большая');
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  async function uploadBackground() {
    const file = els.bgFile.files[0];
    els.bgFile.value = '';
    if (!file) return;
    const request = ++bgRequest;
    setBgError('');
    try {
      if (!/^image\//.test(file.type)) throw new Error('это не картинка');
      if (file.size > 30 * 1024 * 1024) throw new Error('файл больше 30 МБ');
      const image = await compressImage(file);
      if (request === bgRequest && setBackground({ source: 'custom', image })) toast('Фон обновлён');
    } catch (err) {
      toast('Не удалось загрузить фон: ' + err.message, { type: 'error' });
    }
  }

  function bindBackground() {
    buildBackgroundTiles();
    els.bgOverlay.max = String(Storage.BG_LIMITS.overlay);
    els.bgBlur.max = String(Storage.BG_LIMITS.blur);

    els.bgPresets.addEventListener('change', (e) => {
      bgRequest++; // явный выбор важнее незавершённой загрузки
      const id = e.target.value;
      setBackground(id === 'custom' ? { source: 'custom' } : { source: 'preset', preset: id });
    });
    els.bgUrlForm.addEventListener('submit', applyBackgroundUrl);
    els.bgUrl.addEventListener('input', () => setBgError(''));
    els.bgUpload.addEventListener('click', () => els.bgFile.click());
    els.bgFile.addEventListener('change', uploadBackground);
    els.bgRemove.addEventListener('click', () => {
      bgRequest++;
      const { image, source } = state.settings.background;
      setBgError('');
      setBackground({ source: 'preset', image: '' });
      toast('Своя картинка убрана', {
        action: { label: 'Отменить', run: () => setBackground({ source, image }) },
      });
    });

    // Во время движения ползунка — только предпросмотр, сохраняем на отпускании.
    for (const el of [els.bgOverlay, els.bgBlur]) {
      el.addEventListener('input', () => {
        applyBackgroundLevels(Number(els.bgOverlay.value), Number(els.bgBlur.value));
        syncRangeLabels();
      });
      el.addEventListener('change', () => {
        setBackground({ overlay: Number(els.bgOverlay.value), blur: Number(els.bgBlur.value) });
      });
    }
    els.bgParallax.addEventListener('change', () => setBackground({ parallax: els.bgParallax.checked }));

    for (const media of [parallaxMedia, reducedMotion]) {
      media.addEventListener('change', () => { updateParallax(); syncBackgroundControls(); });
    }
  }

  function renderCategoryRows() {
    const total = state.categories.length;
    const rows = state.categories.map((cat, i) => h('li', { class: 'cat-row', dataset: { categoryId: cat.id } },
      h('input', {
        class: 'input',
        type: 'text',
        value: cat.name,
        maxlength: '60',
        'aria-label': 'Название категории',
        onchange: (e) => renameCategory(cat.id, e.target),
        onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); },
      }),
      h('span', { class: 'cat-row-count', title: 'Ссылок в категории', text: String(cat.links.length) }),
      h('button', {
        type: 'button',
        class: 'icon-btn sm work-toggle',
        'aria-pressed': String(cat.isWork),
        title: cat.isWork ? 'Рабочая категория (видна в фокусе)' : 'Сделать рабочей',
        'aria-label': `Рабочая категория: ${cat.name}`,
        onclick: () => toggleWork(cat.id),
      }, icon('briefcase')),
      h('button', { type: 'button', class: 'icon-btn sm move-up', title: 'Выше', 'aria-label': 'Переместить выше', disabled: i === 0, onclick: () => moveCategory(cat.id, -1) }, icon('up')),
      h('button', { type: 'button', class: 'icon-btn sm move-down', title: 'Ниже', 'aria-label': 'Переместить ниже', disabled: i === total - 1, onclick: () => moveCategory(cat.id, 1) }, icon('down')),
      h('button', { type: 'button', class: 'icon-btn sm danger', title: 'Удалить', 'aria-label': `Удалить категорию ${cat.name}`, onclick: () => deleteCategory(cat.id) }, icon('trash'))
    ));
    els.catRows.replaceChildren(...rows);
    if (!total) els.catRows.append(h('li', { class: 'hint', text: 'Категорий пока нет — добавьте первую.' }));
  }

  function renameCategory(id, input) {
    const cat = findCategory(id);
    if (!cat) return;
    const name = input.value.trim().slice(0, 60);
    if (!name) { input.value = cat.name; return; }
    cat.name = name;
    commit(); // список в панели не перерисовываем — фокус уже мог уйти в соседнее поле
  }

  function toggleWork(id) {
    const cat = findCategory(id);
    if (!cat) return;
    cat.isWork = !cat.isWork;
    commit();
    renderCategoryRows();
    focusRowControl(id, '.work-toggle');
  }

  function moveCategory(id, dir) {
    const i = state.categories.findIndex((c) => c.id === id);
    const j = i + dir;
    if (i === -1 || j < 0 || j >= state.categories.length) return;
    const [cat] = state.categories.splice(i, 1);
    state.categories.splice(j, 0, cat);
    commit();
    renderCategoryRows();
    focusRowControl(id, dir < 0 ? '.move-up' : '.move-down', dir < 0 ? '.move-down' : '.move-up');
  }

  function focusRowControl(id, selector, fallback) {
    const row = els.catRows.querySelector(`[data-category-id="${CSS.escape(id)}"]`);
    if (!row) return;
    const btn = row.querySelector(selector);
    if (btn && !btn.disabled) btn.focus();
    else if (fallback) row.querySelector(fallback).focus();
  }

  async function deleteCategory(id) {
    const index = state.categories.findIndex((c) => c.id === id);
    if (index === -1) return;
    const cat = state.categories[index];
    const n = cat.links.length;
    if (n) {
      const ok = await confirmDialog({
        title: 'Удалить категорию?',
        message: `«${cat.name}» и ${n} ${plural(n, ['ссылка', 'ссылки', 'ссылок'])} в ней будут удалены.`,
        okText: 'Удалить',
        danger: true,
      });
      if (!ok) return;
    }
    state.categories.splice(index, 1);
    commit();
    renderCategoryRows();
    toast(`Категория «${cat.name}» удалена`, {
      action: {
        label: 'Отменить',
        run: () => {
          state.categories.splice(Math.min(index, state.categories.length), 0, cat);
          commit();
          if (els.settingsDialog.open) renderCategoryRows();
        },
      },
    });
  }

  function addCategory(e) {
    e.preventDefault();
    const name = els.catAddInput.value.trim().slice(0, 60);
    if (!name) { els.catAddInput.focus(); return; }
    state.categories.push({ id: Storage.uid('cat'), name, isWork: false, collapsed: false, links: [] });
    els.catAddInput.value = '';
    commit();
    renderCategoryRows();
    toast(`Категория «${name}» создана`);
  }

  function bindSettings() {
    els.settingsDialog.addEventListener('change', (e) => {
      const t = e.target;
      if (t.name === 'theme') setTheme(t.value);
      else if (t.name === 'engine') setEngine(t.value);
      else if (t === els.sFocus) setFocusMode(t.checked);
      else if (t === els.sEdit) setEditMode(t.checked);
    });
    els.sAddLink.addEventListener('click', () => openLinkEditor(null));
    els.catAddForm.addEventListener('submit', addCategory);

    els.exportBtn.addEventListener('click', () => {
      Storage.exportToFile(state);
      toast('Файл настроек сохранён');
    });
    els.importBtn.addEventListener('click', () => els.importFile.click());
    els.importFile.addEventListener('change', importConfig);
    els.resetBtn.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'Сбросить всё?',
        message: 'Все категории, ссылки и настройки будут заменены демо-набором. Экспортируйте данные заранее, если они нужны.',
        okText: 'Сбросить',
        danger: true,
      });
      if (!ok) return;
      replaceState(Storage.createDemoState());
      toast('Восстановлен демо-набор');
    });
  }

  async function importConfig() {
    const file = els.importFile.files[0];
    els.importFile.value = '';
    if (!file) return;
    try {
      const imported = await Storage.importFromFile(file);
      const links = imported.categories.reduce((sum, c) => sum + c.links.length, 0);
      const cats = imported.categories.length;
      const ok = await confirmDialog({
        title: 'Импортировать настройки?',
        message: `Текущие данные будут заменены: ${cats} ${plural(cats, ['категория', 'категории', 'категорий'])}, ${links} ${plural(links, ['ссылка', 'ссылки', 'ссылок'])}.`,
        okText: 'Импортировать',
      });
      if (!ok) return;
      replaceState(imported);
      toast('Настройки импортированы');
    } catch (err) {
      toast('Не удалось импортировать: ' + err.message, { type: 'error' });
    }
  }

  function replaceState(next) {
    bgRequest++;
    setBgError('');
    state = next;
    persist();
    applyTheme();
    updateEngineUI(false);
    render();
    syncSettingsControls();
    if (els.settingsDialog.open) renderCategoryRows();
  }

  /* ------------------------------------------------------------------ */
  /* Горячие клавиши и прочие события                                    */
  /* ------------------------------------------------------------------ */

  function bindHotkeys() {
    document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || dialogStack.length) return;

      // Alt+буква: по e.code, чтобы работало в любой раскладке.
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        const actions = {
          KeyF: () => setFocusMode(!state.settings.focusMode),
          KeyE: () => setEditMode(!ui.editMode),
          KeyT: cycleTheme,
          KeyS: () => openSettings(),
        };
        if (actions[e.code]) {
          e.preventDefault();
          actions[e.code]();
        }
        return;
      }

      const typing = e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]');
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === '/' || (e.code === 'Slash' && !e.shiftKey)) {
        e.preventDefault();
        els.filterInput.focus();
        els.filterInput.select();
      } else if (e.key === 'Escape' && ui.editMode) {
        setEditMode(false);
      } else if (e.key.length === 1 && e.key !== ' ' && (e.target === document.body || e.target === document.documentElement)) {
        // Начали печатать «в никуда» — набираем в строке поиска.
        els.searchInput.focus();
      }
    });
  }

  function bindBoard() {
    els.focusToggle.addEventListener('click', () => setFocusMode(!state.settings.focusMode));
    els.editToggle.addEventListener('click', () => setEditMode(!ui.editMode));
    els.themeToggle.addEventListener('click', cycleTheme);
    els.settingsOpen.addEventListener('click', () => openSettings());

    // В режиме редактирования клик по ссылке открывает редактор.
    els.categories.addEventListener('click', (e) => {
      if (!ui.editMode) return;
      const link = e.target.closest('.link');
      if (!link) return;
      e.preventDefault();
      openLinkEditor(link.closest('.link-item').dataset.linkId);
    });

    DnD.init({
      root: els.categories,
      item: '.link-item',
      list: '.link-list',
      zone: '.category',
      getId: (el) => el.dataset.linkId,
      getZoneId: (zone) => zone.dataset.categoryId,
      touchEnabled: () => ui.editMode, // на сенсорах — только в режиме редактирования
      isCollapsed: (zone) => zone.classList.contains('is-collapsed') && !ui.filter.trim(),
      onStart: hideTooltip,
      onDrop: moveLink,
    });

    prefersDark.addEventListener('change', () => {
      if (state.settings.theme !== 'system') return;
      applyTheme();
      syncBackgroundControls();
    });

    // Синхронизация между вкладками.
    window.addEventListener('storage', (e) => {
      if (e.key !== Storage.KEY) return;
      state = Storage.load().state;
      applyTheme();
      updateEngineUI(false);
      render();
      syncSettingsControls();
      if (els.settingsDialog.open) renderCategoryRows();
    });
  }

  function restartAnimation(el, className) {
    el.classList.remove(className);
    void el.offsetWidth; // перезапуск CSS-анимации
    el.classList.add(className);
  }

  /* ------------------------------------------------------------------ */
  /* Запуск                                                              */
  /* ------------------------------------------------------------------ */

  function cacheElements() {
    const byId = (id) => document.getElementById(id);
    Object.assign(els, {
      clock: byId('clock'),
      date: byId('date'),
      searchForm: byId('search-form'),
      searchInput: byId('search-input'),
      engineToggle: byId('engine-toggle'),
      engineBadge: byId('engine-badge'),
      focusToggle: byId('focus-toggle'),
      editToggle: byId('edit-toggle'),
      themeToggle: byId('theme-toggle'),
      settingsOpen: byId('settings-open'),
      filterInput: byId('filter-input'),
      focusBadge: byId('focus-badge'),
      editBadge: byId('edit-badge'),
      categories: byId('categories'),
      boardEmpty: byId('board-empty'),
      tooltip: byId('tooltip'),
      toasts: byId('toasts'),
      importFile: byId('import-file'),

      linkDialog: byId('link-dialog'),
      linkDialogTitle: byId('link-dialog-title'),
      linkForm: byId('link-form'),
      linkUrl: byId('link-url'),
      linkUrlError: byId('link-url-error'),
      linkTitle: byId('link-title'),
      linkCategory: byId('link-category'),
      linkIcon: byId('link-icon'),
      iconPreview: byId('icon-preview'),
      emojiRow: byId('emoji-row'),
      linkTooltip: byId('link-tooltip'),
      linkFocus: byId('link-focus'),
      linkFocusHint: byId('link-focus-hint'),
      linkDelete: byId('link-delete'),

      settingsDialog: byId('settings-dialog'),
      sFocus: byId('s-focus'),
      sEdit: byId('s-edit'),
      sAddLink: byId('s-add-link'),
      catRows: byId('cat-rows'),
      catAddForm: byId('cat-add-form'),
      catAddInput: byId('cat-add-input'),
      exportBtn: byId('export-btn'),
      importBtn: byId('import-btn'),
      resetBtn: byId('reset-btn'),

      bgMove: byId('bg-move'),
      bgImage: byId('bg-image'),
      bgPresets: byId('bg-presets'),
      bgUrlForm: byId('bg-url-form'),
      bgUrl: byId('bg-url'),
      bgUrlApply: byId('bg-url-apply'),
      bgUrlError: byId('bg-url-error'),
      bgUpload: byId('bg-upload'),
      bgRemove: byId('bg-remove'),
      bgFile: byId('bg-file'),
      bgOverlay: byId('bg-overlay'),
      bgOverlayLabel: byId('bg-overlay-label'),
      bgOverlayValue: byId('bg-overlay-value'),
      bgBlur: byId('bg-blur'),
      bgBlurValue: byId('bg-blur-value'),
      bgParallax: byId('bg-parallax'),
      bgParallaxHint: byId('bg-parallax-hint'),

      confirmDialog: byId('confirm-dialog'),
      confirmTitle: byId('confirm-title'),
      confirmMessage: byId('confirm-message'),
      confirmOk: byId('confirm-ok'),
      confirmCancel: byId('confirm-cancel'),
    });
  }

  function init() {
    hydrateIcons(document);
    cacheElements();

    const loaded = Storage.load();
    state = loaded.state;

    applyTheme();
    updateEngineUI(false);
    render();
    tick();
    setInterval(tick, 1000);

    bindSearch();
    bindFilter();
    bindTooltip();
    bindBoard();
    bindLinkEditor();
    bindSettings();
    bindBackground();
    bindHotkeys();
    [els.linkDialog, els.settingsDialog, els.confirmDialog].forEach(bindDialog);
    els.confirmOk.addEventListener('click', () => closeDialog(els.confirmDialog, 'ok'));
    els.confirmCancel.addEventListener('click', () => closeDialog(els.confirmDialog, 'cancel'));

    // Анимация появления — только при первой отрисовке.
    setTimeout(() => els.categories.classList.remove('is-intro'), 900);
    els.searchInput.focus();

    if (loaded.recovered) {
      toast('Сохранённые данные были повреждены — загружен демо-набор', { type: 'error' });
    } else if (!loaded.available) {
      toast('localStorage недоступен — изменения не сохранятся после перезагрузки', { type: 'error' });
      storageWarned = true;
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
