/**
 * storage.js — слой хранения данных Ccino's Homepage.
 *
 * Отвечает за:
 *  - чтение/запись состояния в localStorage;
 *  - валидацию и нормализацию данных (в том числе импортированных из файла);
 *  - демо-набор для первого запуска;
 *  - экспорт/импорт конфигурации в JSON.
 *
 * Модуль подключается обычным <script> (без ES-модулей), чтобы страница
 * работала и при открытии через file://. Публичный API — window.CcinoStorage.
 */
(function (global) {
  'use strict';

  const KEY = 'ccino-homepage';
  const VERSION = 1;
  const THEMES = ['dark', 'light', 'system'];
  const ENGINES = ['google', 'yandex'];
  const LIMITS = { catName: 60, title: 80, tooltip: 300, url: 2048, icon: 200000 };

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
  /* Демо-данные                                                         */
  /* ------------------------------------------------------------------ */

  function createDemoState() {
    const link = (title, url, tooltip, showInFocus) => ({
      id: uid('link'), title, url, icon: '', tooltip, showInFocus: !!showInFocus,
    });

    return {
      version: VERSION,
      settings: { theme: 'dark', defaultSearch: 'google', focusMode: false, background: defaultBackground() },
      categories: [
        {
          id: 'cat-work', name: 'Рабочая', isWork: true, collapsed: false,
          links: [
            link('GitHub', 'https://github.com/', 'Репозитории и проекты'),
            link('Gmail', 'https://mail.google.com/', 'Рабочая почта'),
            link('Календарь', 'https://calendar.google.com/', 'Встречи и дедлайны'),
            link('Notion', 'https://www.notion.so/', 'Заметки, задачи и документация'),
            link('MDN', 'https://developer.mozilla.org/ru/', 'Справочник по веб-технологиям'),
            link('Stack Overflow', 'https://stackoverflow.com/', 'Ответы на вопросы по коду'),
          ],
        },
        {
          id: 'cat-personal', name: 'Личная', isWork: false, collapsed: false,
          links: [
            link('YouTube', 'https://www.youtube.com/', 'Видео и подписки'),
            link('Яндекс Музыка', 'https://music.yandex.ru/', 'Фоновая музыка — остаётся и в режиме концентрации', true),
            link('Кинопоиск', 'https://www.kinopoisk.ru/', 'Фильмы и сериалы на вечер'),
            link('Reddit', 'https://www.reddit.com/', 'Лента сообществ'),
            link('Википедия', 'https://ru.wikipedia.org/', 'Свободная энциклопедия'),
            link('Яндекс Карты', 'https://yandex.ru/maps/', 'Маршруты и места'),
          ],
        },
        {
          id: 'cat-projects', name: 'Проекты', isWork: false, collapsed: false,
          links: [
            link('GitHub Pages', 'https://pages.github.com/', 'Хостинг для этой страницы', true),
            link('Figma', 'https://www.figma.com/', 'Макеты и прототипы', true),
            link('Can I use', 'https://caniuse.com/', 'Поддержка CSS и JS в браузерах', true),
            link('CodePen', 'https://codepen.io/', 'Песочница для экспериментов'),
            link('Dribbble', 'https://dribbble.com/', 'Вдохновение для дизайна'),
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
      throw new Error('в файле нет списка категорий');
    }

    const s = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
    const settings = {
      theme: THEMES.includes(s.theme) ? s.theme : 'dark',
      defaultSearch: ENGINES.includes(s.defaultSearch) ? s.defaultSearch : 'google',
      focusMode: s.focusMode === true,
      background: normalizeBackground(s.background),
    };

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
        name: str(c.name, LIMITS.catName) || 'Без названия',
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

    return { version: VERSION, settings, categories };
  }

  /* ------------------------------------------------------------------ */
  /* localStorage                                                        */
  /* ------------------------------------------------------------------ */

  function serialize(state) {
    return { version: VERSION, settings: Object.assign({}, state.settings), categories: state.categories };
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
    if (!file) return Promise.reject(new Error('файл не выбран'));
    if (file.size > 5 * 1024 * 1024) return Promise.reject(new Error('файл больше 5 МБ'));
    return file.text().then((text) => {
      let data;
      try { data = JSON.parse(text); } catch (e) { throw new Error('файл не является корректным JSON'); }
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
    BG_LIMITS,
    createDemoState,
    normalizeState,
    load,
    save,
    exportToFile,
    importFromFile,
  };
})(window);
