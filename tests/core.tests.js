/* Counting / state tests against src/core.js (pure logic, no DOM). */
T.suite('Core: digit <-> bead mapping', function (test, A) {
  var C = AbacusCore;

  test('every digit 0-9 maps to the documented bead configuration', function () {
    var expected = [
      [0, 0], [0, 1], [0, 2], [0, 3], [0, 4],
      [1, 0], [1, 1], [1, 2], [1, 3], [1, 4]
    ];
    for (var d = 0; d <= 9; d++) {
      var rod = C.digitToRod(d);
      A.equal(rod.u, expected[d][0], 'digit ' + d + ' upper bead');
      A.equal(rod.l, expected[d][1], 'digit ' + d + ' lower beads');
      A.equal(C.rodDigit(rod), d, 'digit ' + d + ' round trip');
    }
  });

  test('spec examples: 0, 1, 4, 5, 7, 9', function () {
    A.equal(C.rodDigit(C.makeRod(0, 0)), 0, '0 = no active beads');
    A.equal(C.rodDigit(C.makeRod(0, 1)), 1, '1 = one lower bead');
    A.equal(C.rodDigit(C.makeRod(0, 4)), 4, '4 = four lower beads');
    A.equal(C.rodDigit(C.makeRod(1, 0)), 5, '5 = upper bead');
    A.equal(C.rodDigit(C.makeRod(1, 2)), 7, '7 = upper + two lower');
    A.equal(C.rodDigit(C.makeRod(1, 4)), 9, '9 = upper + four lower');
  });

  test('digit can never leave 0..9', function () {
    for (var u = 0; u <= 1; u++) {
      for (var l = 0; l <= 4; l++) {
        var d = C.rodDigit(C.makeRod(u, l));
        A.ok(d >= 0 && d <= 9, 'digit in range for u=' + u + ' l=' + l);
      }
    }
    A.equal(C.makeRod(1, 99).l, 4, 'lower bead count is clamped at 4');
    A.equal(C.makeRod(5, -3).l, 0, 'lower bead count is clamped at 0');
    A.equal(C.makeRod(5, 0).u, 1, 'upper bead is boolean');
  });
});

T.suite('Core: the unit rod', function (test, A) {
  var C = AbacusCore;

  test('the unit rod sits in the middle of the board', function () {
    A.equal(C.unitRodIndex(7), 3, 'fourth rod from the left of seven');
    A.equal(C.unitRodIndex(3), 1, 'middle of three');
    A.equal(C.unitRodIndex(13), 6, 'seventh of thirteen');
    A.equal(C.unitRodIndex(8), 4, 'just right of centre on an even board');
  });

  test('places climb to the left of the unit rod and stop at it', function () {
    A.equal(C.placeOf(3, 7), 0, 'the unit rod is units');
    A.equal(C.placeOf(2, 7), 1, 'tens to its left');
    A.equal(C.placeOf(1, 7), 2, 'then hundreds');
    A.equal(C.placeOf(0, 7), 3, 'then thousands');
    A.ok(C.placeOf(4, 7) < 0, 'the rod to its right has no place');
    A.ok(C.placeOf(6, 7) < 0, 'nor does the last rod');
    A.equal(C.placeLabel(C.placeOf(3, 7)), '1', 'labelled 1');
    A.equal(C.placeLabel(C.placeOf(0, 7)), '1K', 'labelled 1K');
  });

  test('only the unit rod and those left of it count', function () {
    A.equal(C.valueRods(7), 4, 'four counting rods on a seven rod board');
    A.equal(C.valueRods(13), 7, 'seven on a thirteen rod board');
    A.equal(C.maxValueFor(7), 9999, 'seven rods hold four digits');
    A.equal(C.maxValueFor(13), 9999999, 'thirteen rods hold seven digits');
    A.equal(C.maxValueFor(3), 99, 'three rods hold two digits');
    A.ok(C.maxValueFor(13) < Number.MAX_SAFE_INTEGER, 'still exact');
  });

  test('the spare rods on the right are ignored by the value', function () {
    var rods = C.rodsFromValue(472, 7);
    A.equal(C.rodsValue(rods), 472, 'reads 472');
    /* Push every bead on the spare rods and the number must not budge. */
    for (var i = 4; i < 7; i++) { rods[i] = { u: 1, l: 4 }; }
    A.equal(C.rodsValue(rods), 472, 'spare rods add nothing');
    A.equal(C.serialize(rods), '0472999', 'but they are still recorded');
  });

  test('beam unit marks fall on the units rod and both ends', function () {
    A.deep(C.unitDotRods(7), [0, 3, 6], 'seven rods');
    A.deep(C.unitDotRods(13), [0, 6, 12], 'thirteen rods');
    A.deep(C.unitDotRods(3), [0, 1, 2], 'three rods, all marked');
    for (var n = 3; n <= 13; n++) {
      var dots = C.unitDotRods(n);
      A.ok(dots.indexOf(C.unitRodIndex(n)) >= 0, n + ' rods: units rod marked');
      A.ok(dots.indexOf(0) >= 0, n + ' rods: left end marked');
      A.ok(dots.indexOf(n - 1) >= 0, n + ' rods: right end marked');
    }
  });
});

T.suite('Core: value <-> board', function (test, A) {
  var C = AbacusCore;

  test('472 lands to the left of the centre unit rod (7 rods)', function () {
    var rods = C.rodsFromValue(472, 7);
    A.equal(rods.length, 7, 'rod count');
    A.equal(C.serialize(rods), '0472000', 'digit string');
    A.equal(C.rodDigit(rods[1]), 4, 'hundreds rod shows 4');
    A.equal(C.rodDigit(rods[2]), 7, 'tens rod shows 7');
    A.equal(C.rodDigit(rods[3]), 2, 'units rod shows 2');
    A.deep(rods[1], { u: 0, l: 4 }, 'hundreds = four lower beads');
    A.deep(rods[2], { u: 1, l: 2 }, 'tens = upper + two lower');
    A.deep(rods[3], { u: 0, l: 2 }, 'units = two lower beads');
    A.equal(C.rodsValue(rods), 472, 'reads back as 472');
    for (var i = 4; i < 7; i++) {
      A.equal(C.rodDigit(rods[i]), 0, 'spare rod ' + i + ' is cleared');
    }
  });

  test('zero clears every bead', function () {
    var rods = C.rodsFromValue(0, 7);
    A.equal(C.serialize(rods), '0000000', 'all zeros');
    A.equal(C.rodsValue(rods), 0, 'value is 0');
    for (var i = 0; i < rods.length; i++) {
      A.equal(rods[i].u + rods[i].l, 0, 'rod ' + i + ' has no active beads');
    }
  });

  test('round trips for every value a 9 rod board can hold', function () {
    var cap = C.maxValueFor(9);
    A.equal(cap, 99999, 'nine rods hold five digits');
    for (var v = 0; v <= cap; v += 7) {
      A.equal(C.rodsValue(C.rodsFromValue(v, 9)), v, 'round trip ' + v);
    }
    A.equal(C.rodsValue(C.rodsFromValue(cap, 9)), cap, 'round trip at the cap');
  });

  test('round trips for assorted values at the right board size', function () {
    var samples = [5, 50, 505, 9, 99, 999, 1000, 10203, 55555, 909090,
                   1234567, 9999999];
    for (var i = 0; i < samples.length; i++) {
      var v = samples[i];
      var needed = String(v).length;
      var count = C.clampRodCount(needed * 2 - 1);   /* enough counting rods */
      A.ok(C.maxValueFor(count) >= v, v + ' fits on ' + count + ' rods');
      A.equal(C.rodsValue(C.rodsFromValue(v, count)), v, 'round trip ' + v);
    }
  });

  test('the maximum fills every counting rod and stays exact', function () {
    var rods = C.rodsFromValue(C.maxValueFor(13), 13);
    A.equal(C.serialize(rods), '9999999000000', 'counting rods full, spares clear');
    A.equal(C.rodsValue(rods), 9999999, 'exact read back');
  });

  test('serialize / deserialize round trip', function () {
    var rods = C.rodsFromValue(472, 7);
    A.deep(C.deserialize(C.serialize(rods)), rods, 'identical board restored');
    A.equal(C.deserialize('abc'), null, 'rejects non-digits');
    A.equal(C.deserialize(''), null, 'rejects empty');
  });

  test('resizing rods carries the number across, clamping if it must', function () {
    var rods = C.rodsFromValue(472, 7);
    A.equal(C.rodsValue(C.resizeRods(rods, 13)), 472, 'value kept when growing');
    A.equal(C.serialize(C.resizeRods(rods, 13)), '0000472000000', 'now centred on 13 rods');
    A.equal(C.rodsValue(C.resizeRods(rods, 5)), 472, 'still fits on five rods');
    A.equal(C.rodsValue(C.resizeRods(rods, 3)), 99, 'clamped to what three rods hold');
    A.equal(C.rodsValue(C.resizeRods(C.rodsFromValue(98765, 11), 7)), 9999,
            'clamped on the way down');
  });
});

T.suite('Core: bead slot geometry', function (test, A) {
  var C = AbacusCore;

  test('upper bead parks at the top and drops to the beam', function () {
    A.equal(C.upperSlot({ u: 0, l: 0 }), 0, 'inactive sits at the top');
    A.equal(C.upperSlot({ u: 1, l: 0 }), 1, 'active sits against the beam');
  });

  test('lower beads stack against the beam with a one-bead gap', function () {
    var slotsFor = function (l) {
      var rod = { u: 0, l: l }, out = [];
      for (var i = 0; i < 4; i++) { out.push(C.lowerSlot(rod, i)); }
      return out;
    };
    A.deep(slotsFor(0), [1, 2, 3, 4], 'none active: all rest on the floor');
    A.deep(slotsFor(1), [0, 2, 3, 4], 'one active: gap at slot 1');
    A.deep(slotsFor(2), [0, 1, 3, 4], 'two active: gap at slot 2');
    A.deep(slotsFor(3), [0, 1, 2, 4], 'three active: gap at slot 3');
    A.deep(slotsFor(4), [0, 1, 2, 3], 'all active: gap at the floor');
  });

  test('no two beads ever share a slot', function () {
    for (var l = 0; l <= 4; l++) {
      var seen = {};
      for (var i = 0; i < 4; i++) {
        var s = C.lowerSlot({ u: 0, l: l }, i);
        A.ok(!seen[s], 'slot ' + s + ' unique for l=' + l);
        A.ok(s >= 0 && s < C.LOWER_SLOTS, 'slot within the deck for l=' + l);
        seen[s] = true;
      }
    }
  });
});

T.suite('Core: tap and drag resolution', function (test, A) {
  var C = AbacusCore;

  test('tapping the upper bead toggles 5 on and off', function () {
    A.deep(C.resolveTap({ u: 0, l: 3 }, 'upper', 0), { u: 1, l: 3 }, 'activates');
    A.deep(C.resolveTap({ u: 1, l: 3 }, 'upper', 0), { u: 0, l: 3 }, 'deactivates');
  });

  test('tapping an inactive lower bead pushes it and everything above it', function () {
    A.equal(C.resolveTap({ u: 0, l: 0 }, 'lower', 0).l, 1, 'top bead -> 1');
    A.equal(C.resolveTap({ u: 0, l: 0 }, 'lower', 2).l, 3, 'third bead -> 3');
    A.equal(C.resolveTap({ u: 0, l: 1 }, 'lower', 3).l, 4, 'last bead -> 4');
  });

  test('tapping an active lower bead releases it and those below', function () {
    A.equal(C.resolveTap({ u: 0, l: 4 }, 'lower', 0).l, 0, 'top bead -> 0');
    A.equal(C.resolveTap({ u: 0, l: 4 }, 'lower', 2).l, 2, 'third bead -> 2');
    A.equal(C.resolveTap({ u: 0, l: 3 }, 'lower', 2).l, 2, 'bottom active bead -> 2');
  });

  test('tapping never disturbs the other deck', function () {
    A.equal(C.resolveTap({ u: 1, l: 2 }, 'lower', 0).u, 1, 'upper untouched by lower tap');
    A.equal(C.resolveTap({ u: 1, l: 2 }, 'upper', 0).l, 2, 'lower untouched by upper tap');
  });

  test('repeated taps on one bead alternate between its two seats', function () {
    /* Pushing lower bead i up seats beads 0..i against the beam (l = i+1).
       Pushing it down again releases only it and those below (l = i), which
       leaves the beads above it still active. So after the first tap the
       same bead oscillates between l = i+1 and l = i, exactly like wood. */
    for (var l = 0; l <= 4; l++) {
      for (var i = 0; i < 4; i++) {
        var rod = { u: 0, l: l };
        var first = C.resolveTap(rod, 'lower', i);
        A.equal(first.l, i < l ? i : i + 1, 'first tap from l=' + l + ' on bead ' + i);
        var prev = first;
        for (var n = 0; n < 6; n++) {
          var next = C.resolveTap(prev, 'lower', i);
          A.equal(next.l, prev.l === i ? i + 1 : i, 'tap ' + n + ' alternates');
          A.ok(C.isValidRod(next), 'stays valid');
          prev = next;
        }
      }
    }
  });

  test('drag up activates, drag down releases, small moves do nothing', function () {
    A.equal(C.resolveDrag({ u: 0, l: 0 }, 'lower', 1, -1.0).l, 2, 'drag up through bead 1');
    A.equal(C.resolveDrag({ u: 0, l: 4 }, 'lower', 1, 1.0).l, 1, 'drag down from bead 1');
    A.equal(C.resolveDrag({ u: 0, l: 2 }, 'lower', 1, -0.1).l, 2, 'tiny move is ignored');
    A.equal(C.resolveDrag({ u: 0, l: 2 }, 'lower', 1, 0.1).l, 2, 'tiny move is ignored');
  });

  test('drag cannot move a bead that is already seated', function () {
    A.equal(C.resolveDrag({ u: 0, l: 3 }, 'lower', 1, -2).l, 3, 'active bead cannot go further up');
    A.equal(C.resolveDrag({ u: 0, l: 1 }, 'lower', 2, 2).l, 1, 'inactive bead cannot go further down');
  });

  test('upper bead drag direction matches the beam', function () {
    A.equal(C.resolveDrag({ u: 0, l: 0 }, 'upper', 0, 1).u, 1, 'down activates');
    A.equal(C.resolveDrag({ u: 1, l: 0 }, 'upper', 0, -1).u, 0, 'up deactivates');
    A.equal(C.resolveDrag({ u: 1, l: 0 }, 'upper', 0, 0.2).u, 1, 'below threshold holds');
  });

  test('rapid repeated interaction cannot corrupt a rod', function () {
    var rod = { u: 0, l: 0 };
    var seed = 12345;
    var rnd = function () { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    for (var n = 0; n < 4000; n++) {
      var deck = rnd() < 0.3 ? 'upper' : 'lower';
      var idx = Math.floor(rnd() * 4);
      rod = rnd() < 0.5
        ? C.resolveTap(rod, deck, idx)
        : C.resolveDrag(rod, deck, idx, (rnd() - 0.5) * 4);
      A.ok(C.isValidRod(rod), 'rod stays valid at step ' + n);
      var d = C.rodDigit(rod);
      A.ok(d >= 0 && d <= 9, 'digit stays 0..9 at step ' + n);
    }
  });
});

T.suite('Core: Set Number input validation', function (test, A) {
  var C = AbacusCore;

  test('accepts plain numbers and strips separators', function () {
    A.equal(C.parseNumberInput('472', 7).value, 472, 'plain');
    A.equal(C.parseNumberInput('  472  ', 7).value, 472, 'surrounding spaces');
    A.equal(C.parseNumberInput('1,234', 7).value, 1234, 'comma grouping');
    A.equal(C.parseNumberInput('1 234', 7).value, 1234, 'space grouping');
    A.equal(C.parseNumberInput('0', 7).value, 0, 'zero');
    A.equal(C.parseNumberInput('0000', 7).value, 0, 'padded zero');
    A.equal(C.parseNumberInput('0472', 7).value, 472, 'leading zeros');
  });

  test('rejects anything an abacus cannot show', function () {
    A.equal(C.parseNumberInput('', 7).ok, false, 'empty');
    A.equal(C.parseNumberInput('   ', 7).ok, false, 'whitespace only');
    A.equal(C.parseNumberInput('-5', 7).ok, false, 'negative');
    A.equal(C.parseNumberInput('4.5', 7).ok, false, 'decimal');
    A.equal(C.parseNumberInput('12a', 7).ok, false, 'letters');
    A.equal(C.parseNumberInput('1e5', 7).ok, false, 'exponent notation');
    A.ok(C.parseNumberInput('', 7).error.length > 0, 'gives a reason');
  });

  test('rejects values beyond rod capacity, accepts the maximum', function () {
    A.equal(C.parseNumberInput('9999', 7).ok, true, '7 rods hold 9999');
    A.equal(C.parseNumberInput('10000', 7).ok, false, '7 rods reject 10000');
    A.equal(C.parseNumberInput('99', 3).ok, true, '3 rods hold 99');
    A.equal(C.parseNumberInput('100', 3).ok, false, '3 rods reject 100');
    A.equal(C.parseNumberInput('9999999', 13).ok, true, '13 rods hold the maximum');
    A.equal(C.parseNumberInput('99999999', 13).ok, false, 'one digit too many is rejected');
    A.ok(C.parseNumberInput('10000', 7).error.indexOf('9,999') >= 0, 'names the limit');
  });

  test('huge inputs are rejected without losing precision', function () {
    A.equal(C.parseNumberInput('12345678901234567890123', 13).ok, false,
            'rejected on digit length, not float value');
  });
});

T.suite('Core: increment / decrement by place', function (test, A) {
  var C = AbacusCore;

  test('adds and subtracts at the chosen place with carry', function () {
    var rods = C.rodsFromValue(472, 7);
    A.equal(C.addAtPlace(rods, 0, 1).value, 473, 'plus 1');
    A.equal(C.addAtPlace(rods, 1, 1).value, 482, 'plus 10');
    A.equal(C.addAtPlace(rods, 2, 1).value, 572, 'plus 100');
    A.equal(C.addAtPlace(rods, 0, -1).value, 471, 'minus 1');
    A.equal(C.addAtPlace(C.rodsFromValue(99, 7), 0, 1).value, 100, 'carry across rods');
    A.equal(C.addAtPlace(C.rodsFromValue(100, 7), 0, -1).value, 99, 'borrow across rods');
  });

  test('clamps at zero and at the rod capacity', function () {
    var r = C.addAtPlace(C.rodsFromValue(0, 7), 0, -1);
    A.equal(r.value, 0, 'cannot go below zero');
    A.equal(r.applied, false, 'reports that nothing changed');
    A.equal(r.clipped, true, 'reports the clamp');
    var r2 = C.addAtPlace(C.rodsFromValue(9999, 7), 0, 1);
    A.equal(r2.value, 9999, 'cannot exceed capacity');
    A.equal(r2.clipped, true, 'reports the clamp');
  });

  test('the resulting board always matches the resulting value', function () {
    var r = C.addAtPlace(C.rodsFromValue(472, 7), 2, 3);
    A.equal(C.rodsValue(r.rods), r.value, 'board and value agree');
    A.equal(r.value, 772, '472 plus 300');
  });
});

T.suite('Core: formatting, labels and random', function (test, A) {
  var C = AbacusCore;

  test('number formatting', function () {
    A.equal(C.formatNumber(472, false), '472', 'ungrouped');
    A.equal(C.formatNumber(1234567, true), '1,234,567', 'grouped');
    A.equal(C.formatNumber(472, false, 7), '0000472', 'leading zeros to rod count');
    A.equal(C.formatNumber(0, true), '0', 'zero');
    A.equal(C.formatNumber(0, false, 5), '00000', 'zero padded');
  });

  test('place labels run units first', function () {
    A.equal(C.placeLabel(0), '1');
    A.equal(C.placeLabel(1), '10');
    A.equal(C.placeLabel(2), '100');
    A.equal(C.placeLabel(3), '1K');
    A.equal(C.placeLabel(12), '1T');
    A.equal(C.placeName(0), 'units');
    A.equal(C.placeName(2), 'hundreds');
  });

  test('random values stay inside the requested range', function () {
    for (var i = 0; i < 500; i++) {
      var v = C.randomValue(10, 99);
      A.ok(v >= 10 && v <= 99, 'in range: ' + v);
      A.equal(v, Math.round(v), 'integer');
    }
    A.equal(C.randomValue(5, 5), 5, 'degenerate range');
    A.equal(C.randomValue(0, 0), 0, 'zero range');
  });

  test('every theme declares a usable palette', function () {
    var ids = C.themeIds();
    A.ok(ids.length >= 4, 'several themes');
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      var theme = C.THEMES[id];
      A.ok(theme.name && theme.name.length > 0, id + ' has a name');
      A.ok(theme.mode === 'row' || theme.mode === 'column', id + ' declares a mode');
      var swatch = C.themeSwatch(id);
      A.ok(swatch.length >= 5, id + ' swatch has enough colours');
      for (var k = 0; k < swatch.length; k++) {
        A.ok(/^#[0-9a-f]{6}$/i.test(swatch[k]), id + ' swatch colour ' + k + ' is hex');
      }
      if (theme.mode === 'row') {
        A.equal(theme.upper.length, 1, id + ' has one upper bead colour');
        A.equal(theme.lower.length, C.LOWER_BEADS, id + ' has four lower bead colours');
      } else {
        A.equal(theme.colors.length, 7, id + ' has a seven colour run');
      }
    }
  });

  test('column themes cycle anchored on the units rod', function () {
    A.equal(C.isRowTheme('columns'), false, 'columns is a column theme');
    A.equal(C.rodColor('columns', 6, 7), C.rodColor('columns', 12, 13),
            'units colour is stable across rod counts');
    for (var n = 3; n <= 13; n++) {
      for (var r = 0; r < n; r++) {
        A.ok(/^#[0-9a-f]{6}$/i.test(C.rodColor('columns', r, n)), 'valid hex at ' + n + '/' + r);
      }
    }
  });

  test('row themes colour by bead position, not by rod', function () {
    A.equal(C.isRowTheme('rainbow'), true, 'the default theme colours by row');
    var upper = C.beadColor('rainbow', 0, 7, 'upper', 0);
    var lower = [];
    for (var b = 0; b < 4; b++) { lower.push(C.beadColor('rainbow', 0, 7, 'lower', b)); }

    /* The same bead position is the same colour on every rod, at any width. */
    for (var n = 3; n <= 13; n++) {
      for (var r = 0; r < n; r++) {
        A.equal(C.beadColor('rainbow', r, n, 'upper', 0), upper,
                'upper bead matches on rod ' + r + ' of ' + n);
        for (var i = 0; i < 4; i++) {
          A.equal(C.beadColor('rainbow', r, n, 'lower', i), lower[i],
                  'lower bead ' + i + ' matches on rod ' + r + ' of ' + n);
        }
      }
    }

    /* The four lower rows are four different colours, as on the reference. */
    var seen = {};
    for (var j = 0; j < 4; j++) {
      A.ok(!seen[lower[j]], 'lower row ' + j + ' has its own colour');
      seen[lower[j]] = true;
    }
    A.ok(!seen[upper], 'the upper bead is a different colour again');
  });

  test('bead colour falls back safely on bad input', function () {
    A.ok(/^#[0-9a-f]{6}$/i.test(C.beadColor('nope', 0, 7, 'lower', 0)), 'unknown theme');
    A.ok(/^#[0-9a-f]{6}$/i.test(C.beadColor('rainbow', 0, 7, 'lower', 99)), 'index past the end');
    A.ok(/^#[0-9a-f]{6}$/i.test(C.beadColor('rainbow', 0, 7, 'lower', -3)), 'negative index');
  });

  test('colour helpers produce valid hex', function () {
    A.equal(C.mix('#000000', '#ffffff', 0.5), '#808080', 'midpoint');
    A.equal(C.lighten('#000000', 1), '#ffffff', 'full lighten');
    A.equal(C.darken('#ffffff', 1), '#000000', 'full darken');
    A.ok(C.luminance('#ffffff') > C.luminance('#000000'), 'white is brighter');
  });
});

T.suite('Core: layout geometry', function (test, A) {
  var C = AbacusCore;

  test('board always fits inside the space it is given', function () {
    var cases = [[412, 720, 7], [360, 640, 13], [915, 412, 7], [280, 500, 3], [1280, 800, 9]];
    for (var i = 0; i < cases.length; i++) {
      var w = cases[i][0], h = cases[i][1], n = cases[i][2];
      var L = C.computeLayout(w, h, n, 1);
      A.ok(L.boardW <= w + 0.51, 'width fits ' + w + 'x' + h + ' n=' + n +
           ' (got ' + L.boardW.toFixed(1) + ')');
      A.ok(L.boardH <= h + 0.51, 'height fits ' + w + 'x' + h + ' n=' + n +
           ' (got ' + L.boardH.toFixed(1) + ')');
      A.ok(L.beadH > 0, 'positive bead height');
    }
  });

  test('inner height is exactly seven bead heights plus the beam', function () {
    var L = C.computeLayout(900, 500, 7, 1);
    A.close(L.innerH, L.beadH * 7 + L.beamH, 0.001, 'deck arithmetic');
    A.close(L.boardH, L.innerH + 2 * L.inset, 0.001, 'frame arithmetic');
    A.close(L.innerW, L.colW * 7, 0.001, 'column arithmetic');
  });

  test('bead size setting scales down but never past the floor', function () {
    A.ok(C.computeLayout(900, 500, 7, 0.6).beadH < C.computeLayout(900, 500, 7, 1).beadH,
         'smaller scale gives smaller beads');
    A.ok(C.computeLayout(900, 500, 7, 0.01).beadH >= 11, 'clamped to a usable minimum');
  });

  test('more rods means smaller beads in the same space', function () {
    var a = C.computeLayout(412, 700, 7, 1);
    var b = C.computeLayout(412, 700, 13, 1);
    A.ok(b.beadH < a.beadH, '13 rods are narrower than 7');
    A.ok(b.boardW <= 412.51, '13 rods still fit the width');
  });
});

T.suite('Core: layout stretch on tall screens', function (test, A) {
  var C = AbacusCore;

  test('beads always stay wider than they are tall', function () {
    var cases = [[412, 915, 7], [360, 800, 3], [412, 915, 13], [915, 412, 7],
                 [280, 653, 5], [1024, 1366, 9]];
    for (var i = 0; i < cases.length; i++) {
      var L = C.computeLayout(cases[i][0], cases[i][1], cases[i][2], 1);
      var aspect = L.beadW / L.beadH;
      A.ok(aspect >= 1.1, 'bead stays flattened at ' + cases[i].join('x') +
           ' (aspect ' + aspect.toFixed(2) + ')');
      A.ok(aspect <= 1.63, 'bead never wider than the reference at ' + cases[i].join('x'));
    }
  });

  test('spare vertical space is used on a tall narrow screen', function () {
    var tall = C.computeLayout(412, 915, 7, 1);
    var flat = C.computeLayout(412, 915, 7, 1, 1);
    A.ok(tall.beadH > flat.beadH, 'stretched beads are taller than unstretched');
    A.ok(tall.boardH > flat.boardH, 'board uses more of the screen');
    A.close(tall.beadW, flat.beadW, 0.001, 'bead width is unchanged');
    A.close(tall.boardW, flat.boardW, 0.001, 'board width is unchanged');
  });

  test('a short wide screen is already height-bound, so nothing stretches', function () {
    var land = C.computeLayout(915, 412, 7, 1);
    var flat = C.computeLayout(915, 412, 7, 1, 1);
    A.close(land.beadH, flat.beadH, 0.01, 'landscape is unaffected by stretch');
  });

  test('the board still fits after stretching', function () {
    var cases = [[412, 915, 7], [360, 640, 13], [320, 1000, 3], [412, 400, 7], [1000, 2000, 5]];
    for (var i = 0; i < cases.length; i++) {
      var w = cases[i][0], h = cases[i][1];
      var L = C.computeLayout(w, h, cases[i][2], 1);
      A.ok(L.boardW <= w + 0.51, 'width fits ' + w + 'x' + h + ' (' + L.boardW.toFixed(1) + ')');
      A.ok(L.boardH <= h + 0.51, 'height fits ' + w + 'x' + h + ' (' + L.boardH.toFixed(1) + ')');
    }
  });
});
