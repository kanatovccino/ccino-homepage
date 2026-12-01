/**
 * ripple.js — волна от точки нажатия, как в Telegram.
 *
 * Один делегированный pointerdown на document: новые кнопки и ссылки получают
 * эффект без подписки. Каждое нажатие добавляет свой span.ripple, поэтому волны
 * наслаиваются. Внешний вид и обрезка по форме элемента — в style.css («Волна»);
 * список HOSTS должен совпадать со списком там.
 *
 * Публичный API — window.CcinoRipple.keep(render).
 */
(function (global) {
  'use strict';

  const HOSTS = '.link, .link-edit, .link-add, .cat-toggle, .cat-new, .icon-btn, .btn, .chip, '
    + '.engine, .search-submit, .palette-item, .toast-action, .s-row, .check-row, .engine-label, '
    + '.segmented label > span, .swatch > span, .bg-thumb';

  const reducedMotion = global.matchMedia('(prefers-reduced-motion: reduce)');
  const waves = new Map(); // волна -> pointerId
  let keeping = false;

  document.addEventListener('pointerdown', (e) => {
    if (reducedMotion.matches || e.button !== 0 || !e.target.closest) return;
    const host = e.target.closest(HOSTS);
    if (!host || host.matches(':disabled') || host.querySelector('input:disabled')) return;

    // Элемент может быть сжат (:active), а координаты волны считаются без transform.
    const rect = host.getBoundingClientRect();
    const scale = rect.width / host.offsetWidth || 1;
    const w = host.clientWidth;
    const h = host.clientHeight;
    const x = (e.clientX - rect.left) / scale - host.clientLeft;
    const y = (e.clientY - rect.top) / scale - host.clientTop;
    const r = Math.ceil(Math.hypot(Math.max(x, w - x), Math.max(y, h - y))); // до дальнего угла

    const wave = document.createElement('span');
    wave.className = 'ripple';
    wave.setAttribute('aria-hidden', 'true');
    wave.style.cssText = `left:${x - r}px;top:${y - r}px;width:${2 * r}px;height:${2 * r}px`;
    waves.set(wave, e.pointerId);
    host.append(wave);
  }, { capture: true, passive: true });

  function remove(wave) {
    waves.delete(wave);
    wave.remove();
  }

  // animationcancel приходит вместо animationend, если элемент скрыли или убрали из DOM.
  for (const type of ['animationend', 'animationcancel']) {
    document.addEventListener(type, (e) => { if (waves.has(e.target)) remove(e.target); }, true);
  }

  // Палец начал прокрутку: это не нажатие, волна быстро гаснет.
  document.addEventListener('pointercancel', (e) => {
    for (const [wave, id] of waves) {
      if (id === e.pointerId) wave.animate({ opacity: 0 }, { duration: 120, fill: 'forwards' }).onfinish = () => remove(wave);
    }
  }, true);

  /** Путь от body к элементу из порядковых номеров. */
  function pathTo(el) {
    const path = [];
    for (; el !== document.body; el = el.parentElement) path.unshift(Array.prototype.indexOf.call(el.parentElement.children, el));
    return path;
  }

  /**
   * Выполняет перерисовку, не обрывая волны: если кнопку пересоздали, волна
   * продолжается с того же кадра в новой кнопке на том же месте.
   */
  function keep(render) {
    for (const wave of waves.keys()) if (!wave.isConnected) waves.delete(wave);
    if (keeping || !waves.size) { render(); return; }
    const saved = Array.from(waves, ([wave, id]) => {
      const anim = wave.getAnimations()[0];
      return { wave, id, tag: wave.parentElement.tagName, path: pathTo(wave.parentElement), time: anim ? anim.currentTime : 0 };
    });
    keeping = true;
    try { render(); } finally { keeping = false; }
    for (const { wave, id, tag, path, time } of saved) {
      if (wave.isConnected) continue;
      waves.delete(wave);
      const host = path.reduce((el, i) => el && el.children[i], document.body);
      if (!host || host.tagName !== tag || !host.matches(HOSTS)) continue;
      const copy = wave.cloneNode();
      waves.set(copy, id);
      host.append(copy);
      const anim = copy.getAnimations()[0];
      if (anim) anim.currentTime = time;
    }
  }

  global.CcinoRipple = { keep };
})(window);
