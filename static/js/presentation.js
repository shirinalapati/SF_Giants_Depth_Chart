// Presentation mode: deck, presenter view, slide overview and PDF export for the
// slides in js/slides.js. The route lives in the hash, so any slide can be linked:
//   #s=3              the deck at slide 3
//   #presenter&s=3    presenter view: notes, timer, current and next slide
//   #print            every slide, one per page, then the print dialog (Save as PDF)
//   #print&noprint    the same pages without opening the dialog
(function (global) {
  'use strict';

  const S = global.GiantsSlides;
  const SLIDE_W = 1280;
  const SLIDE_H = 720;
  const CHANNEL = 'giants-depth-chart-deck';
  const total = () => S.SLIDES.length;

  function parseRoute(hash) {
    const params = new URLSearchParams(String(hash || '').replace(/^#\/?/, ''));
    const mode = params.has('print') ? 'print' : params.has('presenter') ? 'presenter' : 'deck';
    const n = parseInt(params.get('s'), 10);
    return {
      mode,
      slide: Number.isFinite(n) ? Math.min(Math.max(n, 1), total()) : 1,
      autoPrint: mode === 'print' && !params.has('noprint')
    };
  }

  const routeHash = (mode, slide) =>
    mode === 'presenter' ? `#presenter&s=${slide}` : mode === 'print' ? '#print' : `#s=${slide}`;

  const KEYS = {
    ArrowRight: 'next', ' ': 'next', Spacebar: 'next', PageDown: 'next', ArrowDown: 'next',
    ArrowLeft: 'prev', PageUp: 'prev', ArrowUp: 'prev', Backspace: 'prev',
    Home: 'first', End: 'last', Escape: 'overview',
    f: 'fullscreen', F: 'fullscreen', p: 'presenter', P: 'presenter', t: 'timer', T: 'timer'
  };

  function keyAction(event) {
    if (!event || event.ctrlKey || event.metaKey || event.altKey) return null;
    return Object.prototype.hasOwnProperty.call(KEYS, event.key) ? KEYS[event.key] : null;
  }

  // m:ss, or h:mm:ss past an hour.
  function clock(ms) {
    const seconds = Math.max(0, Math.round(ms / 1000));
    const h = Math.floor(seconds / 3600);
    const m = Math.floor(seconds % 3600 / 60);
    const s = String(seconds % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
  }

  // Compare elapsed time with the planned minutes: behind once this slide's
  // budget has run out, ahead while its planned start is still in the future.
  function pace(elapsedMs, index) {
    const minutes = elapsedMs / 60000;
    const start = S.plannedStart(index);
    const end = start + S.SLIDES[index].minutes;
    if (minutes > end) return { state: 'behind', ms: (minutes - end) * 60000 };
    if (minutes < start) return { state: 'ahead', ms: (start - minutes) * 60000 };
    return { state: 'on', ms: 0 };
  }

  function notesHtml(index) {
    const slide = S.SLIDES[index];
    const notes = slide.notes || {};
    return `<p class="p-budget">Budget ${clock(slide.minutes * 60000)} · planned start ${clock(S.plannedStart(index) * 60000)}</p>
      <ul class="p-points">${(notes.points || []).map(point => `<li>${S.esc(point)}</li>`).join('')}</ul>
      ${notes.transition ? `<p class="p-line"><b>Transition</b> ${S.esc(notes.transition)}</p>` : ''}
      ${notes.confirm ? `<p class="p-line"><b>Check</b> ${S.esc(notes.confirm)}</p>` : ''}`;
  }

  // Elapsed-time clock. The deck and presenter windows share its state.
  function createTimer(now = () => Date.now()) {
    let state = { running: true, startedAt: now(), banked: 0 };
    const elapsed = () => state.banked + (state.running ? now() - state.startedAt : 0);
    return {
      elapsed,
      running: () => state.running,
      toggle() {
        state = state.running ? { running: false, startedAt: 0, banked: elapsed() }
          : { running: true, startedAt: now(), banked: state.banked };
        return { ...state };
      },
      reset() {
        state = { running: true, startedAt: now(), banked: 0 };
        return { ...state };
      },
      adopt(next) {
        if (next && typeof next.banked === 'number') {
          state = { running: !!next.running, startedAt: Number(next.startedAt) || now(), banked: next.banked };
        }
      },
      snapshot: () => ({ ...state })
    };
  }

  function start() {
    const doc = global.document;
    const root = doc.getElementById('deck');
    const channel = typeof global.BroadcastChannel === 'function' ? new global.BroadcastChannel(CHANNEL) : null;
    const timer = createTimer();
    let route = parseRoute(global.location.hash);
    let index = route.slide - 1;
    let ctx = S.summarize(null, null);
    let loaded = false;
    let view = null;
    let printed = false;
    const $ = id => doc.getElementById(id);
    const post = message => { if (channel && route.mode !== 'print') channel.postMessage(message); };

    function go(next, remote) {
      const target = Math.min(Math.max(next, 0), total() - 1);
      if (target === index) return;
      index = target;
      global.history.replaceState(null, '', routeHash(route.mode, index + 1));
      view.show();
      if (!remote) post({ type: 'goto', index });
    }

    function mount() {
      doc.body.className = `mode-${route.mode}`;
      view = route.mode === 'presenter' ? presenterView() : route.mode === 'print' ? printView() : deckView();
      view.show();
      if (loaded && view.ready) view.ready();
    }

    // Slide content inside a thumbnail or preview is a picture, not controls.
    const preview = (i, extra = '') =>
      `<span class="preview${extra}" aria-hidden="true" inert>${S.slideHtml(i, ctx)}</span>`;

    function deckView() {
      root.innerHTML = `
        <div class="deck-shell" id="shell">
          <div class="viewport" id="viewport"><div class="stage" id="stage"></div></div>
          <nav class="bar" aria-label="Presentation controls">
            <a class="bar-btn" href="/">← Back to app</a>
            <button class="bar-btn" id="b-overview" type="button" title="All slides (Esc)">Slides</button>
            <span class="bar-gap"></span>
            <button class="bar-btn" id="b-prev" type="button" aria-label="Previous slide">‹ Prev</button>
            <span class="counter" id="counter" aria-label="Slide counter"></span>
            <button class="bar-btn" id="b-next" type="button" aria-label="Next slide">Next ›</button>
            <span class="bar-gap"></span>
            <button class="bar-btn timer" id="b-timer" type="button" title="Elapsed time. Click to reset; T pauses."></button>
            <button class="bar-btn" id="b-presenter" type="button" title="Notes, timer and next slide (P)">Presenter view</button>
            <button class="bar-btn" id="b-full" type="button" title="Full screen (F)">Full screen</button>
            <button class="bar-btn accent" id="b-pdf" type="button" title="Every slide, one per page">Export PDF</button>
          </nav>
          <p class="sr-only" id="announce" aria-live="polite"></p>
          <p class="toast" id="toast" role="status" hidden></p>
          <dialog class="overview" id="overview" aria-label="All slides">
            <div class="overview-head"><h2>All slides</h2>
              <button class="bar-btn" id="b-close" type="button">Close</button></div>
            <div class="thumbs" id="thumbs"></div>
          </dialog>
        </div>`;
      const shell = $('shell');
      const viewport = $('viewport');
      const stage = $('stage');
      const overview = $('overview');
      let announced = -1;
      let hideTimer = 0;
      let toastTimer = 0;

      function fit() {
        const k = Math.min(viewport.clientWidth / SLIDE_W, viewport.clientHeight / SLIDE_H) || 1;
        stage.style.transform = `translate(-50%, -50%) scale(${k})`;
      }
      if (typeof global.ResizeObserver === 'function') new global.ResizeObserver(fit).observe(viewport);
      else global.addEventListener('resize', fit);

      function show() {
        stage.innerHTML = S.slideHtml(index, ctx);
        if (announced !== index) {
          stage.firstElementChild.classList.add('enter');
          $('announce').textContent = `Slide ${index + 1} of ${total()}: ${S.SLIDES[index].title}`;
          announced = index;
        }
        $('counter').textContent = `${index + 1} / ${total()}`;
        $('b-prev').disabled = index === 0;
        $('b-next').disabled = index === total() - 1;
        doc.title = `${S.SLIDES[index].title} · ${S.PROJECT}`;
        if (overview.open) markCurrent();
        fit();
        tick();
      }

      function tick() {
        $('b-timer').textContent = clock(timer.elapsed()) + (timer.running() ? '' : ' (paused)');
      }

      function toast(text) {
        $('toast').textContent = text;
        $('toast').hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4000);
      }

      function markCurrent() {
        $('thumbs').querySelectorAll('.thumb').forEach((thumb, i) => {
          thumb.classList.toggle('current', i === index);
          if (i === index) thumb.setAttribute('aria-current', 'true'); else thumb.removeAttribute('aria-current');
        });
      }

      function openOverview() {
        $('thumbs').innerHTML = S.SLIDES.map((slide, i) => `<button class="thumb" type="button" data-go="${i}"
          aria-label="Slide ${i + 1}: ${S.esc(slide.title)}">${preview(i)}<span class="thumb-label">${i + 1}. ${S.esc(slide.title)}</span></button>`).join('');
        markCurrent();
        overview.showModal();
        const current = $('thumbs').querySelector('.thumb.current');
        if (current) current.focus();
      }

      function openPresenter() {
        const url = `${global.location.pathname}${routeHash('presenter', index + 1)}`;
        if (!global.open(url, 'giants-presenter', 'popup,width=1280,height=800')) {
          toast('Allow pop-ups for this page to open the presenter view.');
        }
      }

      function exportPdf() {
        if (!global.open(`${global.location.pathname}#print`, '_blank')) global.location.hash = 'print';
      }

      function toggleFullscreen() {
        if (doc.fullscreenElement) doc.exitFullscreen();
        else if (doc.documentElement.requestFullscreen) {
          doc.documentElement.requestFullscreen().catch(() => toast('Full screen is not available here.'));
        }
      }

      // In full screen the control bar hides after 2.5 s without mouse movement.
      function wake() {
        shell.classList.remove('bar-hidden');
        clearTimeout(hideTimer);
        if (doc.fullscreenElement) hideTimer = setTimeout(() => shell.classList.add('bar-hidden'), 2500);
      }

      function onFullscreen() {
        shell.classList.toggle('is-full', !!doc.fullscreenElement);
        $('b-full').textContent = doc.fullscreenElement ? 'Exit full screen' : 'Full screen';
        wake();
        fit();
      }

      function key(action) {
        switch (action) {
          case 'next': go(index + 1); break;
          case 'prev': go(index - 1); break;
          case 'first': go(0); break;
          case 'last': go(total() - 1); break;
          case 'overview': openOverview(); break;
          case 'fullscreen': toggleFullscreen(); break;
          case 'presenter': openPresenter(); break;
          case 'timer': post({ type: 'timer', state: timer.toggle() }); tick(); break;
          default: return false;
        }
        wake();
        return true;
      }

      $('b-prev').onclick = () => go(index - 1);
      $('b-next').onclick = () => go(index + 1);
      $('b-overview').onclick = openOverview;
      $('b-close').onclick = () => overview.close();
      $('b-timer').onclick = () => { post({ type: 'timer', state: timer.reset() }); tick(); };
      $('b-presenter').onclick = openPresenter;
      $('b-full').onclick = toggleFullscreen;
      $('b-pdf').onclick = exportPdf;
      $('thumbs').addEventListener('click', event => {
        const thumb = event.target.closest('[data-go]');
        if (!thumb) return;
        overview.close();
        go(Number(thumb.dataset.go));
      });
      overview.addEventListener('click', event => { if (event.target === overview) overview.close(); });
      shell.addEventListener('mousemove', wake);
      // A click on the slide itself (not a link or control) advances.
      viewport.addEventListener('click', event => {
        if (event.target.closest('a, button, input, select, textarea, [tabindex]')) return;
        if (global.getSelection && String(global.getSelection())) return;
        go(index + 1);
      });

      return { show, tick, key, onFullscreen, blocking: () => overview.open };
    }

    function presenterView() {
      root.innerHTML = `
        <div class="presenter">
          <header class="p-head">
            <span class="p-clock" id="p-clock" title="Current time"></span>
            <button class="bar-btn timer" id="p-timer" type="button" title="Elapsed time. Click to reset; T pauses."></button>
            <span class="p-pace" id="p-pace"></span>
            <span class="p-plan">Planned ${clock(S.plannedTotal() * 60000)}</span>
            <span class="bar-gap"></span>
            <span class="counter" id="p-counter" aria-label="Slide counter"></span>
          </header>
          <main class="p-main">
            <section class="p-pane p-now" aria-label="Current slide"><h2>Now</h2><div class="mini" id="p-now"></div></section>
            <section class="p-pane p-next" aria-label="Next slide"><h2>Next</h2><div class="mini" id="p-next"></div></section>
            <section class="p-pane p-notes" id="p-notes" aria-label="Speaker notes"></section>
          </main>
          <footer class="p-foot">
            <button class="bar-btn" id="p-prev" type="button">‹ Prev</button>
            <button class="bar-btn" id="p-forward" type="button">Next ›</button>
            <span class="p-hint">Arrow keys move both windows · Home / End · T pauses the timer</span>
          </footer>
        </div>`;

      function fitMini() {
        doc.querySelectorAll('.mini').forEach(box => {
          const slide = box.querySelector('.slide');
          if (slide) slide.style.transform = `scale(${box.clientWidth / SLIDE_W})`;
        });
      }
      if (typeof global.ResizeObserver === 'function') new global.ResizeObserver(fitMini).observe(root);
      else global.addEventListener('resize', fitMini);

      function show() {
        $('p-now').innerHTML = preview(index);
        $('p-next').innerHTML = index + 1 < total() ? preview(index + 1) : '<p class="p-end">End of the deck</p>';
        $('p-notes').innerHTML = `<h2>Notes · ${S.esc(S.SLIDES[index].title)}</h2>${notesHtml(index)}`;
        $('p-counter').textContent = `${index + 1} / ${total()}`;
        $('p-prev').disabled = index === 0;
        $('p-forward').disabled = index === total() - 1;
        doc.title = `Presenter · ${index + 1} / ${total()} · ${S.PROJECT}`;
        fitMini();
        tick();
      }

      function tick() {
        $('p-clock').textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        $('p-timer').textContent = clock(timer.elapsed()) + (timer.running() ? '' : ' (paused)');
        const p = pace(timer.elapsed(), index);
        $('p-pace').className = `p-pace ${p.state}`;
        $('p-pace').textContent = p.state === 'behind' ? `Behind by ${clock(p.ms)}`
          : p.state === 'ahead' ? `Ahead by ${clock(p.ms)}` : 'On pace';
      }

      function key(action) {
        switch (action) {
          case 'next': go(index + 1); break;
          case 'prev': go(index - 1); break;
          case 'first': go(0); break;
          case 'last': go(total() - 1); break;
          case 'timer': post({ type: 'timer', state: timer.toggle() }); tick(); break;
          default: return false;
        }
        return true;
      }

      $('p-prev').onclick = () => go(index - 1);
      $('p-forward').onclick = () => go(index + 1);
      $('p-timer').onclick = () => { post({ type: 'timer', state: timer.reset() }); tick(); };
      return { show, tick, key };
    }

    function printView() {
      root.innerHTML = `
        <div class="print-toolbar">
          <p><b>Export PDF</b>: in the print dialog, choose <b>Save as PDF</b> as the destination.
            Each slide prints on its own 16:9 page.</p>
          <button class="bar-btn accent" id="pr-print" type="button">Print / Save as PDF</button>
          <a class="bar-btn" href="#s=1">Back to slides</a>
        </div>
        <div class="print-deck" id="print-deck"></div>`;
      $('pr-print').onclick = () => global.print();
      doc.title = `${S.PROJECT} · Presentation`;

      function show() { $('print-deck').innerHTML = S.printHtml(ctx); }

      // Print once the live numbers are in and the fonts are ready.
      function ready() {
        if (!route.autoPrint || printed) return;
        printed = true;
        const fonts = doc.fonts && doc.fonts.ready ? doc.fonts.ready : Promise.resolve();
        fonts.then(() => setTimeout(() => global.print(), 300));
      }

      return { show, tick() {}, ready };
    }

    doc.addEventListener('keydown', event => {
      if (!view.key || (view.blocking && view.blocking())) return;
      const target = event.target;
      if ((event.key === ' ' || event.key === 'Enter') && target && target.closest && target.closest('button, a, [tabindex]')) return;
      const action = keyAction(event);
      if (action && view.key(action)) event.preventDefault();
    });
    doc.addEventListener('fullscreenchange', () => { if (view.onFullscreen) view.onFullscreen(); });
    global.addEventListener('hashchange', () => {
      const next = parseRoute(global.location.hash);
      if (next.mode !== route.mode) {
        route = next;
        index = next.slide - 1;
        mount();
      } else if (next.slide - 1 !== index) go(next.slide - 1);
    });
    if (channel) {
      channel.onmessage = ({ data }) => {
        if (!data || typeof data !== 'object' || route.mode === 'print') return;
        if (data.type === 'goto' && Number.isInteger(data.index)) go(data.index, true);
        else if (data.type === 'timer') { timer.adopt(data.state); view.tick(); }
        else if (data.type === 'hello') {
          post({ type: 'goto', index });
          post({ type: 'timer', state: timer.snapshot() });
        }
      };
    }

    mount();
    // A new presenter window asks the deck where it is; a new deck keeps its own slide.
    if (route.mode === 'presenter') post({ type: 'hello' });
    setInterval(() => view.tick(), 1000);

    // Live numbers: table summary and roster snapshot from the Java app.
    const get = url => global.fetch(url, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
    Promise.all([get('/api/stats'), get('/api/data')]).then(([stats, chart]) => {
      ctx = S.summarize(stats, chart);
      loaded = true;
      view.show();
      if (view.ready) view.ready();
    });
  }

  global.GiantsDeck = { parseRoute, routeHash, keyAction, clock, pace, notesHtml, createTimer, start };
  if (global.document && typeof global.document.getElementById === 'function' && global.document.getElementById('deck')) start();
})(typeof window !== 'undefined' ? window : globalThis);
