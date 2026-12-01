/**
 * dnd.js — перетаскивание карточек на Pointer Events.
 *
 * Почему не HTML5 Drag and Drop: он не работает на сенсорных экранах и плохо
 * стилизуется. Здесь одна реализация для мыши, пера и пальца:
 *  - мышь: перетаскивание начинается после сдвига на несколько пикселей;
 *  - касание: после долгого нажатия (если разрешено опцией touchEnabled),
 *    обычный свайп по-прежнему прокручивает страницу.
 *
 * Модуль ничего не знает о данных: он двигает плейсхолдер в DOM и по окончании
 * сообщает, куда бросили элемент (id соседей), а изменение данных и
 * перерисовку делает app.js. Публичный API — window.CcinoDnD.init(options).
 */
(function (global) {
  'use strict';

  const MOUSE_THRESHOLD = 5;   // px до начала перетаскивания мышью
  const LONG_PRESS_MS = 380;   // удержание пальца до начала перетаскивания
  const TOUCH_SLOP = 10;       // px дрожания пальца, после которых считаем жест прокруткой
  const EDGE = 72;             // зона автопрокрутки у краёв окна
  const MAX_SPEED = 16;        // px за кадр

  /**
   * @param {object} o
   * @param {HTMLElement} o.root           контейнер, внутри которого работает DnD (делегирование событий)
   * @param {string} o.item                селектор перетаскиваемого элемента
   * @param {string} o.list                селектор списка внутри зоны
   * @param {string} o.zone                селектор зоны сброса (категории)
   * @param {(el: Element) => string} o.getId      id элемента
   * @param {(zone: Element) => string} o.getZoneId id зоны
   * @param {() => boolean} [o.touchEnabled]       разрешено ли перетаскивание касанием
   * @param {(zone: Element) => boolean} [o.isCollapsed] свёрнута ли зона (сброс в конец списка)
   * @param {() => void} [o.onStart]
   * @param {(r: {id, zoneId, beforeId, afterId}) => void} o.onDrop
   */
  function init(o) {
    const opt = Object.assign(
      { touchEnabled: () => true, isCollapsed: () => false, onStart() {}, onDrop() {} },
      o
    );
    let pending = null; // нажатие, которое ещё может стать перетаскиванием
    let drag = null;    // активное перетаскивание
    let raf = 0;

    opt.root.addEventListener('pointerdown', onPointerDown);
    // Отключаем нативный drag ссылок и картинок.
    opt.root.addEventListener('dragstart', (e) => {
      if (e.target.closest && e.target.closest(opt.item)) e.preventDefault();
    });
    // Долгое нажатие на ссылку открывает контекстное меню — не во время перетаскивания.
    opt.root.addEventListener('contextmenu', (e) => {
      if (drag || (pending && pending.touch)) e.preventDefault();
    });
    // Пока тащим пальцем, страница не должна прокручиваться.
    document.addEventListener('touchmove', (e) => { if (drag) e.preventDefault(); }, { passive: false });
    document.addEventListener('keydown', (e) => {
      if (drag && e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        finish(false);
      }
    }, true);

    function onPointerDown(e) {
      if (drag || pending || !e.isPrimary || e.button !== 0) return;
      const el = e.target.closest(opt.item);
      if (!el || e.target.closest('[data-no-drag]')) return;
      const touch = e.pointerType !== 'mouse';
      if (touch && !opt.touchEnabled()) return;

      pending = {
        el, touch, target: e.target, pointerId: e.pointerId,
        x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, timer: 0,
      };
      if (touch) pending.timer = setTimeout(() => { if (pending) begin(); }, LONG_PRESS_MS);

      window.addEventListener('pointermove', onMove, { passive: false });
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
    }

    function onMove(e) {
      if (pending && e.pointerId === pending.pointerId) {
        pending.x = e.clientX;
        pending.y = e.clientY;
        const dist = Math.hypot(e.clientX - pending.x0, e.clientY - pending.y0);
        if (pending.touch) {
          if (dist > TOUCH_SLOP) reset(); // это прокрутка, а не перетаскивание
        } else if (dist > MOUSE_THRESHOLD) {
          begin();
        }
        return;
      }
      if (drag && e.pointerId === drag.pointerId) {
        e.preventDefault();
        drag.x = e.clientX;
        drag.y = e.clientY;
        update();
      }
    }

    function onUp(e) {
      if (pending && e.pointerId === pending.pointerId) { reset(); return; }
      if (drag && e.pointerId === drag.pointerId) finish(true);
    }

    function onCancel() {
      if (pending) reset();
      if (drag) finish(false);
    }

    function reset() {
      if (pending) clearTimeout(pending.timer);
      pending = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    }

    /** Превращает нажатие в перетаскивание: создаёт «призрак» и плейсхолдер. */
    function begin() {
      const p = pending;
      clearTimeout(p.timer);
      pending = null;

      // Касание неявно захватывает указатель — отпускаем, чтобы elementFromPoint
      // и события шли к элементам под пальцем.
      try {
        if (p.target.hasPointerCapture && p.target.hasPointerCapture(p.pointerId)) {
          p.target.releasePointerCapture(p.pointerId);
        }
      } catch (err) { /* не критично */ }

      const rect = p.el.getBoundingClientRect();
      const ghost = p.el.cloneNode(true);
      for (const wave of ghost.querySelectorAll('.ripple')) wave.remove(); // волна нажатия в призраке не нужна
      ghost.classList.add('dnd-ghost');
      ghost.setAttribute('aria-hidden', 'true');
      ghost.style.width = rect.width + 'px';
      ghost.style.height = rect.height + 'px';

      const placeholder = document.createElement('div');
      placeholder.className = 'dnd-placeholder';
      placeholder.style.height = rect.height + 'px';

      p.el.before(placeholder);
      p.el.classList.add('dnd-source');
      document.body.append(ghost);
      document.body.classList.add('is-dragging');

      drag = {
        el: p.el, ghost, placeholder, pointerId: p.pointerId,
        dx: p.x - rect.left, dy: p.y - rect.top, x: p.x, y: p.y, zone: null,
      };
      opt.onStart();
      update();
      raf = requestAnimationFrame(autoScroll);
    }

    /** Двигает призрак за указателем и плейсхолдер — в ближайшую позицию. */
    function update() {
      const d = drag;
      d.ghost.style.transform = `translate3d(${d.x - d.dx}px, ${d.y - d.dy}px, 0) rotate(1.5deg)`;

      const under = document.elementFromPoint(d.x, d.y);
      const found = under && under.closest(opt.zone);
      const zone = found && opt.root.contains(found) ? found : null;
      if (zone !== d.zone) {
        if (d.zone) d.zone.classList.remove('is-drop-target');
        if (zone) zone.classList.add('is-drop-target');
        d.zone = zone;
      }
      if (!zone) return;

      const list = zone.querySelector(opt.list);
      if (!list) return;

      // В свёрнутую категорию бросаем в конец.
      if (opt.isCollapsed(zone)) {
        if (list.lastElementChild !== d.placeholder) list.append(d.placeholder);
        return;
      }

      const items = Array.from(list.querySelectorAll(opt.item)).filter((n) => n !== d.el && !n.hidden);
      if (!items.length) {
        if (d.placeholder.parentNode !== list) list.append(d.placeholder);
        return;
      }

      let best = null;
      let bestDist = Infinity;
      for (const n of items) {
        const r = n.getBoundingClientRect();
        const dist = Math.hypot(d.x - (r.left + r.width / 2), d.y - (r.top + r.height / 2));
        if (dist < bestDist) { bestDist = dist; best = n; }
      }
      const r = best.getBoundingClientRect();
      const after = d.y > r.bottom ? true : d.y < r.top ? false : d.x > r.left + r.width / 2;
      if (after) {
        if (best.nextElementSibling !== d.placeholder) best.after(d.placeholder);
      } else if (best.previousElementSibling !== d.placeholder) {
        best.before(d.placeholder);
      }
    }

    /** Прокрутка страницы, когда указатель у верхнего/нижнего края. */
    function autoScroll() {
      if (!drag) return;
      const h = window.innerHeight;
      let v = 0;
      if (drag.y < EDGE) v = -MAX_SPEED * (1 - Math.max(drag.y, 0) / EDGE);
      else if (drag.y > h - EDGE) v = MAX_SPEED * (1 - Math.max(h - drag.y, 0) / EDGE);
      if (v) {
        window.scrollBy(0, v);
        update();
      }
      raf = requestAnimationFrame(autoScroll);
    }

    /** Ближайший видимый соседний элемент плейсхолдера (вперёд или назад). */
    function siblingId(dir) {
      let n = drag.placeholder[dir];
      while (n) {
        if (n.matches(opt.item) && n !== drag.el && !n.hidden) return opt.getId(n);
        n = n[dir];
      }
      return null;
    }

    /** Завершает перетаскивание; при commit=true сообщает результат. */
    function finish(commit) {
      const d = drag;
      const zone = d.placeholder.parentNode && d.placeholder.parentNode.closest(opt.zone);
      const result = commit && zone
        ? {
            id: opt.getId(d.el),
            zoneId: opt.getZoneId(zone),
            beforeId: siblingId('nextElementSibling'),
            afterId: siblingId('previousElementSibling'),
          }
        : null;

      cancelAnimationFrame(raf);
      d.ghost.remove();
      d.placeholder.remove();
      d.el.classList.remove('dnd-source');
      if (d.zone) d.zone.classList.remove('is-drop-target');
      document.body.classList.remove('is-dragging');
      drag = null;
      reset();
      suppressClick();

      if (result) opt.onDrop(result);
    }

    /** Гасит click, который браузер отправит сразу после отпускания. */
    function suppressClick() {
      const block = (e) => { e.preventDefault(); e.stopPropagation(); };
      window.addEventListener('click', block, true);
      setTimeout(() => window.removeEventListener('click', block, true), 0);
    }
  }

  global.CcinoDnD = { init };
})(window);
