/* =============================================================================
   Rainbow Abacus - application layer
   -----------------------------------------------------------------------------
   Owns the DOM, touch handling, dialogs, persistence and modes. All counting
   and geometry decisions are delegated to AbacusCore so they stay testable.

   Deliberately written without modern syntax (no let/const/arrow/async) so the
   single HTML file also runs on older Android WebViews without transpiling.
   ========================================================================== */
(function () {
  'use strict';

  var C = window.AbacusCore;
  function $(id) { return document.getElementById(id); }

  var app = $('app');
  var rodsEl = $('rods');
  var boardEl = $('board');
  var stageEl = $('stage');
  var labelsEl = $('rodLabels');

  /* ------------------------------------------------------------ settings -- */

  var STORE_KEY = 'rainbow-abacus.settings.v1';

  var DEFAULTS = {
    rods: 7,
    theme: 'rainbow',
    beadScale: 1,
    animMs: 180,
    labels: true,
    digits: true,
    leadingZeros: false,
    group: true,
    sound: true,
    answer: true,
    awake: true,
    lockLandscape: true
  };

  var storageWorks = true;
  var S = loadSettings();

  function sanitise(raw) {
    var s = {};
    for (var k in DEFAULTS) {
      if (Object.prototype.hasOwnProperty.call(DEFAULTS, k)) { s[k] = DEFAULTS[k]; }
    }
    if (raw && typeof raw === 'object') {
      for (var key in DEFAULTS) {
        if (!Object.prototype.hasOwnProperty.call(DEFAULTS, key)) { continue; }
        var v = raw[key];
        if (v === undefined || v === null) { continue; }
        if (typeof DEFAULTS[key] === 'boolean') { s[key] = !!v; }
        else if (typeof DEFAULTS[key] === 'number') {
          var n = Number(v);
          if (isFinite(n)) { s[key] = n; }
        } else { s[key] = String(v); }
      }
    }
    s.rods = C.clampRodCount(s.rods);
    s.beadScale = Math.min(1, Math.max(0.6, s.beadScale));
    s.animMs = Math.min(600, Math.max(0, Math.round(s.animMs)));
    if (!C.THEMES[s.theme]) { s.theme = DEFAULTS.theme; }
    return s;
  }

  /* localStorage genuinely works from a file:// page in Chrome, but a private
     window or a locked-down WebView can still refuse it. When that happens we
     fall back to the URL hash so a home-screen shortcut keeps its settings,
     and we say so in Settings rather than silently losing preferences. */
  function loadSettings() {
    var raw = null;
    try { raw = window.localStorage.getItem(STORE_KEY); }
    catch (e) { storageWorks = false; }
    if (!raw) { raw = readHash(); }
    var parsed = null;
    try { parsed = raw ? JSON.parse(raw) : null; } catch (e2) { parsed = null; }
    return sanitise(parsed);
  }

  function saveSettings() {
    var json = JSON.stringify(S);
    try {
      window.localStorage.setItem(STORE_KEY, json);
      storageWorks = true;
      return;
    } catch (e) { storageWorks = false; }
    writeHash(json);
  }

  function readHash() {
    var m = /[#&]s=([^&]+)/.exec(window.location.hash || '');
    if (!m) { return null; }
    try { return decodeURIComponent(m[1]); } catch (e) { return null; }
  }

  function writeHash(json) {
    var frag = '#s=' + encodeURIComponent(json);
    try { window.history.replaceState(null, '', frag); }
    catch (e) {
      try { window.location.hash = frag; } catch (e2) { /* nothing left to try */ }
    }
  }

  /* --------------------------------------------------------------- state -- */

  var rods = C.createRods(S.rods);
  var past = [];
  var future = [];
  var layout = C.computeLayout(360, 300, S.rods, S.beadScale);

  var practice = { on: false, target: 0, auto: true, min: 10, max: 99, solved: false };
  var stepPlace = 0;

  var HISTORY_LIMIT = 250;

  function snapshot() { return C.serialize(rods); }

  function commit(before) {
    var after = snapshot();
    if (after === before) { return false; }
    past.push(before);
    if (past.length > HISTORY_LIMIT) { past.shift(); }
    future.length = 0;
    return true;
  }

  function restore(serialised, animate) {
    var next = C.deserialize(serialised);
    if (!next) { return; }
    if (next.length !== rods.length) {
      S.rods = next.length;
      saveSettings();
      rods = next;
      buildBoard();
      applyLayout();
    } else {
      rods = next;
    }
    render(animate !== false);
  }

  function undo() {
    if (!past.length) { return; }
    future.push(snapshot());
    restore(past.pop(), true);
    Sound.click();
  }

  function redo() {
    if (!future.length) { return; }
    past.push(snapshot());
    restore(future.pop(), true);
    Sound.click();
  }

  /* --------------------------------------------------------------- sound -- */

  var Sound = (function () {
    var ctx = null;
    var last = 0;

    function ensure() {
      if (!S.sound) { return null; }
      if (!ctx) {
        var Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) { return null; }
        try { ctx = new Ctor(); } catch (e) { return null; }
      }
      if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e2) { /* ignore */ } }
      return ctx;
    }

    function tone(freq, drop, peak, len, type) {
      var c = ensure();
      if (!c) { return; }
      var t = c.currentTime;
      var osc = c.createOscillator();
      var gain = c.createGain();
      osc.type = type || 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(drop, t + len * 0.7);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(peak, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + len);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(t);
      osc.stop(t + len + 0.02);
    }

    return {
      unlock: ensure,
      click: function () {
        var now = Date.now();
        if (now - last < 35) { return; }   /* keep fast drags from buzzing */
        last = now;
        tone(760, 230, 0.16, 0.075, 'triangle');
      },
      chime: function () {
        tone(880, 870, 0.14, 0.16, 'sine');
        window.setTimeout(function () { tone(1320, 1310, 0.12, 0.22, 'sine'); }, 90);
      }
    };
  })();

  /* ------------------------------------------------------- board building -- */

  function gradientId(hex) { return 'bg' + hex.replace('#', ''); }

  /* Facet shading in a single gradient. The bead is three horizontal bands -
     upper cone, equator ridge, lower cone - so a vertical gradient with a
     repeated offset ("hard stop") at each boundary produces crisp facet edges
     without needing a separate element per facet. The 0.43 and 0.57 offsets
     are where the cones meet the ridge in the bead path. */
  function facetGradient(c) {
    return '<linearGradient id="' + gradientId(c) + '" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="' + C.lighten(c, 0.20) + '"/>' +
        '<stop offset="0.17" stop-color="' + C.lighten(c, 0.34) + '"/>' +
        '<stop offset="0.43" stop-color="' + C.lighten(c, 0.02) + '"/>' +
        '<stop offset="0.43" stop-color="' + C.lighten(c, 0.44) + '"/>' +
        '<stop offset="0.50" stop-color="' + C.lighten(c, 0.16) + '"/>' +
        '<stop offset="0.57" stop-color="' + C.darken(c, 0.02) + '"/>' +
        '<stop offset="0.57" stop-color="' + C.darken(c, 0.15) + '"/>' +
        '<stop offset="0.87" stop-color="' + C.darken(c, 0.33) + '"/>' +
        '<stop offset="1" stop-color="' + C.darken(c, 0.20) + '"/>' +
      '</linearGradient>';
  }

  /* One gradient per distinct bead colour, whether the theme colours by rod
     or by row. */
  function buildGradients() {
    var seen = {};
    var out = '';
    for (var r = 0; r < S.rods; r++) {
      for (var b = 0; b <= C.LOWER_BEADS; b++) {
        var deck = b === 0 ? 'upper' : 'lower';
        var idx = b === 0 ? 0 : b - 1;
        var c = C.beadColor(S.theme, r, S.rods, deck, idx);
        if (seen[c]) { continue; }
        seen[c] = true;
        out += facetGradient(c);
      }
    }
    $('themeGrads').innerHTML = out;
  }

  /* One bead: the faceted body, a cylindrical falloff so the ends turn away,
     a specular streak on the upper cone, a dark outline for definition and
     the two holes where the rod passes through. */
  function beadMarkup(rodIndex, deck, index) {
    var colour = C.beadColor(S.theme, rodIndex, S.rods, deck, index);
    return '<div class="bead" data-rod="' + rodIndex + '" data-deck="' + deck +
           '" data-index="' + index + '" style="--slot:0">' +
      '<svg class="bead__svg" viewBox="0 0 100 62" preserveAspectRatio="none" aria-hidden="true">' +
        '<use href="#beadBody" fill="url(#' + gradientId(colour) + ')"></use>' +
        '<use href="#beadBody" fill="url(#beadCyl)"></use>' +
        '<use href="#beadSpec" fill="url(#specGrad)"></use>' +
        '<use href="#beadBody" fill="none" stroke="rgba(0,0,0,0.42)" stroke-width="1.1"></use>' +
        '<path d="M31 3.2H69" stroke="rgba(255,255,255,0.22)" stroke-width="1" fill="none"></path>' +
        '<ellipse cx="50" cy="3.4" rx="7.4" ry="2" fill="rgba(0,0,0,0.42)"></ellipse>' +
        '<ellipse cx="50" cy="58.6" rx="7.4" ry="2" fill="rgba(0,0,0,0.30)"></ellipse>' +
      '</svg>' +
    '</div>';
  }

  function buildBoard() {
    buildGradients();
    var html = '';
    for (var r = 0; r < S.rods; r++) {
      html += '<div class="rod" data-rod="' + r + '">' +
                '<div class="wire"></div>' +
                '<div class="deck deck--upper">' + beadMarkup(r, 'upper', 0) + '</div>' +
                '<div class="deck deck--lower">';
      for (var b = 0; b < C.LOWER_BEADS; b++) { html += beadMarkup(r, 'lower', b); }
      html += '</div></div>';
    }
    rodsEl.innerHTML = html;

    /* Place labels only exist for the unit rod and those to its left; the
       spare rods on the right keep an empty cell so the strip stays aligned. */
    var lab = "";
    for (var i = 0; i < S.rods; i++) {
      var place = C.placeOf(i, S.rods);
      var isSpare = place < 0;
      lab += '<div class="rodlabel' + (isSpare ? ' is-spare' : '') + '">' +
               '<span class="rodlabel__digit" data-digit="' + i + '"></span>' +
               '<span class="rodlabel__place' + (isSpare ? ' is-blank' : '') + '">' +
                 (isSpare ? '' : C.placeLabel(place)) +
               '</span>' +
             '</div>';
    }
    labelsEl.innerHTML = lab;

    /* White unit marks on the beam: the units rod and both ends. */
    var dots = C.unitDotRods(S.rods);
    var dotHtml = "";
    for (var d = 0; d < dots.length; d++) {
      dotHtml += '<i class="beam-dot" style="--i:' + dots[d] + '"></i>';
    }
    $("beam").innerHTML = dotHtml;

    boardEl.style.setProperty('--cols', String(S.rods));
    syncBeads(false);
  }

  /* ------------------------------------------------------------ rendering -- */

  function syncBeads(animate) {
    if (!animate) { app.classList.add('is-static'); }
    var beads = rodsEl.querySelectorAll('.bead');
    for (var i = 0; i < beads.length; i++) {
      var el = beads[i];
      var r = +el.getAttribute('data-rod');
      var deck = el.getAttribute('data-deck');
      var idx = +el.getAttribute('data-index');
      var rod = rods[r];
      if (!rod) { continue; }
      var slot = deck === 'upper' ? C.upperSlot(rod) : C.lowerSlot(rod, idx);
      var active = deck === 'upper' ? rod.u === 1 : idx < rod.l;
      el.style.setProperty('--slot', String(slot));
      if (active) { el.classList.add('is-active'); } else { el.classList.remove('is-active'); }
    }
    if (!animate) {
      /* Force a reflow so the new positions are committed without animating. */
      void rodsEl.offsetHeight;
      app.classList.remove('is-static');
    }
  }

  function syncReadout() {
    var value = C.rodsValue(rods);
    var counting = C.valueRods(S.rods);
    $('readoutValue').textContent =
      C.formatNumber(value, S.group, S.leadingZeros ? counting : 0);

    /* Digits come straight off the rods, so the strip can never disagree with
       the beads. Rods right of the unit rod show nothing: they hold no place. */
    var unit = C.unitRodIndex(S.rods);
    var firstSignificant = 0;
    while (firstSignificant < unit && C.rodDigit(rods[firstSignificant]) === 0) {
      firstSignificant++;
    }
    var cells = labelsEl.querySelectorAll('.rodlabel__digit');
    for (var i = 0; i < cells.length; i++) {
      if (i > unit) {
        cells[i].textContent = '';
        cells[i].classList.remove('is-zero');
        continue;
      }
      var digit = C.rodDigit(rods[i]);
      var show = S.leadingZeros || i >= firstSignificant;
      cells[i].textContent = show ? String(digit) : '';
      if (digit === 0) { cells[i].classList.add('is-zero'); }
      else { cells[i].classList.remove('is-zero'); }
    }
    checkPractice();
  }

  function render(animate) {
    syncBeads(animate !== false);
    syncReadout();
    updateButtons();
  }

  /* --------------------------------------------------------------- layout --
     Two passes: the first sizes the board assuming no label strip, the second
     subtracts the strip height that bead size implies. One iteration is enough
     for the result to be stable. */

  function applyLayout() {
    /* Never trust a stale stage width: the viewport is the hard ceiling. */
    var viewW = Math.max(80, document.documentElement.clientWidth);
    var availW = Math.max(80, Math.min(stageEl.clientWidth, viewW) - 10);
    var availH = Math.max(80, stageEl.clientHeight - 8);
    var showStrip = S.labels || S.digits;

    var first = C.computeLayout(availW, availH, S.rods, S.beadScale);
    var labelH = showStrip
      ? Math.min(58, Math.max(24, Math.round(first.beadH * 1.05 + 9)))
      : 0;
    var L = C.computeLayout(availW, Math.max(80, availH - labelH), S.rods, S.beadScale);
    layout = L;

    var px = function (n) { return n.toFixed(2) + 'px'; };
    boardEl.style.setProperty('--bead-h', px(L.beadH));
    boardEl.style.setProperty('--bead-w', px(L.beadW));
    boardEl.style.setProperty('--col-w', px(L.colW));
    boardEl.style.setProperty('--beam-h', px(L.beamH));
    boardEl.style.setProperty('--inset', px(L.inset));
    boardEl.style.setProperty('--board-w', px(L.boardW));
    boardEl.style.setProperty('--board-h', px(L.boardH));
    boardEl.style.setProperty('--cols', String(S.rods));
    boardEl.style.setProperty('--label-h', px(labelH));
    labelsEl.hidden = !showStrip;
    labelsEl.style.display = showStrip ? '' : 'none';

    var places = labelsEl.querySelectorAll('.rodlabel__place');
    for (var i = 0; i < places.length; i++) {
      places[i].style.display = S.labels ? '' : 'none';
    }
    var cells = labelsEl.querySelectorAll('.rodlabel__digit');
    for (var j = 0; j < cells.length; j++) {
      cells[j].style.display = S.digits ? '' : 'none';
    }
  }

  function applyAnimationSpeed() {
    document.documentElement.style.setProperty('--anim', S.animMs + 'ms');
  }

  /* ---------------------------------------------------------- interaction --
     Pointer Events cover mouse, pen and touch with one code path. The board
     sets touch-action:none so Android never steals the gesture for scrolling. */

  var drag = null;

  function beadFrom(target) {
    var node = target;
    while (node && node !== rodsEl) {
      if (node.classList && node.classList.contains('bead')) { return node; }
      node = node.parentNode;
    }
    return null;
  }

  function onPointerDown(e) {
    if (drag) { return; }                       /* ignore extra fingers */
    var el = beadFrom(e.target);
    if (!el) { return; }
    e.preventDefault();
    Sound.unlock();

    var r = +el.getAttribute('data-rod');
    drag = {
      id: e.pointerId,
      el: el,
      rod: r,
      deck: el.getAttribute('data-deck'),
      index: +el.getAttribute('data-index'),
      startY: e.clientY,
      startRod: { u: rods[r].u, l: rods[r].l },
      before: snapshot()
    };
    el.classList.add('is-dragging');
    try { rodsEl.setPointerCapture(e.pointerId); } catch (err) { /* older engines */ }
  }

  function onPointerMove(e) {
    if (!drag || e.pointerId !== drag.id) { return; }
    e.preventDefault();
    var dy = (e.clientY - drag.startY) / Math.max(1, layout.beadH);
    var next = C.resolveDrag(drag.startRod, drag.deck, drag.index, dy);
    var cur = rods[drag.rod];
    if (next.u !== cur.u || next.l !== cur.l) {
      rods[drag.rod] = next;
      syncBeads(true);
      syncReadout();
      Sound.click();
    }
  }

  function onPointerUp(e) {
    if (!drag || e.pointerId !== drag.id) { return; }
    var d = drag;
    drag = null;
    d.el.classList.remove('is-dragging');
    try { rodsEl.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }

    /* A short movement counts as a tap, which is far more forgiving on a
       phone than demanding a perfectly still finger. */
    var travelled = Math.abs(e.clientY - d.startY);
    if (travelled < Math.max(9, layout.beadH * 0.3)) {
      rods[d.rod] = C.resolveTap(d.startRod, d.deck, d.index);
    }

    if (commit(d.before)) {
      syncBeads(true);
      syncReadout();
      Sound.click();
      flash(d.el);
    } else {
      syncBeads(true);
    }
    updateButtons();
  }

  function onPointerCancel(e) {
    if (!drag || e.pointerId !== drag.id) { return; }
    var d = drag;
    drag = null;
    d.el.classList.remove('is-dragging');
    restore(d.before, true);   /* an interrupted gesture changes nothing */
  }

  function flash(el) {
    if (!S.animMs) { return; }
    el.classList.add('is-landing');
    window.setTimeout(function () { el.classList.remove('is-landing'); }, 280);
  }

  rodsEl.addEventListener('pointerdown', onPointerDown);
  rodsEl.addEventListener('pointermove', onPointerMove);
  rodsEl.addEventListener('pointerup', onPointerUp);
  rodsEl.addEventListener('pointercancel', onPointerCancel);
  /* Safety net in case pointer capture was refused and the finger left the board. */
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerCancel);
  rodsEl.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  rodsEl.addEventListener('dragstart', function (e) { e.preventDefault(); });

  /* ------------------------------------------------------------- actions -- */

  function setValue(value, options) {
    options = options || {};
    var before = snapshot();
    rods = C.rodsFromValue(value, S.rods);
    commit(before);
    render(true);
    if (options.hideAnswer === true) { setAnswerVisible(false); }
    else if (options.hideAnswer === false) { setAnswerVisible(true); }
    if (!options.silent) { Sound.click(); }
  }

  function clearAll() {
    if (C.rodsValue(rods) === 0) {
      toast('The abacus is already at zero');
      return;
    }
    var before = snapshot();
    rods = C.createRods(S.rods);
    commit(before);
    render(true);
    Sound.click();
    toast('Cleared to zero');
  }

  function setAnswerVisible(visible) {
    S.answer = !!visible;
    saveSettings();
    app.setAttribute('data-answer', S.answer ? 'on' : 'off');
    updateButtons();
  }

  function toggleAnswer() { setAnswerVisible(!S.answer); }

  function setRodCount(count) {
    count = C.clampRodCount(count);
    if (count === S.rods) { return; }
    var before = snapshot();
    S.rods = count;
    rods = C.resizeRods(rods, count);
    saveSettings();
    buildBoard();
    applyLayout();
    commit(before);
    render(false);
  }

  function updateButtons() {
    $('btnUndo').disabled = past.length === 0;
    $('btnRedo').disabled = future.length === 0;
    $('pUndo').disabled = past.length === 0;
    $('pRedo').disabled = future.length === 0;

    var hidden = !S.answer;
    $('answerLabel').textContent = hidden ? 'Show Answer' : 'Hide Answer';
    $('answerIcon').setAttribute('href', hidden ? '#i-eyeoff' : '#i-eye');
    $('pAnswerLabel').textContent = hidden ? 'Show' : 'Hide';
    $('pAnswerIcon').setAttribute('href', hidden ? '#i-eyeoff' : '#i-eye');
    $('btnAnswer').setAttribute('aria-pressed', hidden ? 'true' : 'false');

    $('soundLabel').textContent = S.sound ? 'Sound' : 'Muted';
    $('soundIcon').setAttribute('href', S.sound ? '#i-sound' : '#i-mute');

    $('btnPractice').setAttribute('aria-pressed', practice.on ? 'true' : 'false');
  }

  var toastTimer = 0;
  function toast(message, good) {
    var el = $('toast');
    el.textContent = message;
    el.classList.add('is-on');
    if (good) { el.classList.add('is-good'); } else { el.classList.remove('is-good'); }
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { el.classList.remove('is-on'); }, 2200);
  }

  /* ------------------------------------------------------------ practice -- */

  function startPractice(min, max, auto) {
    practice.on = true;
    practice.min = min;
    practice.max = max;
    practice.auto = auto;
    practice.solved = false;
    newTarget();
    app.setAttribute('data-practice', 'on');
    $('practiceStrip').hidden = false;
    updateButtons();
  }

  function newTarget() {
    var before = snapshot();
    practice.target = C.randomValue(practice.min, practice.max);
    practice.solved = false;
    rods = C.createRods(S.rods);
    commit(before);
    $('practiceTarget').textContent = C.formatNumber(practice.target, S.group);
    render(true);
  }

  function stopPractice() {
    practice.on = false;
    practice.solved = false;
    app.setAttribute('data-practice', 'off');
    $('practiceStrip').hidden = true;
    app.classList.remove('is-correct');
    updateButtons();
  }

  function checkPractice() {
    if (!practice.on) { return; }
    var matched = C.rodsValue(rods) === practice.target;
    var stateEl = $('practiceState');
    stateEl.textContent = matched ? 'Correct' : 'Keep going';
    if (matched) { stateEl.classList.add('is-ok'); } else { stateEl.classList.remove('is-ok'); }

    if (matched && !practice.solved && practice.auto) {
      practice.solved = true;
      celebrate();
    }
    if (!matched) { practice.solved = false; }
  }

  function celebrate() {
    app.classList.add('is-correct');
    Sound.chime();
    toast('Correct - that is ' + C.formatNumber(practice.target, S.group), true);
    window.setTimeout(function () { app.classList.remove('is-correct'); }, 1400);
  }

  /* -------------------------------------------------------------- sheets -- */

  var overlay = $('overlay');
  var sheetBody = $('sheetBody');
  var activeSheet = null;
  var keyHandler = null;

  function openSheet(name, title, setup) {
    closeSheet();
    var tpl = $('tpl-' + name);
    sheetBody.innerHTML = '';
    sheetBody.appendChild(tpl.content.cloneNode(true));
    $('sheetTitle').textContent = title;
    overlay.hidden = false;
    activeSheet = name;
    if (setup) { setup(); }
  }

  function closeSheet() {
    if (!activeSheet) { return; }
    overlay.hidden = true;
    sheetBody.innerHTML = '';
    activeSheet = null;
    keyHandler = null;
  }

  overlay.addEventListener('pointerdown', function (e) {
    if (e.target === overlay) { closeSheet(); }
  });
  $('sheetClose').addEventListener('click', closeSheet);

  /* ---------------------------------------------------------- set number -- */

  function openSetNumber() {
    var entry = '';
    openSheet('setnumber', 'Set Number', function () {
      var digitsEl = $('snDigits');
      var errEl = $('snError');
      $('snHint').textContent =
        'Up to ' + C.formatNumber(C.maxValueFor(S.rods), true) + ' on ' +
        C.valueRods(S.rods) + ' counting rods';
      $('snHideAfter').checked = !S.answer;

      function paint() {
        digitsEl.textContent = entry.length
          ? C.formatNumber(Number(entry), S.group)
          : '0';
        errEl.hidden = true;
      }

      function push(ch) {
        if (entry.length >= 16) { return; }
        if (entry === '0') { entry = ''; }
        entry += ch;
        paint();
      }

      function apply() {
        var parsed = C.parseNumberInput(entry.length ? entry : '0', S.rods);
        if (!parsed.ok) {
          errEl.textContent = parsed.error;
          errEl.hidden = false;
          return;
        }
        var hide = $('snHideAfter').checked;
        if (practice.on) { stopPractice(); }
        setValue(parsed.value, { hideAnswer: hide });
        closeSheet();
        toast(hide
          ? 'Set - answer hidden'
          : 'Showing ' + C.formatNumber(parsed.value, S.group));
      }

      $('keypad').addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('.key') : null;
        if (!btn) { return; }
        var k = btn.getAttribute('data-key');
        Sound.unlock();
        if (k === 'clear') { entry = ''; paint(); }
        else if (k === 'back') { entry = entry.slice(0, -1); paint(); }
        else { push(k); }
      });

      $('snApply').addEventListener('click', apply);
      $('snCancel').addEventListener('click', closeSheet);

      keyHandler = function (e) {
        if (e.key >= '0' && e.key <= '9') { push(e.key); e.preventDefault(); }
        else if (e.key === 'Backspace') { entry = entry.slice(0, -1); paint(); e.preventDefault(); }
        else if (e.key === 'Enter') { apply(); e.preventDefault(); }
      };
      paint();
    });
  }

  /* -------------------------------------------------------------- random -- */

  function openRandom() {
    openSheet('random', 'Random Number', function () {
      var minEl = $('rndMin');
      var maxEl = $('rndMax');
      var errEl = $('rndError');
      var cap = C.maxValueFor(S.rods);

      var presets = [[0, 9, '1 digit'], [10, 99, '2 digits'], [100, 999, '3 digits'],
                     [1000, 9999, '4 digits'], [0, cap, 'Full board']];
      var html = '';
      for (var i = 0; i < presets.length; i++) {
        if (presets[i][1] > cap) { continue; }
        html += '<button class="chip" type="button" data-min="' + presets[i][0] +
                '" data-max="' + presets[i][1] + '">' + presets[i][2] + '</button>';
      }
      $('rndPresets').innerHTML = html;
      $('rndPresets').addEventListener('click', function (e) {
        var chip = e.target.closest ? e.target.closest('.chip') : null;
        if (!chip) { return; }
        minEl.value = chip.getAttribute('data-min');
        maxEl.value = chip.getAttribute('data-max');
        errEl.hidden = true;
      });

      $('rndHide').checked = !S.answer;

      $('rndGo').addEventListener('click', function () {
        var lo = C.parseNumberInput(minEl.value, S.rods);
        var hi = C.parseNumberInput(maxEl.value, S.rods);
        if (!lo.ok || !hi.ok) {
          errEl.textContent = (lo.ok ? hi.error : lo.error);
          errEl.hidden = false;
          return;
        }
        if (lo.value > hi.value) {
          errEl.textContent = 'The smallest value must not be larger than the largest.';
          errEl.hidden = false;
          return;
        }
        if (practice.on) { stopPractice(); }
        var hide = $('rndHide').checked;
        setValue(C.randomValue(lo.value, hi.value), { hideAnswer: hide });
        closeSheet();
        toast(hide ? 'Random number set - answer hidden' : 'Random number set');
      });
      $('rndCancel').addEventListener('click', closeSheet);
    });
  }

  /* ------------------------------------------------------------ practice -- */

  function openPractice() {
    openSheet('practice', 'Practice Mode', function () {
      var minEl = $('prMin');
      var maxEl = $('prMax');
      var errEl = $('prError');
      var cap = C.maxValueFor(S.rods);
      minEl.value = practice.min;
      maxEl.value = practice.max;
      $('prAuto').checked = practice.auto;

      var presets = [[0, 9, '0-9'], [10, 99, '10-99'], [100, 999, '100-999'],
                     [1000, 9999, '1000-9999']];
      var html = '';
      for (var i = 0; i < presets.length; i++) {
        if (presets[i][1] > cap) { continue; }
        html += '<button class="chip" type="button" data-min="' + presets[i][0] +
                '" data-max="' + presets[i][1] + '">' + presets[i][2] + '</button>';
      }
      $('prPresets').innerHTML = html;
      $('prPresets').addEventListener('click', function (e) {
        var chip = e.target.closest ? e.target.closest('.chip') : null;
        if (!chip) { return; }
        minEl.value = chip.getAttribute('data-min');
        maxEl.value = chip.getAttribute('data-max');
        errEl.hidden = true;
      });

      $('prStart').addEventListener('click', function () {
        var lo = C.parseNumberInput(minEl.value, S.rods);
        var hi = C.parseNumberInput(maxEl.value, S.rods);
        if (!lo.ok || !hi.ok) {
          errEl.textContent = lo.ok ? hi.error : lo.error;
          errEl.hidden = false;
          return;
        }
        if (lo.value > hi.value) {
          errEl.textContent = 'The smallest value must not be larger than the largest.';
          errEl.hidden = false;
          return;
        }
        startPractice(lo.value, hi.value, $('prAuto').checked);
        closeSheet();
        toast('Target set - move the beads to match');
      });

      $('prStop').addEventListener('click', function () {
        stopPractice();
        closeSheet();
        toast('Practice stopped');
      });
    });
  }

  /* ----------------------------------------------------- increment sheet -- */

  function openStep() {
    openSheet('step', 'Increase or Decrease', function () {
      var placesEl = $('stepPlaces');
      var amountEl = $('stepAmount');
      var valueEl = $('stepValue');

      function paintPlaces() {
        var html = '';
        for (var p = 0; p < C.valueRods(S.rods); p++) {
          html += '<button class="chip" type="button" data-place="' + p +
                  '" aria-pressed="' + (p === stepPlace ? 'true' : 'false') + '">' +
                  C.placeLabel(p) + '</button>';
        }
        placesEl.innerHTML = html;
        amountEl.textContent = C.formatNumber(Math.pow(10, stepPlace), S.group);
        valueEl.textContent = C.formatNumber(C.rodsValue(rods), S.group);
      }

      if (stepPlace >= C.valueRods(S.rods)) { stepPlace = 0; }

      placesEl.addEventListener('click', function (e) {
        var chip = e.target.closest ? e.target.closest('.chip') : null;
        if (!chip) { return; }
        stepPlace = +chip.getAttribute('data-place');
        paintPlaces();
      });

      function bump(delta) {
        var before = snapshot();
        var result = C.addAtPlace(rods, stepPlace, delta);
        if (!result.applied) {
          toast(delta > 0 ? 'Already at the highest number these rods can show'
                          : 'Already at zero');
          return;
        }
        rods = result.rods;
        commit(before);
        render(true);
        Sound.click();
        paintPlaces();
      }

      $('stepPlus').addEventListener('click', function () { bump(1); });
      $('stepMinus').addEventListener('click', function () { bump(-1); });
      paintPlaces();
    });
  }

  /* ------------------------------------------------------------ settings -- */

  var SPEEDS = [[0, 'Off'], [110, 'Fast'], [180, 'Normal'], [320, 'Slow']];

  function openSettings() {
    openSheet('settings', 'Settings', function () {
      var rodsRange = $('setRods');
      var sizeRange = $('setSize');

      function paintRods() {
        $('setRodsVal').textContent = S.rods;
        $('setRodsNote').textContent =
          'Counts on ' + C.valueRods(S.rods) + ' rods, up to ' +
          C.formatNumber(C.maxValueFor(S.rods), true);
      }

      rodsRange.value = S.rods;
      paintRods();
      rodsRange.addEventListener('input', function () {
        setRodCount(+rodsRange.value);
        paintRods();
      });

      sizeRange.value = Math.round(S.beadScale * 100);
      $('setSizeVal').textContent = Math.round(S.beadScale * 100) + '%';
      sizeRange.addEventListener('input', function () {
        S.beadScale = (+sizeRange.value) / 100;
        $('setSizeVal').textContent = sizeRange.value + '%';
        saveSettings();
        applyLayout();
      });

      var themeHtml = '';
      var ids = C.themeIds();
      for (var i = 0; i < ids.length; i++) {
        var th = C.THEMES[ids[i]];
        var swatch = C.themeSwatch(ids[i]);
        var sw = "";
        for (var k = 0; k < swatch.length; k += 1) {
          sw += '<i style="background:' + swatch[k] + '"></i>';
        }
        themeHtml += '<button class="chip" type="button" data-theme="' + ids[i] +
                     '" aria-pressed="' + (ids[i] === S.theme ? 'true' : 'false') + '">' +
                     '<span class="chip__swatch">' + sw + '</span>' + th.name + '</button>';
      }
      $('setThemes').innerHTML = themeHtml;
      $('setThemes').addEventListener('click', function (e) {
        var chip = e.target.closest ? e.target.closest('.chip') : null;
        if (!chip) { return; }
        S.theme = chip.getAttribute('data-theme');
        saveSettings();
        /* Bead markup carries its colour in the gradient id, so a theme
           change needs the beads rebuilt, not just new gradients. */
        buildBoard();
        syncReadout();
        var all = $('setThemes').querySelectorAll('.chip');
        for (var n = 0; n < all.length; n++) {
          all[n].setAttribute('aria-pressed',
            all[n].getAttribute('data-theme') === S.theme ? 'true' : 'false');
        }
      });

      var speedHtml = '';
      for (var s = 0; s < SPEEDS.length; s++) {
        speedHtml += '<button class="chip" type="button" data-speed="' + SPEEDS[s][0] +
                     '" aria-pressed="' + (SPEEDS[s][0] === S.animMs ? 'true' : 'false') +
                     '">' + SPEEDS[s][1] + '</button>';
      }
      $('setSpeeds').innerHTML = speedHtml;
      $('setSpeeds').addEventListener('click', function (e) {
        var chip = e.target.closest ? e.target.closest('.chip') : null;
        if (!chip) { return; }
        S.animMs = +chip.getAttribute('data-speed');
        saveSettings();
        applyAnimationSpeed();
        var all = $('setSpeeds').querySelectorAll('.chip');
        for (var n = 0; n < all.length; n++) {
          all[n].setAttribute('aria-pressed',
            +all[n].getAttribute('data-speed') === S.animMs ? 'true' : 'false');
        }
      });

      bindSwitch('setLabels', 'labels', function () { applyLayout(); });
      bindSwitch('setDigits', 'digits', function () { applyLayout(); syncReadout(); });
      bindSwitch('setLeading', 'leadingZeros', syncReadout);
      bindSwitch('setGroup', 'group', function () { syncReadout(); });
      bindSwitch('setSoundS', 'sound', function () { updateButtons(); if (S.sound) { Sound.unlock(); } });
      bindSwitch('setAwake', 'awake', applyWakeLock);
      bindSwitch('setLandscape', 'lockLandscape', null);

      if (!storageWorks) {
        var note = $('storageNote');
        note.hidden = false;
        note.textContent = 'This browser will not let the page save settings locally, ' +
          'so they are kept in the address bar instead. Add the page to your home ' +
          'screen to keep them.';
      }

      $('setDone').addEventListener('click', closeSheet);
      $('setReset').addEventListener('click', function () {
        S = sanitise(null);
        saveSettings();
        applyAll();
        closeSheet();
        toast('Settings reset');
      });
    });
  }

  function bindSwitch(id, key, after) {
    var el = $(id);
    if (!el) { return; }
    el.checked = !!S[key];
    el.addEventListener('change', function () {
      S[key] = el.checked;
      saveSettings();
      if (key === 'answer') { app.setAttribute('data-answer', S.answer ? 'on' : 'off'); }
      if (after) { after(); }
      updateButtons();
    });
  }

  function applyAll() {
    app.setAttribute('data-answer', S.answer ? 'on' : 'off');
    applyAnimationSpeed();
    rods = C.resizeRods(rods, S.rods);
    buildBoard();
    applyLayout();
    render(false);
    applyWakeLock();
  }

  /* ----------------------------------------------- modes, screen, wiring -- */

  function setMode(mode) {
    app.setAttribute('data-mode', mode);
    $('presentTray').hidden = true;
    $('btnPresentMenu').classList.remove('is-open');
    if (mode === 'present') {
      requestFullscreen();
      lockLandscape();
    } else {
      releaseFullscreen();
      unlockOrientation();
    }
    window.setTimeout(applyLayout, 60);
    window.setTimeout(applyLayout, 320);
  }

  function requestFullscreen() {
    var el = document.documentElement;
    var fn = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!fn) { return; }
    try {
      var p = fn.call(el);
      if (p && p.catch) { p.catch(function () { /* refused, mode still works */ }); }
    } catch (e) { /* ignore */ }
  }

  function releaseFullscreen() {
    if (!document.fullscreenElement && !document.webkitFullscreenElement) { return; }
    var fn = document.exitFullscreen || document.webkitExitFullscreen;
    if (!fn) { return; }
    try {
      var p = fn.call(document);
      if (p && p.catch) { p.catch(function () { /* ignore */ }); }
    } catch (e) { /* ignore */ }
  }

  /* Orientation locking only works inside fullscreen and only on some phones.
     It is attempted, never depended on, and portrait stays fully usable. */
  function lockLandscape() {
    if (!S.lockLandscape) { return; }
    if (!window.screen || !screen.orientation || !screen.orientation.lock) { return; }
    window.setTimeout(function () {
      try {
        var p = screen.orientation.lock('landscape');
        if (p && p.catch) { p.catch(function () { /* phone said no */ }); }
      } catch (e) { /* ignore */ }
    }, 120);
  }

  function unlockOrientation() {
    if (window.screen && screen.orientation && screen.orientation.unlock) {
      try { screen.orientation.unlock(); } catch (e) { /* ignore */ }
    }
  }

  var wakeLock = null;
  function applyWakeLock() {
    if (!navigator.wakeLock) { return; }
    if (S.awake) {
      if (wakeLock) { return; }
      try {
        navigator.wakeLock.request('screen').then(function (lock) {
          wakeLock = lock;
          lock.addEventListener('release', function () { wakeLock = null; });
        }, function () { /* denied, not important */ });
      } catch (e) { /* ignore */ }
    } else if (wakeLock) {
      try { wakeLock.release(); } catch (e2) { /* ignore */ }
      wakeLock = null;
    }
  }

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') { applyWakeLock(); }
  });

  /* --------------------------------------------------------------- wiring -- */

  function on(id, handler) {
    var el = $(id);
    if (el) { el.addEventListener('click', handler); }
  }

  on('btnSetNumber', openSetNumber);
  on('btnAnswer', toggleAnswer);
  on('btnClear', clearAll);
  on('btnUndo', undo);
  on('btnRedo', redo);
  on('btnStep', openStep);
  on('btnRandom', openRandom);
  on('btnPractice', function () {
    if (practice.on) { stopPractice(); toast('Practice stopped'); }
    else { openPractice(); }
  });
  on('btnSound', function () {
    S.sound = !S.sound;
    saveSettings();
    updateButtons();
    if (S.sound) { Sound.unlock(); Sound.click(); }
    toast(S.sound ? 'Sound on' : 'Sound off');
  });
  on('btnSettings', openSettings);
  on('btnSettingsTop', openSettings);
  on('btnHelp', function () { openSheet('help', 'How to use', null); });
  on('btnPresent', function () { setMode('present'); });

  on('btnPresentMenu', function () {
    var tray = $('presentTray');
    tray.hidden = !tray.hidden;
    $('btnPresentMenu').classList.toggle('is-open', !tray.hidden);
  });
  on('pSet', function () { $('presentTray').hidden = true; openSetNumber(); });
  on('pAnswer', toggleAnswer);
  on('pUndo', undo);
  on('pRedo', redo);
  on('pClear', clearAll);
  on('pRandom', function () { $('presentTray').hidden = true; openRandom(); });
  on('pExit', function () { setMode('teach'); });

  /* Tapping the board in presentation mode dismisses the control tray. */
  stageEl.addEventListener('pointerdown', function () {
    var tray = $('presentTray');
    if (!tray.hidden) {
      tray.hidden = true;
      $('btnPresentMenu').classList.remove('is-open');
    }
  });

  document.addEventListener('keydown', function (e) {
    if (keyHandler) {
      if (e.key === 'Escape') { closeSheet(); return; }
      keyHandler(e);
      return;
    }
    if (e.key === 'Escape') {
      if (activeSheet) { closeSheet(); }
      else if (app.getAttribute('data-mode') === 'present') { setMode('teach'); }
      return;
    }
    if (activeSheet) { return; }
    var tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') { return; }
    var k = e.key.toLowerCase();
    if (k === 'h') { toggleAnswer(); }
    else if (k === 'c') { clearAll(); }
    else if (k === 'z' || k === 'u') { undo(); }
    else if (k === 'y' || k === 'r') { redo(); }
    else if (k === 's') { openSetNumber(); }
    else if (k === 'p') { setMode(app.getAttribute('data-mode') === 'present' ? 'teach' : 'present'); }
  });

  /* ------------------------------------------------------------ resizing -- */

  var resizeTimer = 0;
  function scheduleLayout() {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(applyLayout, 60);
  }

  window.addEventListener('resize', scheduleLayout);
  window.addEventListener('orientationchange', function () {
    window.setTimeout(applyLayout, 120);
    window.setTimeout(applyLayout, 420);
  });
  if (window.ResizeObserver) {
    try { new ResizeObserver(scheduleLayout).observe(stageEl); } catch (e) { /* ignore */ }
  }

  /* Belt and braces against pull-to-refresh and rubber-banding on Android. */
  document.addEventListener('touchmove', function (e) {
    if (e.target && e.target.closest &&
        e.target.closest('.sheet__body, .toolbar, .present-tray')) { return; }
    if (e.cancelable) { e.preventDefault(); }
  }, { passive: false });

  document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
  document.addEventListener('dblclick', function (e) { e.preventDefault(); });

  /* ---------------------------------------------------------------- boot -- */

  applyAll();
  applyLayout();
  render(false);
  updateButtons();

  /* Phones change the viewport after first paint (the URL bar collapses, the
     keyboard closes, fullscreen engages), so re-measure a few times early. */
  window.setTimeout(applyLayout, 120);
  window.setTimeout(applyLayout, 500);
  window.addEventListener('load', scheduleLayout);

  /* A tiny handle for the automated browser tests. Not used by the UI. */
  window.__abacus = {
    core: C,
    getValue: function () { return C.rodsValue(rods); },
    getSerialized: function () { return C.serialize(rods); },
    getSettings: function () { return S; },
    getLayout: function () { return layout; },
    setValue: setValue,
    setRodCount: setRodCount,
    setAnswerVisible: setAnswerVisible,
    clearAll: clearAll,
    undo: undo,
    redo: redo,
    setMode: setMode,
    openSetNumber: openSetNumber,
    openSettings: openSettings,
    closeSheet: closeSheet,
    historyDepth: function () { return { past: past.length, future: future.length }; },
    storageWorks: function () { return storageWorks; },
    practice: practice,
    startPractice: startPractice,
    stopPractice: stopPractice
  };

  /*PWA-ONLY-START*/
  if ('serviceWorker' in navigator &&
      (location.protocol === 'https:' || location.protocol === 'http:')) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () { /* offline anyway */ });
    });
  }
  /*PWA-ONLY-END*/

})();
