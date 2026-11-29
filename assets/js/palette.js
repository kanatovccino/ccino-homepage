/**
 * palette.js — командная палитра (Ctrl/Cmd+K).
 *
 * Модуль не знает о данных приложения: список элементов отдаёт getItems(query),
 * каждый элемент сам умеет выполниться. Фокус всегда остаётся в поле ввода,
 * выбор двигают стрелки (шаблон ARIA combobox + listbox).
 *
 * Публичный API — window.CcinoPalette.create(options).
 */
(function (global) {
  'use strict';

  const MAX_RESULTS = 60;

  const norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').trim();

  /** Идут ли символы token в text по порядку: "ghb" -> "github". */
  function isSubsequence(token, text) {
    let i = 0;
    for (const ch of text) if (ch === token[i]) i++;
    return i >= token.length;
  }

  /** Чем больше, тем лучше; 0 — не подходит. */
  function score(item, tokens) {
    const title = norm(item.title);
    const extra = norm(item.keywords);
    let total = 0;
    for (const token of tokens) {
      if (title.startsWith(token)) total += 100;
      else if (title.split(/[\s:—-]+/).some((w) => w.startsWith(token))) total += 70;
      else if (title.includes(token)) total += 45;
      else if (extra.includes(token)) total += 25;
      else if (token.length > 1 && isSubsequence(token, title)) total += 8;
      else return 0;
    }
    return total;
  }

  /**
   * @param {object} o
   * @param {HTMLDialogElement} o.dialog
   * @param {HTMLInputElement} o.input
   * @param {HTMLElement} o.list
   * @param {(query: string) => Array<{title, group, keywords?, hint?, icon: () => Node, run: (newTab: boolean) => void, always?: boolean}>} o.getItems
   * @param {(key: string) => string} o.t
   * @param {(d: HTMLDialogElement) => void} o.open
   */
  function create(o) {
    let items = [];
    let selected = 0;

    function refresh() {
      const query = o.input.value.trim();
      const tokens = norm(query).split(/\s+/).filter(Boolean);
      const all = o.getItems(query);
      if (tokens.length) {
        items = all
          .map((item, i) => ({ item, i, s: item.always ? 1 : score(item, tokens) }))
          .filter((x) => x.s > 0)
          .sort((a, b) => b.s - a.s || a.i - b.i)
          .slice(0, MAX_RESULTS)
          .map((x) => x.item);
      } else {
        items = all.filter((item) => !item.always);
      }
      selected = 0;
      draw(!tokens.length);
    }

    function make(tag, className, text) {
      const el = document.createElement(tag);
      el.className = className;
      if (text) el.textContent = text;
      return el;
    }

    /** Заголовки групп — только без запроса: найденное отсортировано по релевантности. */
    function draw(grouped) {
      const frag = document.createDocumentFragment();
      let group = '';
      items.forEach((item, i) => {
        if (grouped && item.group !== group) {
          group = item.group;
          const title = make('div', 'palette-group', group);
          title.setAttribute('role', 'presentation');
          frag.append(title);
        }
        const row = make('div', 'palette-item');
        row.id = 'palette-item-' + i;
        row.dataset.index = String(i);
        row.setAttribute('role', 'option');
        const iconBox = make('span', 'palette-icon');
        iconBox.append(item.icon());
        row.append(iconBox, make('span', 'palette-title', item.title));
        if (item.hint) row.append(make('span', 'palette-hint', item.hint));
        frag.append(row);
      });
      if (!items.length) frag.append(make('p', 'palette-empty', o.t('p.empty')));
      o.list.replaceChildren(frag);
      o.list.scrollTop = 0;
      select(0);
    }

    function select(index) {
      const rows = o.list.querySelectorAll('.palette-item');
      if (rows[selected]) rows[selected].setAttribute('aria-selected', 'false');
      selected = index;
      const row = rows[selected];
      if (!row) { o.input.removeAttribute('aria-activedescendant'); return; }
      row.setAttribute('aria-selected', 'true');
      o.input.setAttribute('aria-activedescendant', row.id);
      // Перед первой строкой показываем и заголовок её группы.
      if (selected === 0) o.list.scrollTop = 0;
      else row.scrollIntoView({ block: 'nearest' });
    }

    function run(index, newTab) {
      const item = items[index];
      if (!item) return;
      // Выполняем после закрытия, чтобы команда могла открыть свой диалог и забрать фокус.
      o.dialog.addEventListener('close', () => item.run(newTab), { once: true });
      o.dialog.close();
    }

    o.input.addEventListener('input', refresh);
    o.input.addEventListener('keydown', (e) => {
      const n = items.length;
      if (e.isComposing) return;
      if (e.key === 'ArrowDown' && n) select((selected + 1) % n);
      else if (e.key === 'ArrowUp' && n) select((selected - 1 + n) % n);
      else if (e.key === 'PageDown' && n) select(Math.min(n - 1, selected + 8));
      else if (e.key === 'PageUp' && n) select(Math.max(0, selected - 8));
      else if (e.key === 'Enter') run(selected, e.ctrlKey || e.metaKey);
      else if (e.key !== 'Tab') return;
      e.preventDefault();
    });
    // pointermove, а не mouseenter: прокрутка под неподвижной мышью не должна менять выбор.
    o.list.addEventListener('pointermove', (e) => {
      const row = e.target.closest('.palette-item');
      if (row && Number(row.dataset.index) !== selected) select(Number(row.dataset.index));
    });
    o.list.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') e.preventDefault(); });
    o.list.addEventListener('click', (e) => {
      const row = e.target.closest('.palette-item');
      if (row) run(Number(row.dataset.index), e.ctrlKey || e.metaKey);
    });

    function open() {
      if (o.dialog.open) return;
      o.input.value = '';
      o.open(o.dialog);
      refresh();
      o.input.focus();
    }

    return { open };
  }

  global.CcinoPalette = { create };
})(window);
