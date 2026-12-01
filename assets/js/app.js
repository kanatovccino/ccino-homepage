/**
 * app.js — Ccino's Homepage: рендер, события и интерфейс.
 *
 * Зависит от i18n.js, storage.js, dnd.js, focus.js и palette.js.
 * Все тексты интерфейса — в словаре i18n.js.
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
  const I18n = window.CcinoI18n;
  const Ripple = window.CcinoRipple;
  const { t, plural } = I18n;

  /* ------------------------------------------------------------------ */
  /* Константы                                                           */
  /* ------------------------------------------------------------------ */

  const THEME_ICONS = { dark: 'moon', light: 'sun', system: 'monitor' };
  const THEME_ORDER = ['dark', 'light', 'system'];

  /** Встроенные фоны; список id для валидации — BG_PRESETS в storage.js. */
  const BACKGROUNDS = ['dusk', 'aurora', 'waves', 'nebula', 'none'];

  /** Палитра акцента; '' — цвет темы по умолчанию. */
  const ACCENTS = {
    '': 's.accentDefault',
    '#a78bfa': 'color.violet',
    '#f472b6': 'color.pink',
    '#f87171': 'color.red',
    '#fb923c': 'color.orange',
    '#facc15': 'color.yellow',
    '#4ade80': 'color.green',
    '#2dd4bf': 'color.teal',
  };
  const DEFAULT_ACCENT = { dark: '#8fb0ff', light: '#2c5bd0' };
  const DEFAULT_TITLE = 'Ccino';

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
    command: '<path d="M9 9h6v6H9zM9 9H6.5A2.5 2.5 0 1 1 9 6.5zM15 9V6.5A2.5 2.5 0 1 1 17.5 9zM15 15h2.5A2.5 2.5 0 1 1 15 17.5zM9 15v2.5A2.5 2.5 0 1 1 6.5 15z"/>',
    play: '<path d="M8 5.5v13l10.5-6.5z"/>',
    pause: '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
    note: '<path d="M6 3.5h12v17H6zM9 8h6M9 12h6M9 16h3"/>',
    star: '<path d="M12 4l2.5 5.200 5.700.8-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.8z"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
    briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/>',
  };

  /* ------------------------------------------------------------------ */
  /* Состояние                                                           */
  /* ------------------------------------------------------------------ */

  let state = null;                         // сохраняемые данные
  let focusWidget = null;
  let palette = null;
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
      toast(t('toast.saveFail'), { type: 'error' });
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
    const { theme } = state.settings;
    const resolved = theme === 'system' ? (prefersDark.matches ? 'dark' : 'light') : theme;
    document.documentElement.dataset.theme = resolved;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = resolved === 'light' ? '#f5f5f7' : '#0e0f12';
    updateThemeButton();
    applyAccent(state.settings.accent);
    applyBackground(); // у фона и затемнения свой вариант для каждой темы
  }

  function updateThemeButton() {
    const { theme } = state.settings;
    const name = t('theme.' + theme);
    const btn = els.themeToggle;
    btn.querySelector('.icon').replaceWith(icon(THEME_ICONS[theme]));
    btn.title = t('theme.title', { name });
    btn.setAttribute('aria-label', t('theme.aria', { name }));
  }

  function setTheme(theme) {
    if (!THEME_ICONS[theme]) return;
    state.settings.theme = theme;
    persist();
    applyTheme();
    syncSettingsControls();
  }

  function cycleTheme() {
    const next = THEME_ORDER[(THEME_ORDER.indexOf(state.settings.theme) + 1) % THEME_ORDER.length];
    setTheme(next);
    toast(t('theme.toast', { name: t('theme.' + next) }));
  }

  /* ------------------------------------------------------------------ */
  /* Акцентный цвет                                                      */
  /* ------------------------------------------------------------------ */

  const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const hexOf = (rgb) => '#' + rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

  function luminance(rgb) {
    const [r, g, b] = rgb.map((v) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function contrast(a, b) {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  }

  /** Цвет подтягивается к светлому (тёмному) краю, пока не станет читаемым на стекле темы. */
  function applyAccent(hex) {
    const { style } = document.documentElement;
    const vars = ['--accent', '--accent-strong', '--accent-soft', '--on-accent'];
    if (!hex) { vars.forEach((name) => style.removeProperty(name)); return; }

    const light = isLight();
    const surface = light ? [240, 242, 248] : [24, 27, 36];
    const edge = light ? [0, 0, 0] : [255, 255, 255];
    const base = rgbOf(hex);
    let accent = base;
    for (let k = 0.05; contrast(accent, surface) < 4.5 && k <= 1; k += 0.05) accent = mix(base, edge, k);

    const ink = [11, 12, 15];
    const onAccent = contrast(accent, ink) > contrast(accent, [255, 255, 255]) ? ink : [255, 255, 255];
    style.setProperty('--accent', hexOf(accent));
    style.setProperty('--accent-strong', hexOf(mix(accent, edge, 0.22)));
    style.setProperty('--accent-soft', `rgba(${accent.map(Math.round).join(', ')}, ${light ? 0.13 : 0.17})`);
    style.setProperty('--on-accent', hexOf(onAccent));
  }

  /* ------------------------------------------------------------------ */
  /* Язык и пространство                                                 */
  /* ------------------------------------------------------------------ */

  function applyLanguage() {
    I18n.setLang(state.settings.lang);
    I18n.apply(document);
    const locale = I18n.lang === 'ru' ? 'ru-RU' : 'en-US';
    timeFmt = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    dateFmt = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' });
    tick();
  }

  /** Название, видимость блоков и сетка. */
  function applyWorkspace() {
    const { title, show, columns, compact } = state.settings;
    els.brandName.textContent = title || DEFAULT_TITLE;
    document.title = title || t('app.name');

    els.clock.hidden = !show.clock;
    els.date.hidden = !show.date;
    els.clockBox.hidden = !show.clock && !show.date;
    els.searchForm.hidden = !show.search;
    els.hero.classList.toggle('is-empty', !show.clock && !show.date && !show.search);
    els.filterBox.hidden = !show.filter;
    if (!show.filter && ui.filter) {
      // Скрытый фильтр не должен незаметно прятать ссылки.
      ui.filter = '';
      els.filterInput.value = '';
      applyFilter();
    }
    syncToolbar();
    document.body.dataset.columns = columns;
    document.body.classList.toggle('is-compact', compact);
  }

  function syncToolbar() {
    els.boardToolbar.hidden = !state.settings.show.filter && !state.settings.focusMode && !ui.editMode;
  }

  /** Полное обновление интерфейса: смена языка, импорт, данные из другой вкладки. */
  function refreshAll() {
    Ripple.keep(() => {
      applyLanguage();
      applyTheme();
      updateEngineUI(false);
      render();
      applyWorkspace();
      syncSettingsControls();
      if (els.settingsDialog.open) {
        renderCategoryRows();
        renderEngineRows();
      }
    });
  }

  function setLang(lang) {
    state.settings.lang = lang;
    persist();
    refreshAll();
  }

  /** Меняет настройку по пути: setSetting('show.clock', false). */
  function setSetting(path, value) {
    const keys = path.split('.');
    const last = keys.pop();
    const target = keys.reduce((o, key) => o[key], state.settings);
    target[last] = value;
    persist();
    applyWorkspace();
    syncWidget();
    syncSettingsControls();
  }

  const getSetting = (path) => path.split('.').reduce((o, key) => o[key], state.settings);

  function syncWidget(force) {
    const { focusMode, focus } = state.settings;
    const visible = focusMode && focus.widget;
    document.body.classList.toggle('has-widget', visible);
    focusWidget.sync({ visible, notes: state.notes, open: focus.notesOpen, force });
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

  // Создаются в applyLanguage(): формат даты зависит от языка.
  let timeFmt = null;
  let dateFmt = null;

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

  function engineName(engine) {
    const key = 'engine.' + engine.id;
    return I18n.DICT[I18n.lang][key] || engine.name;
  }

  function allEngines() {
    const custom = state.settings.search.custom.map((e) =>
      Object.assign({ badge: Array.from(e.name)[0].toUpperCase(), color: '', custom: true }, e));
    return Storage.ENGINES.concat(custom);
  }

  const activeEngines = () => allEngines().filter((e) => state.settings.search.enabled.includes(e.id));
  const currentEngine = () => activeEngines().find((e) => e.id === state.settings.defaultSearch) || activeEngines()[0];

  /** Следующий активный поисковик по кругу. */
  function nextEngine() {
    const list = activeEngines();
    return list[(list.findIndex((e) => e.id === currentEngine().id) + 1) % list.length];
  }

  function setEngine(id) {
    if (!activeEngines().some((e) => e.id === id)) return;
    state.settings.defaultSearch = id;
    persist();
    updateEngineUI(true);
    if (els.settingsDialog.open) renderEngineRows();
  }

  function updateEngineUI(animate) {
    const engine = currentEngine();
    const name = engineName(engine);
    els.searchForm.style.setProperty('--engine', engine.color || 'var(--accent)');
    els.engineBadge.textContent = engine.badge;
    els.searchInput.placeholder = engine.custom ? t('search.custom', { name }) : t('search.' + engine.id);
    els.engineToggle.title = t('search.engineTitle', { name });
    els.engineToggle.setAttribute('aria-label', t('search.engineAria', { name }));
    if (animate) restartAnimation(els.engineToggle, 'is-switching');
  }

  function openUrl(url, newTab) {
    if (newTab) window.open(url, '_blank', 'noopener');
    else window.location.assign(url);
  }

  function searchWeb(query, engine, newTab) {
    // Явный адрес открываем напрямую.
    openUrl(/^https?:\/\/\S+$/i.test(query) ? query : engine.url.split('{query}').join(encodeURIComponent(query)), newTab);
  }

  function runSearch(engine, newTab) {
    const q = els.searchInput.value.trim();
    if (q) searchWeb(q, engine, newTab);
    else els.searchInput.focus();
  }

  function bindSearch() {
    els.searchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      runSearch(currentEngine(), false);
    });
    els.engineToggle.addEventListener('click', () => {
      setEngine(nextEngine().id);
      els.searchInput.focus();
    });
    els.searchInput.addEventListener('keydown', (e) => {
      const plain = !e.altKey && !e.ctrlKey && !e.metaKey;
      // С единственным поисковиком Tab работает как обычно.
      if (e.key === 'Tab' && plain && !e.shiftKey && activeEngines().length > 1) {
        e.preventDefault();
        setEngine(nextEngine().id);
      } else if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        runSearch(e.shiftKey ? nextEngine() : currentEngine(), e.ctrlKey || e.metaKey);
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
    toast(t(on ? 'toast.focusOn' : 'toast.focusOff'));
  }

  function setEditMode(on) {
    if (ui.editMode === on) return;
    ui.editMode = on;
    render();
    syncSettingsControls();
    if (on) toast(t('toast.editOn'));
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
        icon('plus'), t('board.newCategory')));
    }
    els.categories.replaceChildren(frag);
    applyFilter();
    syncToolbar();
    syncWidget();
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
          cat.isWork ? h('span', { class: 'cat-work', title: t('board.workTitle') }, icon('briefcase')) : null,
          h('span', { class: 'cat-count' })
        ),
        h('button', {
          type: 'button',
          class: 'icon-btn sm cat-add',
          title: t('board.addLink'),
          'aria-label': t('board.addLinkTo', { name: cat.name }),
          onclick: () => openLinkEditor(null, cat.id),
        }, icon('plus'))
      ),
      h('div', { class: 'cat-body', id: bodyId },
        h('div', { class: 'cat-inner' },
          h('div', { class: 'link-list' }, links.map(renderLink)),
          links.length ? null : h('p', { class: 'cat-empty', text: t('board.empty') }),
          h('button', { type: 'button', class: 'link-add', onclick: () => openLinkEditor(null, cat.id) },
            icon('plus'), t('board.addLink'))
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
        title: t('board.edit'),
        'aria-label': t('board.editLink', { name: link.title }),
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
        ? t('board.notFound', { query: ui.filter.trim() })
        : state.settings.focusMode
          ? t('board.emptyFocus')
          : t('board.emptyAll');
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
      toast(t('toast.moved', { title: from.link.title, cat: to.name }));
      if (!isVisibleInFocus(to, from.link)) toast(t('toast.movedHidden'));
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
      toast(t('toast.needCat'), { type: 'error' });
      openSettings({ focusAddCategory: true });
      return;
    }
    const found = linkId ? findLink(linkId) : null;
    const cat = found ? found.cat : findCategory(categoryId) || state.categories[0];
    editing = { linkId: found ? found.link.id : null, ownFocus: found ? found.link.showInFocus : false };

    els.linkDialogTitle.textContent = t(found ? 'link.edit' : 'link.new');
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
      els.linkFocusHint.textContent = t('link.focusWork', { name: cat.name });
    } else {
      els.linkFocus.checked = editing.ownFocus;
      els.linkFocus.disabled = false;
      els.linkFocusHint.textContent = t('link.focusOwn');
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
      setUrlError(t(els.linkUrl.value.trim() ? 'link.urlBad' : 'link.urlEmpty'));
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
    toast(t((editing.linkId ? 'toast.linkSaved' : 'toast.linkAdded') + (hidden ? 'Hidden' : '')));
  }

  function deleteLink() {
    const found = findLink(editing.linkId);
    if (!found) return;
    found.cat.links.splice(found.index, 1);
    commit();
    closeDialog(els.linkDialog, 'delete');
    toast(t('toast.linkDeleted', { name: found.link.title }), {
      action: {
        label: t('common.undo'),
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
      h('button', { type: 'button', class: 'chip', 'data-i18n': 'link.iconAuto', 'data-i18n-attr': 'title:link.iconAutoTitle', onclick: () => pickIcon('') }),
      ...EMOJI.map((emoji) => h('button', { type: 'button', class: 'chip chip-emoji', text: emoji, 'aria-label': t('link.iconEmoji', { emoji }), onclick: () => pickIcon(emoji) }))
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
    renderEngineRows();
    openDialog(els.settingsDialog);
    syncBackgroundControls(); // панель открыта — подгружаем миниатюры
    if (focusAddCategory) els.catAddInput.focus();
  }

  function syncSettingsControls() {
    const s = state.settings;
    els.settingsDialog.querySelectorAll('input[name="theme"]').forEach((r) => { r.checked = r.value === s.theme; });
    els.settingsDialog.querySelectorAll('input[name="lang"]').forEach((r) => { r.checked = r.value === s.lang; });
    els.settingsDialog.querySelectorAll('input[name="columns"]').forEach((r) => { r.checked = r.value === s.columns; });
    els.settingsDialog.querySelectorAll('[data-setting]').forEach((el) => { el.checked = getSetting(el.dataset.setting); });
    if (document.activeElement !== els.sName) els.sName.value = s.title;
    syncAccentControls();
    els.sFocus.checked = s.focusMode;
    els.sEdit.checked = ui.editMode;
    syncBackgroundControls();
  }

  /* --- Акцентный цвет --- */

  function buildSwatches() {
    els.accentSwatches.append(...Object.entries(ACCENTS).map(([value, key]) => h('label', { class: 'swatch', 'data-i18n-attr': 'title:' + key },
      h('input', { type: 'radio', name: 'accent', value, 'data-i18n-attr': 'aria-label:' + key }),
      h('span', { style: value ? `--c:${value}` : null }))));
  }

  function syncAccentControls() {
    const { accent } = state.settings;
    els.accentSwatches.querySelectorAll('input').forEach((r) => { r.checked = r.value === accent; });
    els.accentColor.value = accent || DEFAULT_ACCENT[isLight() ? 'light' : 'dark'];
    if (document.activeElement !== els.accentHex) els.accentHex.value = accent;
    setFieldError(els.accentHex, els.accentError, '');
  }

  function setAccent(hex) {
    state.settings.accent = hex;
    persist();
    applyAccent(hex);
    syncAccentControls();
  }

  function setFieldError(input, box, message) {
    box.textContent = message;
    box.hidden = !message;
    input.classList.toggle('is-invalid', !!message);
  }

  function bindAccent() {
    buildSwatches();
    els.accentSwatches.addEventListener('change', (e) => setAccent(e.target.value));
    els.accentColor.addEventListener('input', () => applyAccent(els.accentColor.value)); // предпросмотр
    els.accentColor.addEventListener('change', () => setAccent(els.accentColor.value));
    els.accentHex.addEventListener('input', () => setFieldError(els.accentHex, els.accentError, ''));
    els.accentForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const raw = els.accentHex.value.trim();
      const hex = Storage.normalizeHex(raw);
      if (raw && !hex) setFieldError(els.accentHex, els.accentError, t('s.accentBad'));
      else { setAccent(hex); els.accentHex.value = hex; }
    });
  }

  /* --- Поисковики --- */

  function renderEngineRows() {
    const { enabled } = state.settings.search;
    const current = currentEngine().id;
    const rows = allEngines().map((engine) => {
      const name = engineName(engine);
      const on = enabled.includes(engine.id);
      return h('li', { class: 'engine-row', dataset: { engineId: engine.id } },
        h('label', { class: 'engine-label' },
          h('input', { type: 'checkbox', class: 'switch', checked: on, 'aria-label': t('s.engineToggle', { name }), onchange: (e) => toggleEngine(engine.id, e.target.checked) }),
          h('span', { class: 'engine-badge', style: `color:${engine.color || 'var(--accent)'}`, 'aria-hidden': 'true', text: engine.badge }),
          h('span', { class: 'engine-name', text: name, title: engine.custom ? engine.url : null })),
        engine.custom
          ? h('button', { type: 'button', class: 'icon-btn sm danger', title: t('common.delete'), 'aria-label': t('s.engineRemove', { name }), onclick: () => removeEngine(engine.id) }, icon('trash'))
          : null,
        h('button', {
          type: 'button', class: 'icon-btn sm engine-default', disabled: !on, 'aria-pressed': String(engine.id === current),
          title: t('s.engineDefault', { name }), 'aria-label': t('s.engineDefault', { name }),
          onclick: () => { setEngine(engine.id); focusEngineRow(engine.id, '.engine-default'); },
        }, icon('star')));
    });
    Ripple.keep(() => els.engineRows.replaceChildren(...rows));
  }

  function focusEngineRow(id, selector) {
    const el = els.engineRows.querySelector(`[data-engine-id="${CSS.escape(id)}"] ${selector}`);
    if (el) el.focus();
  }

  /** Сохраняет набор поисковиков; порядок активных всегда совпадает с порядком в списке. */
  function saveEngines(enabled) {
    const s = state.settings;
    s.search.enabled = allEngines().map((e) => e.id).filter((id) => enabled.includes(id));
    if (!s.search.enabled.length) s.search.enabled = [Storage.ENGINES[0].id];
    if (!s.search.enabled.includes(s.defaultSearch)) s.defaultSearch = s.search.enabled[0];
    persist();
    updateEngineUI(false);
    renderEngineRows();
  }

  function toggleEngine(id, on) {
    const { enabled } = state.settings.search;
    if (!on && enabled.length === 1) {
      toast(t('s.engineLast'), { type: 'error' });
      renderEngineRows();
    } else {
      saveEngines(on ? enabled.concat(id) : enabled.filter((x) => x !== id));
    }
    focusEngineRow(id, '.switch');
  }

  function addEngine(e) {
    e.preventDefault();
    const { search } = state.settings;
    const name = els.engineName.value.trim().slice(0, Storage.LIMITS.engineName);
    const url = Storage.normalizeTemplate(els.engineUrl.value);
    const fail = (input, message) => { setFieldError(input, els.engineError, message); input.focus(); };
    setFieldError(els.engineName, els.engineError, '');
    setFieldError(els.engineUrl, els.engineError, '');
    if (!name) { fail(els.engineName, t('s.engineNoName')); return; }
    if (!url) { fail(els.engineUrl, t('s.engineBadUrl')); return; }
    if (search.custom.length >= Storage.MAX_CUSTOM_ENGINES) {
      fail(els.engineName, t('s.engineLimit', { max: Storage.MAX_CUSTOM_ENGINES }));
      return;
    }
    const engine = { id: Storage.uid('engine'), name, url };
    search.custom.push(engine);
    saveEngines(search.enabled.concat(engine.id));
    els.engineForm.reset();
    toast(t('s.engineAdded', { name }));
  }

  function removeEngine(id) {
    const { search } = state.settings;
    const index = search.custom.findIndex((e) => e.id === id);
    if (index === -1) return;
    const [engine] = search.custom.splice(index, 1);
    const wasOn = search.enabled.includes(id);
    const wasCurrent = state.settings.defaultSearch === id;
    saveEngines(search.enabled);
    toast(t('s.engineRemoved', { name: engine.name }), {
      action: {
        label: t('common.undo'),
        run: () => {
          const s = state.settings;
          if (s.search.custom.some((e) => e.id === id)) return;
          s.search.custom.splice(Math.min(index, s.search.custom.length), 0, engine);
          saveEngines(wasOn ? s.search.enabled.concat(id) : s.search.enabled);
          if (wasOn && wasCurrent) setEngine(id);
        },
      },
    });
  }

  function bindEngines() {
    els.engineForm.addEventListener('submit', addEngine);
    for (const input of [els.engineName, els.engineUrl]) {
      input.addEventListener('input', () => {
        setFieldError(els.engineName, els.engineError, '');
        setFieldError(els.engineUrl, els.engineError, '');
      });
    }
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
      toast(t('bg.noSpace'), { type: 'error' });
    } else {
      persist();
    }
    applyBackground();
    syncBackgroundControls();
    return ok;
  }

  function buildBackgroundTiles() {
    const tile = (value) => h('label', { class: 'bg-tile', dataset: { bg: value } },
      h('input', { type: 'radio', name: 'bg', value }),
      h('span', { class: 'bg-thumb' }, h('img', { alt: '', draggable: 'false', referrerpolicy: 'no-referrer' })),
      h('span', { class: 'bg-tile-label', 'data-i18n': 'bg.' + value }));
    els.bgPresets.append(...BACKGROUNDS.map(tile), tile('custom'));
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

    els.bgOverlayLabel.textContent = t(isLight() ? 'bg.lighten' : 'bg.dim');
    els.bgOverlay.value = String(bg.overlay);
    els.bgBlur.value = String(bg.blur);
    syncRangeLabels();

    const available = parallaxAvailable();
    els.bgParallax.checked = bg.parallax;
    els.bgParallax.disabled = !available;
    els.bgParallaxHint.textContent = available
      ? t('bg.parallaxOn')
      : reducedMotion.matches
        ? t('bg.parallaxReduced')
        : t('bg.parallaxMobile');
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
      img.onerror = () => reject(new Error(t('bg.errOpen')));
      img.src = src;
    });
  }

  async function applyBackgroundUrl(e) {
    e.preventDefault();
    const raw = els.bgUrl.value.trim();
    if (!raw) { els.bgUrl.focus(); return; }
    const image = Storage.normalizeImage(raw);
    if (!image) { setBgError(t('bg.badUrl')); return; }

    const request = ++bgRequest;
    setBgError('');
    els.bgUrlApply.disabled = true;
    try {
      await loadImage(image);
      if (request === bgRequest && setBackground({ source: 'custom', image })) toast(t('bg.updated'));
    } catch (err) {
      if (request === bgRequest) setBgError(t('bg.loadFail'));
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
      throw new Error(t('bg.errBig'));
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
      if (!/^image\//.test(file.type)) throw new Error(t('bg.errType'));
      if (file.size > 30 * 1024 * 1024) throw new Error(t('bg.errFile'));
      const image = await compressImage(file);
      if (request === bgRequest && setBackground({ source: 'custom', image })) toast(t('bg.updated'));
    } catch (err) {
      toast(t('bg.uploadFail', { error: err.message }), { type: 'error' });
    }
  }

  function bindBackground() {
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
      toast(t('bg.removed'), {
        action: { label: t('common.undo'), run: () => setBackground({ source, image }) },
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
        'aria-label': t('s.catName'),
        onchange: (e) => renameCategory(cat.id, e.target),
        onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); },
      }),
      h('span', { class: 'cat-row-count', title: t('s.catCount'), text: String(cat.links.length) }),
      h('button', {
        type: 'button',
        class: 'icon-btn sm work-toggle',
        'aria-pressed': String(cat.isWork),
        title: t(cat.isWork ? 's.catWorkOn' : 's.catWorkOff'),
        'aria-label': t('s.catWorkAria', { name: cat.name }),
        onclick: () => toggleWork(cat.id),
      }, icon('briefcase')),
      h('button', { type: 'button', class: 'icon-btn sm move-up', title: t('s.catUp'), 'aria-label': t('s.catUpAria'), disabled: i === 0, onclick: () => moveCategory(cat.id, -1) }, icon('up')),
      h('button', { type: 'button', class: 'icon-btn sm move-down', title: t('s.catDown'), 'aria-label': t('s.catDownAria'), disabled: i === total - 1, onclick: () => moveCategory(cat.id, 1) }, icon('down')),
      h('button', { type: 'button', class: 'icon-btn sm danger', title: t('common.delete'), 'aria-label': t('s.catDelAria', { name: cat.name }), onclick: () => deleteCategory(cat.id) }, icon('trash'))
    ));
    Ripple.keep(() => els.catRows.replaceChildren(...rows));
    if (!total) els.catRows.append(h('li', { class: 'hint', text: t('s.catNone') }));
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
        title: t('confirm.delCatTitle'),
        message: t('confirm.delCat', { name: cat.name, links: plural('n.links', n) }),
        okText: t('common.delete'),
        danger: true,
      });
      if (!ok) return;
    }
    state.categories.splice(index, 1);
    commit();
    renderCategoryRows();
    toast(t('toast.catDeleted', { name: cat.name }), {
      action: {
        label: t('common.undo'),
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
    toast(t('toast.catAdded', { name }));
  }

  function bindSettings() {
    els.settingsDialog.addEventListener('change', (e) => {
      const el = e.target;
      if (el.name === 'theme') setTheme(el.value);
      else if (el.name === 'lang') setLang(el.value);
      else if (el.name === 'columns') setSetting('columns', el.value);
      else if (el.dataset.setting) setSetting(el.dataset.setting, el.checked);
      else if (el === els.sFocus) setFocusMode(el.checked);
      else if (el === els.sEdit) setEditMode(el.checked);
    });
    els.sName.addEventListener('input', () => {
      state.settings.title = els.sName.value.trim();
      applyWorkspace();
    });
    els.sName.addEventListener('change', () => setSetting('title', els.sName.value.trim()));
    els.sAddLink.addEventListener('click', () => openLinkEditor(null));
    els.catAddForm.addEventListener('submit', addCategory);

    els.exportBtn.addEventListener('click', exportConfig);
    els.importBtn.addEventListener('click', () => els.importFile.click());
    els.importFile.addEventListener('change', importConfig);
    els.resetBtn.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: t('confirm.resetTitle'),
        message: t('confirm.reset'),
        okText: t('confirm.resetOk'),
        danger: true,
      });
      if (!ok) return;
      replaceState(Storage.createDemoState());
      toast(t('toast.reset'));
    });
  }

  function exportConfig() {
    focusWidget.flushNotes(); // в файл попадёт и то, что ещё не успело сохраниться
    Storage.exportToFile(state);
    toast(t('toast.exported'));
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
        title: t('confirm.importTitle'),
        message: t('confirm.import', { cats: plural('n.cats', cats), links: plural('n.links', links) }),
        okText: t('confirm.importOk'),
      });
      if (!ok) return;
      replaceState(imported);
      toast(t('toast.imported'));
    } catch (err) {
      toast(t('toast.importFail', { error: err.message }), { type: 'error' });
    }
  }

  function replaceState(next) {
    bgRequest++;
    setBgError('');
    state = next;
    persist();
    syncWidget(true);
    refreshAll();
  }

  /* ------------------------------------------------------------------ */
  /* Командная палитра и виджет концентрации                             */
  /* ------------------------------------------------------------------ */

  /** Виджет живёт в режиме концентрации — включаем всё, что нужно для его показа. */
  function showWidget() {
    state.settings.focus.widget = true;
    if (state.settings.focusMode) commit();
    else setFocusMode(true);
    syncSettingsControls();
  }

  function paletteItems(query) {
    // Команда находится на любом из языков, независимо от текущего.
    const command = (key, iconName, run, hint) => ({
      title: t(key), group: t('p.commands'), hint,
      keywords: t(key, null, 'ru') + ' ' + t(key, null, 'en'),
      icon: () => icon(iconName), run,
    });
    const { focusMode } = state.settings;
    const list = [
      command('cmd.addLink', 'plus', () => openLinkEditor(null)),
      command(focusMode ? 'cmd.focusOff' : 'cmd.focusOn', 'focus', () => setFocusMode(!state.settings.focusMode), 'Alt+F'),
      command('cmd.theme', 'moon', cycleTheme, 'Alt+T'),
      command('cmd.settings', 'settings', () => openSettings(), 'Alt+S'),
      command('cmd.edit', 'edit', () => setEditMode(!ui.editMode), 'Alt+E'),
      command('cmd.timer', 'play', () => { showWidget(); focusWidget.toggle(); }),
      command('cmd.timerReset', 'reset', () => { showWidget(); focusWidget.reset(); }),
      command('cmd.notes', 'note', () => { showWidget(); focusWidget.openNotes(); }),
      command('cmd.lang', 'globe', () => setLang(I18n.lang === 'ru' ? 'en' : 'ru')),
      command('cmd.export', 'download', exportConfig),
    ];
    for (const cat of state.categories) {
      for (const link of cat.links) {
        list.push({
          title: link.title, group: t('p.links'), hint: hostOf(link.url),
          keywords: [link.tooltip, hostOf(link.url), cat.name].join(' '),
          icon: () => renderIcon(link),
          run: (newTab) => openUrl(link.url, newTab),
        });
      }
    }
    if (query) {
      const engine = currentEngine();
      list.push({
        title: t('cmd.web', { query, name: engineName(engine) }), group: '', always: true,
        icon: () => icon('search'),
        run: (newTab) => searchWeb(query, engine, newTab),
      });
    }
    return list;
  }

  function createModules() {
    focusWidget = window.CcinoFocus.create({
      root: els.focusWidget,
      t,
      icon,
      sound: () => state.settings.focus.sound,
      saveNotes: (text) => { state.notes = text; persist(); },
      onNotesToggle: (open) => { state.settings.focus.notesOpen = open; persist(); },
      onPhase: (done) => toast(t(done === 'work' ? 'w.workDone' : 'w.breakDone')),
    });
    palette = window.CcinoPalette.create({
      dialog: els.paletteDialog,
      input: els.paletteInput,
      list: els.paletteList,
      getItems: paletteItems,
      t,
      open: openDialog,
    });
  }

  /* ------------------------------------------------------------------ */
  /* Горячие клавиши и прочие события                                    */
  /* ------------------------------------------------------------------ */

  function bindHotkeys() {
    document.addEventListener('keydown', (e) => {
      // По e.code — в любой раскладке; в браузере это сочетание занято адресной строкой.
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === 'KeyK') {
        e.preventDefault();
        if (els.paletteDialog.open) closeDialog(els.paletteDialog, 'cancel');
        else if (!dialogStack.length && !document.body.classList.contains('is-dragging')) palette.open();
        return;
      }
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
        if (!state.settings.show.filter) { palette.open(); return; }
        els.filterInput.focus();
        els.filterInput.select();
      } else if (e.key === 'Escape' && ui.editMode) {
        setEditMode(false);
      } else if (e.key.length === 1 && e.key !== ' ' && (e.target === document.body || e.target === document.documentElement)) {
        // Начали печатать «в никуда» — набираем в строке поиска.
        if (state.settings.show.search) els.searchInput.focus();
      }
    });
  }

  function bindBoard() {
    els.focusToggle.addEventListener('click', () => setFocusMode(!state.settings.focusMode));
    els.editToggle.addEventListener('click', () => setEditMode(!ui.editMode));
    els.themeToggle.addEventListener('click', cycleTheme);
    els.paletteOpen.addEventListener('click', () => palette.open());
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
      refreshAll();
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

      brandName: byId('brand-name'),
      hero: byId('hero'),
      clockBox: byId('clock-box'),
      filterBox: byId('filter-box'),
      boardToolbar: byId('board-toolbar'),
      paletteOpen: byId('palette-open'),
      paletteDialog: byId('palette-dialog'),
      paletteInput: byId('palette-input'),
      paletteList: byId('palette-list'),
      focusWidget: byId('focus-widget'),
      accentSwatches: byId('accent-swatches'),
      accentForm: byId('accent-form'),
      accentColor: byId('accent-color'),
      accentHex: byId('accent-hex'),
      accentError: byId('accent-error'),
      sName: byId('s-name'),
      engineRows: byId('engine-rows'),
      engineForm: byId('engine-form'),
      engineName: byId('engine-name'),
      engineUrl: byId('engine-url'),
      engineError: byId('engine-error'),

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

    I18n.setLang('auto'); // язык демо-набора при первом запуске
    const loaded = Storage.load();
    state = loaded.state;

    createModules();
    bindAccent();
    buildBackgroundTiles();
    bindLinkEditor();
    refreshAll();
    setInterval(tick, 1000);

    bindSearch();
    bindFilter();
    bindTooltip();
    bindBoard();
    bindSettings();
    bindEngines();
    bindBackground();
    bindHotkeys();
    [els.paletteDialog, els.linkDialog, els.settingsDialog, els.confirmDialog].forEach(bindDialog);
    els.confirmOk.addEventListener('click', () => closeDialog(els.confirmDialog, 'ok'));
    els.confirmCancel.addEventListener('click', () => closeDialog(els.confirmDialog, 'cancel'));

    // Анимация появления — только при первой отрисовке.
    setTimeout(() => els.categories.classList.remove('is-intro'), 900);
    if (state.settings.show.search) els.searchInput.focus();

    if (loaded.recovered) {
      toast(t('toast.corrupted'), { type: 'error' });
    } else if (!loaded.available) {
      toast(t('toast.noStorage'), { type: 'error' });
      storageWarned = true;
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
