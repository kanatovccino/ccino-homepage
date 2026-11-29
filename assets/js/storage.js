/**
 * storage.js — слой хранения данных Ccino's Homepage.
 *
 * Отвечает за:
 *  - чтение/запись состояния в localStorage;
 *  - валидацию и нормализацию данных (в том числе импортированных из файла);
 *  - демо-набор для первого запуска;
 *  - экспорт/импорт конфигурации в JSON.
 *
 * Зависит от i18n.js (тексты демо-набора и ошибок).
 * Модуль подключается обычным <script> (без ES-модулей), чтобы страница
 * работала и при открытии через file://. Публичный API — window.CcinoStorage.
 */
(function (global) {
  'use strict';

  const KEY = 'ccino-homepage';
  const VERSION = 1;
  const THEMES = ['dark', 'light', 'system'];
  const LANGS = ['auto', 'ru', 'en'];
  const COLUMNS = ['auto', '2', '3', '4'];
  const I18n = global.CcinoI18n;

  /** Встроенные поисковики; {query} заменяется на закодированный запрос. */
  const ENGINES = [
    { id: 'google', name: 'Google', badge: 'G', color: '#4285f4', url: 'https://www.google.com/search?q={query}' },
    { id: 'yandex', name: 'Yandex', badge: 'Я', color: '#fc3f1d', url: 'https://yandex.ru/search/?text={query}' },
    { id: 'duckduckgo', name: 'DuckDuckGo', badge: 'D', color: '#de5833', url: 'https://duckduckgo.com/?q={query}' },
    { id: 'bing', name: 'Bing', badge: 'b', color: '#1495b8', url: 'https://www.bing.com/search?q={query}' },
    { id: 'perplexity', name: 'Perplexity', badge: 'P', color: '#1fa3b5', url: 'https://www.perplexity.ai/search?q={query}' },
    { id: 'youtube', name: 'YouTube', badge: '▶', color: '#ff3333', url: 'https://www.youtube.com/results?search_query={query}' },
  ];
  const DEFAULT_ENGINES = ['google', 'yandex'];
  const MAX_CUSTOM_ENGINES = 20;
  const LIMITS = { catName: 60, title: 80, tooltip: 300, url: 2048, icon: 200000, pageTitle: 40, engineName: 30, notes: 20000 };

  /** Встроенные фоны: assets/img/bg/<id>.svg и <id>-light.svg; none — без картинки. */
  const BG_PRESETS = ['dusk', 'aurora', 'waves', 'nebula', 'none'];
  const BG_LIMITS = {
    overlay: 90,    // затемнение, %
    blur: 30,       // размытие, px
    image: 1500000, // символов в data URL: localStorage вмещает около 5 млн на всё
  };


  /* ------------------------------------------------------------------ */
  /* Утилиты                                                             */
  /* ------------------------------------------------------------------ */

  /** Уникальный id с префиксом: "link-lq3x9a1b2c". */
  function uid(prefix) {
    return prefix + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  /** Обрезанная строка или '' для нестроковых значений. */
  function str(value, max) {
    return typeof value === 'string' ? value.trim().slice(0, max) : '';
  }

  function hostname(url) {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return ''; }
  }

  /**
   * Приводит адрес к безопасному абсолютному http(s)-URL.
   * "github.com" -> "https://github.com/". Схемы вроде javascript:, data:,
   * mailto: отклоняются (возвращается ''), чтобы импортированный файл
   * не мог подсунуть исполняемую ссылку.
   */
  function normalizeUrl(raw) {
    let s = str(raw, LIMITS.url);
    if (!s) return '';
    if (!/^https?:\/\//i.test(s)) {
      // "scheme:..." без цифры после двоеточия — это чужая схема, а не host:port.
      if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(s)) return '';
      s = 'https://' + s.replace(/^\/+/, '');
    }
    try {
      const u = new URL(s);
      return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname ? u.href : '';
    } catch (e) {
      return '';
    }
  }

  /** Можно ли использовать строку как src картинки. */
  function isImageSource(value) {
    return /^https?:\/\//i.test(value) || /^data:image\//i.test(value);
  }

  /** Первые n графем строки (корректно режет составные эмодзи). */
  function graphemes(s, n) {
    if (global.Intl && Intl.Segmenter) {
      const out = [];
      for (const part of new Intl.Segmenter().segment(s)) {
        out.push(part.segment);
        if (out.length >= n) break;
      }
      return out.join('');
    }
    return Array.from(s).slice(0, n).join('');
  }

  /**
   * Нормализует значение иконки:
   *  ''                 -> '' (автоматическая фавиконка)
   *  http(s)/data:image -> как есть
   *  "<svg ...>"        -> data:image/svg+xml (рендерится через <img>, скрипты внутри не выполняются)
   *  иное               -> эмодзи / короткий текст (до 2 символов)
   */
  function normalizeIcon(raw) {
    const s = str(raw, LIMITS.icon);
    if (!s) return '';
    if (/^<svg[\s>]/i.test(s)) return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
    if (isImageSource(s)) return s;
    if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return '';
    return graphemes(s, 2);
  }

  /* ------------------------------------------------------------------ */
  /* Фон                                                                 */
  /* ------------------------------------------------------------------ */

  function defaultBackground() {
    return { source: 'preset', preset: 'dusk', image: '', overlay: 40, blur: 0, parallax: true };
  }

  /** Адрес картинки фона: http(s) или data:image. Всё остальное -> ''. */
  function normalizeImage(raw) {
    const s = typeof raw === 'string' ? raw.trim() : '';
    // Слишком длинный data URL отбрасываем целиком: обрезанный всё равно не откроется.
    if (/^data:/i.test(s)) return /^data:image\//i.test(s) && s.length <= BG_LIMITS.image ? s : '';
    return s.length <= LIMITS.url ? normalizeUrl(s) : '';
  }

  function normalizeBackground(raw) {
    const b = raw && typeof raw === 'object' ? raw : {};
    const def = defaultBackground();
    const range = (value, max, fallback) =>
      (Number.isFinite(value) ? Math.round(Math.min(Math.max(value, 0), max)) : fallback);
    const image = normalizeImage(b.image);
    return {
      source: b.source === 'custom' && image ? 'custom' : 'preset',
      preset: BG_PRESETS.includes(b.preset) ? b.preset : def.preset,
      image,
      overlay: range(b.overlay, BG_LIMITS.overlay, def.overlay),
      blur: range(b.blur, BG_LIMITS.blur, def.blur),
      parallax: typeof b.parallax === 'boolean' ? b.parallax : def.parallax,
    };
  }

  /* ------------------------------------------------------------------ */
  /* Настройки                                                           */
  /* ------------------------------------------------------------------ */

  /** '#abc', 'AABBCC' -> '#aabbcc'; всё остальное -> ''. */
  function normalizeHex(raw) {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(typeof raw === 'string' ? raw.trim() : '');
    if (!m) return '';
    const hex = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
    return '#' + hex.toLowerCase();
  }

  /**
   * Шаблон поисковика: http(s)-адрес, где {query} стоит после домена.
   * Иначе запрос мог бы подменить сайт, на который уходит пользователь.
   */
  function normalizeTemplate(raw) {
    let s = typeof raw === 'string' ? raw.trim() : '';
    if (!s.includes('{query}') || s.length > LIMITS.url) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(s) || /^[^/?#]+:\d/.test(s)) s = 'https://' + s;
    try {
      const a = new URL(s.split('{query}').join('aaa'));
      const b = new URL(s.split('{query}').join('bbb'));
      const same = a.host === b.host && a.username === b.username && a.password === b.password;
      return /^https?:$/.test(a.protocol) && a.hostname && same && a.protocol === b.protocol ? s : '';
    } catch (e) {
      return '';
    }
  }

  function normalizeSearch(raw) {
    const s = raw && typeof raw === 'object' ? raw : {};
    const seen = new Set(ENGINES.map((e) => e.id));
    const custom = [];
    for (const c of Array.isArray(s.custom) ? s.custom : []) {
      if (!c || typeof c !== 'object' || custom.length >= MAX_CUSTOM_ENGINES) continue;
      const name = str(c.name, LIMITS.engineName);
      const url = normalizeTemplate(c.url);
      if (!name || !url) continue;
      const id = typeof c.id === 'string' && /^[\w-]{1,64}$/.test(c.id) && !seen.has(c.id) ? c.id : uid('engine');
      seen.add(id);
      custom.push({ id, name, url });
    }
    // В файлах старых версий поля нет — остаётся прежняя пара поисковиков.
    const wanted = Array.isArray(s.enabled) ? s.enabled : DEFAULT_ENGINES;
    const enabled = [...seen].filter((id) => wanted.includes(id));
    return { enabled: enabled.length ? enabled : [ENGINES[0].id], custom };
  }

  function normalizeSettings(raw) {
    const s = raw && typeof raw === 'object' ? raw : {};
    const obj = (v) => (v && typeof v === 'object' ? v : {});
    const on = (v) => v !== false; // включено, если явно не выключено
    const search = normalizeSearch(s.search);
    const show = obj(s.show);
    const focus = obj(s.focus);
    return {
      theme: THEMES.includes(s.theme) ? s.theme : 'dark',
      lang: LANGS.includes(s.lang) ? s.lang : 'auto',
      title: str(s.title, LIMITS.pageTitle),
      accent: normalizeHex(s.accent),
      defaultSearch: search.enabled.includes(s.defaultSearch) ? s.defaultSearch : search.enabled[0],
      search,
      show: { clock: on(show.clock), date: on(show.date), search: on(show.search), filter: on(show.filter) },
      columns: COLUMNS.includes(String(s.columns)) ? String(s.columns) : 'auto',
      compact: s.compact === true,
      focusMode: s.focusMode === true,
      focus: { widget: on(focus.widget), sound: on(focus.sound), notesOpen: focus.notesOpen === true },
      background: normalizeBackground(s.background),
    };
  }

  /* ------------------------------------------------------------------ */
  /* Демо-данные                                                         */
  /* ------------------------------------------------------------------ */

  function createDemoState() {
    const t = I18n.t;
    const lang = I18n.lang;
    const link = (title, url, tooltip, showInFocus) => ({
      id: uid('link'), title, url, icon: '', tooltip, showInFocus: !!showInFocus,
    });

    return {
      version: VERSION,
      settings: normalizeSettings({}),
      notes: '',
      categories: [
        {
          id: 'cat-work', name: t('demo.work'), isWork: true, collapsed: false,
          links: [
            link('GitHub', 'https://github.com/', t('demo.github')),
            link('Gmail', 'https://mail.google.com/', t('demo.gmail')),
            link(t('demo.calendarName'), 'https://calendar.google.com/', t('demo.calendar')),
            link('Notion', 'https://www.notion.so/', t('demo.notion')),
            link('MDN', `https://developer.mozilla.org/${lang === 'ru' ? 'ru' : 'en-US'}/`, t('demo.mdn')),
            link('Stack Overflow', 'https://stackoverflow.com/', t('demo.so')),
          ],
        },
        {
          id: 'cat-personal', name: t('demo.personal'), isWork: false, collapsed: false,
          links: [
            link('YouTube', 'https://www.youtube.com/', t('demo.youtube')),
            link(t('demo.musicName'), 'https://music.yandex.ru/', t('demo.music'), true),
            link(t('demo.kinoName'), 'https://www.kinopoisk.ru/', t('demo.kino')),
            link('Reddit', 'https://www.reddit.com/', t('demo.reddit')),
            link(t('demo.wikiName'), `https://${lang}.wikipedia.org/`, t('demo.wiki')),
            link(t('demo.mapsName'), 'https://yandex.ru/maps/', t('demo.maps')),
          ],
        },
        {
          id: 'cat-projects', name: t('demo.projects'), isWork: false, collapsed: false,
          links: [
            link('GitHub Pages', 'https://pages.github.com/', t('demo.pages'), true),
            link('Figma', 'https://www.figma.com/', t('demo.figma'), true),
            link('Can I use', 'https://caniuse.com/', t('demo.caniuse'), true),
            link('CodePen', 'https://codepen.io/', t('demo.codepen')),
            link('Dribbble', 'https://dribbble.com/', t('demo.dribbble')),
          ],
        },
      ],
    };
  }

  /* ------------------------------------------------------------------ */
  /* Валидация                                                           */
  /* ------------------------------------------------------------------ */

  /**
   * Проверяет и «чинит» произвольный объект состояния.
   * Неизвестные поля отбрасываются, некорректные — заменяются значениями
   * по умолчанию, дубли id перегенерируются, ссылки без валидного URL удаляются.
   * @throws {Error} если структура совсем не похожа на конфиг.
   */
  function normalizeState(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.categories)) {
      throw new Error(I18n.t('err.noCats'));
    }

    const seen = new Set();
    const takeId = (id, prefix) => {
      let value = typeof id === 'string' && /^[\w-]{1,64}$/.test(id) && !seen.has(id) ? id : uid(prefix);
      while (seen.has(value)) value = uid(prefix);
      seen.add(value);
      return value;
    };

    const categories = raw.categories
      .filter((c) => c && typeof c === 'object')
      .map((c) => ({
        id: takeId(c.id, 'cat'),
        name: str(c.name, LIMITS.catName) || I18n.t('common.untitled'),
        isWork: c.isWork === true,
        collapsed: c.collapsed === true,
        links: (Array.isArray(c.links) ? c.links : [])
          .filter((l) => l && typeof l === 'object')
          .map((l) => {
            const url = normalizeUrl(l.url);
            if (!url) return null;
            return {
              id: takeId(l.id, 'link'),
              title: str(l.title, LIMITS.title) || hostname(url) || url,
              url,
              icon: normalizeIcon(l.icon),
              // Принимаем и альтернативные имена полей из ТЗ.
              tooltip: str(l.tooltip != null ? l.tooltip : l.description, LIMITS.tooltip),
              showInFocus: l.showInFocus === true || l.isWorkRelated === true,
            };
          })
          .filter(Boolean),
      }));

    return {
      version: VERSION,
      settings: normalizeSettings(raw.settings),
      notes: typeof raw.notes === 'string' ? raw.notes.slice(0, LIMITS.notes) : '',
      categories,
    };
  }

  /* ------------------------------------------------------------------ */
  /* localStorage                                                        */
  /* ------------------------------------------------------------------ */

  function serialize(state) {
    return { version: VERSION, settings: state.settings, notes: state.notes, categories: state.categories };
  }

  /** Сохраняет состояние. Возвращает false, если хранилище недоступно или переполнено. */
  function save(state) {
    try {
      global.localStorage.setItem(KEY, JSON.stringify(serialize(state)));
      return true;
    } catch (e) {
      return false;
    }
  }

  /**
   * Загружает состояние.
   * @returns {{state: object, isNew: boolean, recovered: boolean, available: boolean}}
   *   isNew     — первый запуск, создан демо-набор;
   *   recovered — данные были повреждены (копия сохранена в KEY + '.corrupted');
   *   available — localStorage доступен.
   */
  function load() {
    let raw;
    try {
      raw = global.localStorage.getItem(KEY);
    } catch (e) {
      return { state: createDemoState(), isNew: true, recovered: false, available: false };
    }

    if (raw == null) {
      const state = createDemoState();
      save(state);
      return { state, isNew: true, recovered: false, available: true };
    }

    try {
      return { state: normalizeState(JSON.parse(raw)), isNew: false, recovered: false, available: true };
    } catch (e) {
      try { global.localStorage.setItem(KEY + '.corrupted', raw); } catch (_) { /* нет места — не страшно */ }
      const state = createDemoState();
      save(state);
      return { state, isNew: true, recovered: true, available: true };
    }
  }

  /* ------------------------------------------------------------------ */
  /* Импорт / экспорт                                                    */
  /* ------------------------------------------------------------------ */

  /** Скачивает текущий конфиг как ccino-homepage-YYYY-MM-DD.json. */
  function exportToFile(state) {
    const payload = Object.assign({ app: 'ccino-homepage', exportedAt: new Date().toISOString() }, serialize(state));
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ccino-homepage-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** Читает и валидирует JSON-файл. Резолвится нормализованным состоянием. */
  function importFromFile(file) {
    if (!file) return Promise.reject(new Error(I18n.t('err.noFile')));
    if (file.size > 5 * 1024 * 1024) return Promise.reject(new Error(I18n.t('err.fileBig')));
    return file.text().then((text) => {
      let data;
      try { data = JSON.parse(text); } catch (e) { throw new Error(I18n.t('err.json')); }
      return normalizeState(data);
    });
  }

  global.CcinoStorage = {
    KEY,
    uid,
    hostname,
    normalizeUrl,
    normalizeIcon,
    isImageSource,
    normalizeImage,
    normalizeHex,
    normalizeTemplate,
    ENGINES,
    MAX_CUSTOM_ENGINES,
    LIMITS,
    BG_LIMITS,
    createDemoState,
    normalizeState,
    load,
    save,
    exportToFile,
    importFromFile,
  };
})(window);
