/**
 * focus.js — виджет режима концентрации: Pomodoro-таймер и блокнот.
 *
 * Таймер хранит момент окончания, а не счётчик, поэтому не «уплывает» в фоновой
 * вкладке и переживает перезагрузку. Его ход лежит в отдельном ключе
 * localStorage: это не настройка, в экспорт он не попадает.
 * После работы перерыв начинается сам, после перерыва таймер ждёт старта.
 *
 * Публичный API — window.CcinoFocus.create(options).
 */
(function (global) {
  'use strict';

  const KEY = 'ccino-homepage.timer';
  const DURATION = { work: 25 * 60000, break: 5 * 60000 };
  const STALE_MS = 60000; // страница была закрыта, когда время вышло: сигналить поздно
  const NOTES_DELAY = 400;

  /**
   * @param {object} o
   * @param {HTMLElement} o.root
   * @param {(key: string) => string} o.t
   * @param {(name: string) => Element} o.icon
   * @param {() => boolean} o.sound             включён ли звук
   * @param {(text: string) => boolean} o.saveNotes
   * @param {(open: boolean) => void} o.onNotesToggle
   * @param {(finished: 'work'|'break') => void} o.onPhase
   */
  function create(o) {
    const $ = (name) => o.root.querySelector(`[data-w="${name}"]`);
    const els = {
      phase: $('phase'), time: $('time'), bar: $('bar'), toggle: $('toggle'),
      reset: $('reset'), notesToggle: $('notes-toggle'), panel: $('notes-panel'), notes: $('notes'),
    };
    let active = false;
    let timer = read();
    let notesTimer = 0;

    /* ----- Состояние таймера ----- */

    function idle(phase) {
      return { phase, running: false, endAt: 0, remaining: DURATION[phase] };
    }

    function read() {
      let raw = null;
      try { raw = JSON.parse(global.localStorage.getItem(KEY)); } catch (e) { /* начнём заново */ }
      if (!raw || !DURATION[raw.phase]) return idle('work');
      const full = DURATION[raw.phase];
      const clamp = (n) => (Number.isFinite(n) ? Math.min(Math.max(n, 0), full) : full);
      if (raw.running === true && Number.isFinite(raw.endAt) && raw.endAt - Date.now() <= full) {
        return { phase: raw.phase, running: true, endAt: raw.endAt, remaining: clamp(raw.endAt - Date.now()) };
      }
      return { phase: raw.phase, running: false, endAt: 0, remaining: clamp(raw.remaining) || full };
    }

    function write() {
      try { global.localStorage.setItem(KEY, JSON.stringify(timer)); } catch (e) { /* таймер останется в памяти */ }
    }

    const left = () => (timer.running ? Math.max(0, timer.endAt - Date.now()) : timer.remaining);

    function start() {
      const ms = timer.remaining || DURATION[timer.phase];
      timer = { phase: timer.phase, running: true, endAt: Date.now() + ms, remaining: ms };
      write();
      update();
    }

    function pause() {
      timer = { phase: timer.phase, running: false, endAt: 0, remaining: left() || DURATION[timer.phase] };
      write();
      update();
    }

    function toggle() {
      unlockAudio();
      if (timer.running) pause();
      else start();
    }

    function reset() {
      timer = idle('work');
      write();
      update();
    }

    function tick() {
      if (timer.running && Date.now() >= timer.endAt) finish();
      paint();
    }

    function finish() {
      // Другая вкладка могла завершить этот же отрезок раньше — тогда берём её состояние.
      const stored = read();
      if (stored.endAt !== timer.endAt) {
        timer = stored;
        update();
        return;
      }
      const done = timer.phase;
      const late = Date.now() - timer.endAt > STALE_MS;
      timer = idle(done === 'work' ? 'break' : 'work');
      if (done === 'work' && !late) start();
      else { write(); update(); }
      if (late) return;
      if (o.sound()) chime(done);
      o.onPhase(done);
    }

    /* ----- Отсчёт ----- */

    // Таймеры фоновой вкладки браузер замедляет до раза в минуту, а воркер — нет.
    let worker = null;
    let interval = 0;

    function setTicking(on) {
      if (on === Boolean(worker || interval)) return;
      if (!on) {
        if (worker) worker.terminate();
        clearInterval(interval);
        worker = null;
        interval = 0;
        return;
      }
      try {
        const url = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 500)'], { type: 'text/javascript' }));
        worker = new Worker(url);
        URL.revokeObjectURL(url);
        worker.onmessage = tick;
        worker.onerror = () => {
          if (!worker) return;
          worker.terminate();
          worker = null;
          if (!interval) interval = setInterval(tick, 500);
        };
      } catch (e) {
        worker = null;
        interval = setInterval(tick, 500);
      }
    }

    /* ----- Звук ----- */

    let audio = null;

    /** Браузер разрешает звук только после действия пользователя. */
    function unlockAudio() {
      const Ctx = global.AudioContext || global.webkitAudioContext;
      if (!Ctx) return;
      try {
        if (!audio) audio = new Ctx();
        if (audio.state === 'suspended') audio.resume().catch(() => {});
      } catch (e) { /* без звука */ }
    }

    /** Тихий сигнал из двух-трёх нот: вверх — на перерыв, вниз — за работу. */
    function chime(done) {
      if (!audio) return;
      const play = () => {
        const notes = done === 'work' ? [523.25, 659.25, 783.99] : [659.25, 523.25];
        notes.forEach((freq, i) => {
          const at = audio.currentTime + 0.05 + i * 0.22;
          const osc = audio.createOscillator();
          const gain = audio.createGain();
          osc.frequency.value = freq;
          gain.gain.setValueAtTime(0.0001, at);
          gain.gain.exponentialRampToValueAtTime(0.07, at + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.8);
          osc.connect(gain).connect(audio.destination);
          osc.start(at);
          osc.stop(at + 0.85);
        });
      };
      if (audio.state === 'running') play();
      else audio.resume().then(play).catch(() => {});
    }

    /* ----- Отрисовка ----- */

    let shownIcon = '';

    function paint() {
      const ms = left();
      const sec = Math.ceil(ms / 1000);
      const text = `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
      if (els.time.textContent !== text) els.time.textContent = text;
      els.bar.style.transform = `scaleX(${(1 - ms / DURATION[timer.phase]).toFixed(4)})`;
    }

    function update() {
      o.root.classList.toggle('is-break', timer.phase === 'break');
      o.root.classList.toggle('is-running', timer.running);
      els.phase.textContent = o.t('w.' + timer.phase);
      const name = timer.running ? 'pause' : 'play';
      if (shownIcon !== name) {
        // Меняем только значок: в кнопке может идти волна нажатия.
        const old = els.toggle.querySelector('.icon');
        if (old) old.replaceWith(o.icon(name));
        else els.toggle.prepend(o.icon(name));
      }
      shownIcon = name;
      const label = o.t(timer.running ? 'w.pause' : 'w.start');
      els.toggle.title = label;
      els.toggle.setAttribute('aria-label', label);
      paint();
      setTicking(active && timer.running);
    }

    /* ----- Блокнот ----- */

    function flushNotes() {
      if (!notesTimer) return;
      clearTimeout(notesTimer);
      notesTimer = 0;
      o.saveNotes(els.notes.value);
    }

    function setOpen(open) {
      o.root.classList.toggle('is-open', open);
      els.notesToggle.setAttribute('aria-expanded', String(open));
      els.panel.inert = !open;
    }

    function openNotes() {
      setOpen(true);
      o.onNotesToggle(true);
      els.notes.focus();
    }

    /**
     * Приводит виджет в соответствие с состоянием приложения.
     * force — данные заменены целиком: недописанная заметка отбрасывается.
     */
    function sync({ visible, notes, open, force }) {
      if (force) { clearTimeout(notesTimer); notesTimer = 0; }
      // Пока пользователь пишет, его текст важнее пришедшего из другой вкладки.
      if (!notesTimer && els.notes.value !== notes) els.notes.value = notes;
      setOpen(open);
      active = visible;
      o.root.hidden = !visible;
      if (!visible) {
        flushNotes();
        // Невидимый таймер не должен звенеть.
        if (timer.running) { pause(); return; }
      }
      update();
      if (visible) tick();
    }

    els.toggle.addEventListener('click', toggle);
    els.reset.addEventListener('click', reset);
    els.notesToggle.addEventListener('click', () => {
      if (o.root.classList.contains('is-open')) {
        setOpen(false);
        o.onNotesToggle(false);
      } else {
        openNotes();
      }
    });
    els.notes.addEventListener('input', () => {
      clearTimeout(notesTimer);
      notesTimer = setTimeout(flushNotes, NOTES_DELAY);
    });
    els.notes.addEventListener('blur', flushNotes);
    els.notes.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); els.notes.blur(); }
    });
    global.addEventListener('pagehide', flushNotes);
    document.addEventListener('visibilitychange', () => { if (document.hidden) flushNotes(); });
    global.addEventListener('storage', (e) => {
      if (e.key !== KEY) return;
      timer = read();
      update();
    });
    // Таймер мог идти ещё до перезагрузки: разблокируем звук первым же действием.
    for (const type of ['pointerdown', 'keydown']) {
      global.addEventListener(type, () => { if (timer.running) unlockAudio(); }, { passive: true });
    }

    return { sync, toggle, reset, openNotes, flushNotes, refresh: update };
  }

  global.CcinoFocus = { KEY, DURATION, create };
})(window);
