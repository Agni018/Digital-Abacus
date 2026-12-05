/* =============================================================================
   Rainbow Abacus - core logic
   -----------------------------------------------------------------------------
   Pure functions only. No DOM, no browser APIs, no I/O.
   Everything here is unit-testable and is the single source of truth for
   counting, bead placement, interaction resolution and layout geometry.

   Model
   -----
   A rod is { u, l }:
       u = upper ("heaven") bead, 0 or 1, worth 5 when active
       l = number of active lower ("earth") beads, 0..4, each worth 1
   digit(rod) = u * 5 + l, always 0..9.

   rods[0] is the LEFTMOST rod (highest place value);
   rods[rods.length - 1] is the units rod.

   Because l is capped at 4 and u at 1, the mapping digit <-> {u,l} is a
   bijection over 0..9. That is what makes a plain digit string a lossless
   serialisation of the whole board.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; }
  if (root) { root.AbacusCore = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MIN_RODS = 3;
  var MAX_RODS = 13;
  var LOWER_BEADS = 4;   /* lower beads per rod */
  var UPPER_VALUE = 5;   /* value of the upper bead */
  var LOWER_SLOTS = 5;   /* lower deck is 4 beads tall + 1 bead of travel */

  /* ---------------------------------------------------------------- rods -- */

  function clampRodCount(n) {
    n = Math.round(Number(n));
    if (!isFinite(n)) { return 7; }
    return Math.min(MAX_RODS, Math.max(MIN_RODS, n));
  }

  function makeRod(u, l) {
    return {
      u: u ? 1 : 0,
      l: Math.min(LOWER_BEADS, Math.max(0, Math.round(Number(l) || 0)))
    };
  }

  function createRods(count) {
    count = clampRodCount(count);
    var rods = [];
    for (var i = 0; i < count; i++) { rods.push({ u: 0, l: 0 }); }
    return rods;
  }

  function cloneRods(rods) {
    var out = [];
    for (var i = 0; i < rods.length; i++) { out.push({ u: rods[i].u, l: rods[i].l }); }
    return out;
  }

  function rodDigit(rod) {
    return rod.u * UPPER_VALUE + rod.l;
  }

  function digitToRod(d) {
    d = Math.min(9, Math.max(0, Math.round(Number(d) || 0)));
    return { u: d >= UPPER_VALUE ? 1 : 0, l: d % UPPER_VALUE };
  }

  function isValidRod(rod) {
    return !!rod && (rod.u === 0 || rod.u === 1) &&
      rod.l >= 0 && rod.l <= LOWER_BEADS && rod.l === Math.round(rod.l);
  }

  /* ----------------------------------------------------------- unit rod --
     As on a physical abacus, one rod is marked as the units rod and the
     place values climb to its LEFT. It sits in the middle of the board, so
     the rods to its right are spare: they carry beads and can be pushed
     about, but they are not part of the number and carry no place label.

     On an even board the unit rod sits just right of centre, which leaves
     the extra rod on the counting side where it is useful. */

  function unitRodIndex(count) {
    return Math.floor(clampRodCount(count) / 2);
  }

  /* How many rods actually carry a digit: the unit rod and all those left. */
  function valueRods(count) {
    return unitRodIndex(count) + 1;
  }

  /* Place value of a rod: 0 = units, 1 = tens ... A negative result means the
     rod is to the right of the unit rod and carries no place at all. */
  function placeOf(rodIndex, count) {
    return unitRodIndex(count) - rodIndex;
  }

  /* The rods that get a white unit mark on the beam: the units rod itself
     and both ends of the board. */
  function unitDotRods(count) {
    count = clampRodCount(count);
    var wanted = [0, unitRodIndex(count), count - 1];
    var out = [];
    for (var i = 0; i < wanted.length; i++) {
      if (out.indexOf(wanted[i]) < 0) { out.push(wanted[i]); }
    }
    out.sort(function (a, b) { return a - b; });
    return out;
  }

  /* -------------------------------------------------------------- values --
     The largest number the counting rods can hold: 10^valueRods - 1. At 13
     rods that is seven digits, comfortably inside Number.MAX_SAFE_INTEGER,
     so plain numbers stay exact throughout and no BigInt is needed. */

  function maxValueFor(count) {
    return Math.pow(10, valueRods(count)) - 1;
  }

  function rodsValue(rods) {
    var last = unitRodIndex(rods.length);
    var v = 0;
    for (var i = 0; i <= last && i < rods.length; i++) { v = v * 10 + rodDigit(rods[i]); }
    return v;
  }

  /* Digits of `value` padded with leading zeros to `digitCount`, left to
     right. This counts DIGITS, not rods. */
  function digitsFor(value, digitCount) {
    var n = Math.min(MAX_RODS, Math.max(1, Math.round(Number(digitCount) || 1)));
    var cap = Math.pow(10, n) - 1;
    var v = Math.max(0, Math.min(cap, Math.round(Number(value) || 0)));
    var s = String(v);
    while (s.length < n) { s = '0' + s; }
    var out = [];
    for (var i = 0; i < n; i++) { out.push(s.charCodeAt(i) - 48); }
    return out;
  }

  /* Lays the number out on the counting rods and clears the spare ones, so
     setting a number always produces a clean board. */
  function rodsFromValue(value, count) {
    count = clampRodCount(count);
    var last = unitRodIndex(count);
    var digits = digitsFor(value, last + 1);
    var rods = createRods(count);
    for (var i = 0; i <= last; i++) { rods[i] = digitToRod(digits[i]); }
    return rods;
  }

  /* Board state <-> compact digit string, e.g. "0004702". Lossless. */
  function serialize(rods) {
    var s = '';
    for (var i = 0; i < rods.length; i++) { s += String(rodDigit(rods[i])); }
    return s;
  }

  function deserialize(str) {
    str = String(str == null ? '' : str);
    var rods = [];
    for (var i = 0; i < str.length; i++) {
      var d = str.charCodeAt(i) - 48;
      if (d < 0 || d > 9) { return null; }
      rods.push(digitToRod(d));
    }
    return rods.length ? rods : null;
  }

  /* The unit rod moves when the board is resized, so the number is carried
     across by value rather than by position. Anything that no longer fits is
     clamped to what the new board can hold. */
  function resizeRods(rods, newCount) {
    newCount = clampRodCount(newCount);
    var value = Math.min(rodsValue(rods), maxValueFor(newCount));
    return rodsFromValue(value, newCount);
  }

  /* ---------------------------------------------------- bead slot geometry --
     Slot = vertical position index of a bead inside its deck, measured in
     bead-heights from the top of that deck.

     Upper deck is 2 slots tall:  0 = parked at the top (inactive)
                                  1 = pushed down against the beam (active)
     Lower deck is 5 slots tall:  active beads stack upward against the beam,
                                  inactive beads rest on the frame floor, and
                                  the one-bead gap sits between the groups. */

  function upperSlot(rod) { return rod.u ? 1 : 0; }

  function lowerSlot(rod, index) { return index < rod.l ? index : index + 1; }

  /* ------------------------------------------------- interaction resolving --
     Both of these return a NEW rod; they never mutate the input. `index` is
     the bead's index within its deck, counting from the top (lower: 0..3). */

  function resolveTap(rod, deck, index) {
    if (deck === 'upper') { return { u: rod.u ? 0 : 1, l: rod.l }; }
    /* Tapping an active lower bead releases it and everything below it;
       tapping an inactive one pushes it and everything above it up. */
    return { u: rod.u, l: index < rod.l ? index : index + 1 };
  }

  /* dyBeads = drag distance in bead-heights, negative = upward.
     One formula covers all four cases:
       drag up   on inactive -> activates through this bead
       drag up   on active   -> no change (already against the beam)
       drag down on active   -> releases this bead and those below it
       drag down on inactive -> no change (already resting on the floor) */
  function resolveDrag(rod, deck, index, dyBeads, threshold) {
    var t = typeof threshold === 'number' ? threshold : 0.42;
    if (deck === 'upper') {
      if (dyBeads > t) { return { u: 1, l: rod.l }; }
      if (dyBeads < -t) { return { u: 0, l: rod.l }; }
      return { u: rod.u, l: rod.l };
    }
    var l = rod.l;
    if (dyBeads < -t) { l = Math.max(rod.l, index + 1); }
    else if (dyBeads > t) { l = Math.min(rod.l, index); }
    return { u: rod.u, l: l };
  }

  /* ---------------------------------------------------- arithmetic helpers --
     place 0 = units, 1 = tens, 2 = hundreds ... Adds with full carry by going
     through the numeric value, then clamps to what the board can hold. */
  function addAtPlace(rods, place, delta) {
    var count = rods.length;
    var step = Math.pow(10, Math.max(0, Math.round(place)));
    var current = rodsValue(rods);
    var max = maxValueFor(count);
    var next = current + step * delta;
    var clamped = Math.min(max, Math.max(0, next));
    return {
      rods: rodsFromValue(clamped, count),
      value: clamped,
      applied: clamped !== current,
      clipped: clamped !== next
    };
  }

  /* -------------------------------------------------------- input parsing -- */

  function parseNumberInput(text, rodCount) {
    var count = clampRodCount(rodCount);
    var raw = String(text == null ? '' : text).trim();
    var cleaned = raw.replace(/[\s,_]/g, '');
    if (!cleaned.length) { return { ok: false, error: 'Enter a number first.' }; }
    if (/^[+-]/.test(cleaned)) {
      return { ok: false, error: 'An abacus cannot show negative numbers.' };
    }
    if (!/^[0-9]+$/.test(cleaned)) { return { ok: false, error: 'Use digits 0-9 only.' }; }
    /* Compare as text before converting, so huge inputs never lose precision. */
    var trimmed = cleaned.replace(/^0+(?=[0-9])/, '');
    if (trimmed.length > valueRods(count)) {
      return {
        ok: false,
        error: valueRods(count) + ' counting rods hold up to ' + formatNumber(maxValueFor(count), true) +
               '. Add more rods in Settings.'
      };
    }
    return { ok: true, value: Number(trimmed) };
  }

  /* ---------------------------------------------------------- formatting -- */

  function formatNumber(value, group, padTo) {
    var s = String(Math.max(0, Math.round(Number(value) || 0)));
    if (padTo) { while (s.length < padTo) { s = '0' + s; } }
    if (!group) { return s; }
    var out = '';
    for (var i = 0; i < s.length; i++) {
      if (i > 0 && (s.length - i) % 3 === 0) { out += ','; }
      out += s.charAt(i);
    }
    return out;
  }

  var PLACE_SHORT = ['1', '10', '100', '1K', '10K', '100K',
                     '1M', '10M', '100M', '1B', '10B', '100B', '1T'];
  var PLACE_FULL = ['units', 'tens', 'hundreds', 'thousands', 'ten thousands',
                    'hundred thousands', 'millions', 'ten millions',
                    'hundred millions', 'billions', 'ten billions',
                    'hundred billions', 'trillions'];

  function placeLabel(place) { return PLACE_SHORT[place] || ('1e' + place); }
  function placeName(place) { return PLACE_FULL[place] || ('10^' + place); }

  /* -------------------------------------------------------------- random -- */

  function randomValue(min, max, rng) {
    rng = rng || Math.random;
    var lo = Math.max(0, Math.round(Number(min) || 0));
    var hi = Math.max(lo, Math.round(Number(max) || 0));
    return lo + Math.floor(rng() * (hi - lo + 1));
  }

  /* -------------------------------------------------------------- layout --
     Board proportions, all expressed as multiples of the bead height so the
     entire board scales from a single number.

       bead width        1.62 x bead height  (flattened, as on the reference)
       column pitch      1.96 x bead height
       beam thickness    0.44 x bead height
       frame + padding   0.62 x bead height on every side

     Inner height = upper deck (2) + lower deck (5) + beam = 7.44 bead heights.
     Total height = 7.44 + 2 x 0.62 = 8.68 bead heights. */

  var R = {
    beadAspect: 1.62,
    colPitch: 1.82,
    beam: 0.44,
    inset: 0.62,
    decks: 7
  };

  function computeLayout(availW, availH, rodCount, scale, maxStretch) {
    var cols = clampRodCount(rodCount);
    var s = Math.min(1, Math.max(0.45, Number(scale) || 1));
    var w = Math.max(80, Number(availW) || 0);
    var h = Math.max(80, Number(availH) || 0);

    /* On a tall narrow screen the width runs out long before the height, so
       the beads may grow taller than the reference proportions, bounded by
       maxStretch. Width always stays at the exact width fit, so the
       board can never overflow sideways and the beads stay wider than tall. */
    var stretch = maxStretch === undefined ? 1.3 : maxStretch;
    stretch = Math.min(1.45, Math.max(1, Number(stretch) || 1));

    var perHeight = R.decks + R.beam + 2 * R.inset;      /* 8.68 */
    var hFromWidth = w / (R.colPitch * cols + 2 * R.inset);
    var hFromHeight = h / perHeight;

    /* Natural size: the reference proportions, fitted to both axes. */
    var natural = Math.min(240, Math.max(11, Math.min(hFromWidth, hFromHeight) * s));

    /* Height may use the slack; it is still bounded by the height fit. */
    var beadH = Math.min(hFromHeight * s, natural * stretch);
    beadH = Math.min(240, Math.max(natural, beadH));

    var beamH = Math.max(5, beadH * R.beam);
    var inset = Math.max(4, natural * R.inset);
    var colW = natural * R.colPitch;

    return {
      cols: cols,
      beadH: beadH,
      beadW: natural * R.beadAspect,
      natural: natural,
      colW: colW,
      beamH: beamH,
      inset: inset,
      innerW: colW * cols,
      innerH: beadH * R.decks + beamH,
      boardW: colW * cols + inset * 2,
      boardH: beadH * R.decks + beamH + inset * 2
    };
  }

  /* --------------------------------------------------------------- colour --
     Small hex helpers so every bead gradient can be derived from one base
     colour per rod. Kept in JS rather than CSS because color-mix() is not
     available on every Android WebView this may end up running in. */

  function hexToRgb(hex) {
    var h = String(hex).replace('#', '');
    if (h.length === 3) { h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]; }
    var n = parseInt(h, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function clamp255(v) { return Math.min(255, Math.max(0, Math.round(v))); }

  function rgbToHex(r, g, b) {
    return '#' + ((1 << 24) + (clamp255(r) << 16) + (clamp255(g) << 8) + clamp255(b))
      .toString(16).slice(1);
  }

  function mix(a, b, t) {
    var x = hexToRgb(a), y = hexToRgb(b);
    return rgbToHex(x.r + (y.r - x.r) * t, x.g + (y.g - x.g) * t, x.b + (y.b - x.b) * t);
  }

  function lighten(hex, t) { return mix(hex, '#ffffff', t); }
  function darken(hex, t) { return mix(hex, '#000000', t); }

  /* Relative luminance, used to pick readable text on a coloured chip. */
  function luminance(hex) {
    var c = hexToRgb(hex);
    var f = function (v) {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  }

  /* --------------------------------------------------------------- themes --
     Colour runs cycle when there are more rods than colours, exactly as the
     physical rainbow abacus repeats its sequence. The run is anchored to the
     units rod so the units colour never shifts when rods are added. */

  /* Two ways of colouring a board, both drawn from real abacuses:

       mode 'row'     every rod is identical and the colour tells you which
                      bead you are looking at - one cyan bead above the beam,
                      then green, yellow, orange, red going down. This is the
                      common school abacus and the default here.

       mode 'column'  each rod carries its own colour of the rainbow, which
                      makes place values easy to point at.

     Column runs cycle when there are more rods than colours, anchored to the
     units rod so the units colour never shifts when rods are added. */

  var THEMES = {
    rainbow: {
      name: 'Rainbow rows',
      mode: 'row',
      upper: ['#2ec1e3'],
      lower: ['#00ac3f', '#fadb00', '#fc9400', '#f70717']
    },
    columns: {
      name: 'Rainbow columns',
      mode: 'column',
      colors: ['#a7dced', '#e6352b', '#f4751b', '#fbc707', '#28bf5a', '#2a62d6', '#6b2fb5']
    },
    cool: {
      name: 'Cool rows',
      mode: 'row',
      upper: ['#f0c40a'],
      lower: ['#b8f2e6', '#2bb3c0', '#2a62d6', '#5a2f8f']
    },
    vivid: {
      name: 'Vivid',
      mode: 'column',
      colors: ['#ff2d6f', '#ff7a00', '#ffd400', '#2ee36b', '#00c6e0', '#2f6bff', '#a94bff']
    },
    sunset: {
      name: 'Sunset',
      mode: 'column',
      colors: ['#ffd36e', '#ffa14a', '#ff6f59', '#f0427f', '#c0379c', '#8339b5', '#4a2fb0']
    },
    classic: {
      name: 'Classic wood',
      mode: 'row',
      upper: ['#b4762a'],
      lower: ['#d79a42', '#d79a42', '#d79a42', '#d79a42']
    },
    contrast: {
      name: 'High contrast',
      mode: 'row',
      upper: ['#ffffff'],
      lower: ['#19d85f', '#ffd400', '#ff8c1a', '#ff4d2e']
    }
  };

  function themeIds() { return Object.keys(THEMES); }

  function getTheme(themeId) { return THEMES[themeId] || THEMES.rainbow; }

  function isRowTheme(themeId) { return getTheme(themeId).mode === 'row'; }

  function rodColor(themeId, rodIndex, rodCount) {
    var theme = getTheme(themeId);
    if (theme.mode === 'row') { return theme.lower[0]; }
    var colors = theme.colors;
    var placeFromRight = rodCount - 1 - rodIndex;
    var i = (colors.length - 1 - (placeFromRight % colors.length) + colors.length) % colors.length;
    return colors[i];
  }

  /* The colour of one particular bead. deck is 'upper' or 'lower'; beadIndex
     counts from the top of that deck. */
  function beadColor(themeId, rodIndex, rodCount, deck, beadIndex) {
    var theme = getTheme(themeId);
    if (theme.mode !== 'row') { return rodColor(themeId, rodIndex, rodCount); }
    var run = deck === 'upper' ? theme.upper : theme.lower;
    var i = Math.min(Math.max(0, Math.round(beadIndex) || 0), run.length - 1);
    return run[i];
  }

  /* The colours to show on the theme chip in Settings. */
  function themeSwatch(themeId) {
    var theme = getTheme(themeId);
    if (theme.mode !== 'row') { return theme.colors.slice(); }
    return theme.upper.concat(theme.lower);
  }

  return {
    MIN_RODS: MIN_RODS, MAX_RODS: MAX_RODS, LOWER_BEADS: LOWER_BEADS,
    LOWER_SLOTS: LOWER_SLOTS, UPPER_VALUE: UPPER_VALUE, RATIOS: R,
    THEMES: THEMES, themeIds: themeIds, rodColor: rodColor,
    beadColor: beadColor, themeSwatch: themeSwatch, isRowTheme: isRowTheme,
    unitRodIndex: unitRodIndex, valueRods: valueRods, placeOf: placeOf,
    unitDotRods: unitDotRods,
    clampRodCount: clampRodCount, makeRod: makeRod, createRods: createRods,
    cloneRods: cloneRods, rodDigit: rodDigit, digitToRod: digitToRod,
    isValidRod: isValidRod, maxValueFor: maxValueFor, rodsValue: rodsValue,
    digitsFor: digitsFor, rodsFromValue: rodsFromValue, serialize: serialize,
    deserialize: deserialize, resizeRods: resizeRods, upperSlot: upperSlot,
    lowerSlot: lowerSlot, resolveTap: resolveTap, resolveDrag: resolveDrag,
    addAtPlace: addAtPlace, parseNumberInput: parseNumberInput,
    formatNumber: formatNumber, placeLabel: placeLabel, placeName: placeName,
    randomValue: randomValue, computeLayout: computeLayout,
    hexToRgb: hexToRgb, rgbToHex: rgbToHex, mix: mix, lighten: lighten,
    darken: darken, luminance: luminance
  };
});
