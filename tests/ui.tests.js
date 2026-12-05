/* End-to-end tests driving the real application inside an iframe:
   real DOM, real CSS, real pointer events. */
(function () {
  var frame = document.getElementById('appframe');
  var W, D, A;

  function ready() {
    return new Promise(function (resolve, reject) {
      var tries = 0;
      function poll() {
        try {
          W = frame.contentWindow;
          D = frame.contentDocument;
          if (W && W.__abacus && D && D.getElementById('rods').children.length) {
            A = W.__abacus;
            return resolve();
          }
        } catch (e) { /* not ready */ }
        if (++tries > 120) { return reject(new Error('app never booted in the iframe')); }
        setTimeout(poll, 50);
      }
      poll();
    });
  }

  /* Timer based rather than rAF: headless Chrome does not always run
     animation frames, and every layout path here is synchronous anyway. */
  function raf(n) {
    return new Promise(function (res) { setTimeout(res, 40 * (n || 2)); });
  }

  /* Dispatch a realistic pointer gesture at a point inside the iframe. */
  function pointer(el, type, x, y, id) {
    var ev = new W.PointerEvent(type, {
      pointerId: id || 1, pointerType: 'touch', isPrimary: true,
      clientX: x, clientY: y, bubbles: true, cancelable: true, buttons: type === 'pointerup' ? 0 : 1
    });
    el.dispatchEvent(ev);
  }

  function centreOf(el) {
    var r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  function tapBead(rod, deck, index) {
    var el = D.querySelector('.bead[data-rod="' + rod + '"][data-deck="' + deck +
                             '"][data-index="' + index + '"]');
    if (!el) { throw new Error('bead not found: ' + rod + '/' + deck + '/' + index); }
    var c = centreOf(el);
    pointer(el, 'pointerdown', c.x, c.y);
    pointer(el, 'pointerup', c.x, c.y);
    return el;
  }

  function dragBead(rod, deck, index, dyPx) {
    var el = D.querySelector('.bead[data-rod="' + rod + '"][data-deck="' + deck +
                             '"][data-index="' + index + '"]');
    var c = centreOf(el);
    pointer(el, 'pointerdown', c.x, c.y);
    var rodsEl = D.getElementById('rods');
    pointer(rodsEl, 'pointermove', c.x, c.y + dyPx * 0.5);
    pointer(rodsEl, 'pointermove', c.x, c.y + dyPx);
    pointer(rodsEl, 'pointerup', c.x, c.y + dyPx);
    return el;
  }

  /* Reload the app with a known set of stored settings, so one suite can
     never leave state behind that changes how the next one behaves. */
  function reload(settings) {
    return new Promise(function (resolve) {
      try {
        if (settings) { W.localStorage.setItem('rainbow-abacus.settings.v1', JSON.stringify(settings)); }
        else { W.localStorage.removeItem('rainbow-abacus.settings.v1'); }
      } catch (e) { /* storage refused; defaults will be used */ }
      frame.addEventListener('load', function onLoad() {
        frame.removeEventListener('load', onLoad);
        setTimeout(resolve, 150);
      });
      frame.contentWindow.location.reload();
    }).then(ready);
  }

  window.__ui = { ready: ready, raf: raf, reload: reload, tapBead: tapBead, dragBead: dragBead,
                  get: function () { return { W: W, D: D, A: A }; } };
})();

T.suite('UI: boot and layout', function (test, A) {
  var U = window.__ui, W, D, X;

  test('the app boots inside a phone-sized frame', function () {
    return U.ready().then(function () {
      var g = U.get(); W = g.W; D = g.D; X = g.A;
      A.ok(!!X, 'debug handle present');
      A.equal(X.getValue(), 0, 'starts at zero');
      A.equal(D.querySelectorAll('.bead').length, 7 * 5, '7 rods x 5 beads');
      A.equal(D.querySelectorAll('.rod').length, 7, '7 rods');
    });
  });

  test('the board fits the viewport with no horizontal overflow', function () {
    return U.raf(4).then(function () {
      var vw = D.documentElement.clientWidth;
      var frameEl = D.getElementById('frame');
      var r = frameEl.getBoundingClientRect();
      A.ok(r.width <= vw, 'board width ' + r.width.toFixed(1) + ' <= viewport ' + vw);
      A.ok(r.left >= -0.5, 'board does not start left of the viewport');
      A.ok(r.right <= vw + 0.5, 'board right edge ' + r.right.toFixed(1) + ' within ' + vw);
      A.equal(D.documentElement.scrollWidth, vw, 'document does not scroll sideways');
    });
  });

  test('every control stays inside the viewport', function () {
    var vw = D.documentElement.clientWidth;
    var btns = D.querySelectorAll('.toolbar .btn');
    for (var i = 0; i < btns.length; i++) {
      var r = btns[i].getBoundingClientRect();
      A.ok(r.right <= vw + 0.5,
           'button "' + btns[i].textContent.trim() + '" right edge ' +
           r.right.toFixed(1) + ' <= ' + vw);
    }
  });

  test('the practice strip and tray are hidden until asked for', function () {
    A.equal(D.getElementById('practiceStrip').getBoundingClientRect().height, 0,
            'practice strip has no height at boot');
    A.equal(D.getElementById('presentTray').getBoundingClientRect().height, 0,
            'presentation tray hidden at boot');
    A.equal(D.getElementById('overlay').getBoundingClientRect().height, 0,
            'no dialog open at boot');
  });

  test('beads sit in the slots the model says they should', function () {
    var C = X.core;
    X.setValue(472);
    return U.raf(3).then(function () {
      var rodsNow = C.deserialize(X.getSerialized());
      for (var r = 0; r < rodsNow.length; r++) {
        var up = D.querySelector('.bead[data-rod="' + r + '"][data-deck="upper"]');
        var expectedUpper = C.upperSlot(rodsNow[r]);
        A.equal(up.style.getPropertyValue('--slot').trim(), String(expectedUpper),
                'rod ' + r + ' upper bead slot');
        for (var b = 0; b < 4; b++) {
          var el = D.querySelector('.bead[data-rod="' + r + '"][data-deck="lower"][data-index="' + b + '"]');
          A.equal(el.style.getPropertyValue('--slot').trim(),
                  String(C.lowerSlot(rodsNow[r], b)), 'rod ' + r + ' lower bead ' + b + ' slot');
        }
      }
    });
  });

  test('no bead escapes its deck on screen', function () {
    var frameEl = D.getElementById('frame');
    var fr = frameEl.getBoundingClientRect();
    var beads = D.querySelectorAll('.bead');
    for (var i = 0; i < beads.length; i++) {
      var r = beads[i].getBoundingClientRect();
      A.ok(r.top >= fr.top - 1 && r.bottom <= fr.bottom + 1,
           'bead ' + i + ' stays inside the frame');
      A.ok(r.left >= fr.left - 1 && r.right <= fr.right + 1,
           'bead ' + i + ' stays within the frame width');
    }
  });
});

T.suite('UI: Set Number end to end', function (test, A) {
  var U = window.__ui, D, X, C;

  test('setup', function () {
    return U.ready().then(function () {
      var g = U.get(); D = g.D; X = g.A; C = X.core;
    });
  });

  /* Drives the real dialog: open it, press the real keypad, press Apply. */
  function typeAndApply(text, hideAfter) {
    X.openSetNumber();
    var keypad = D.getElementById('keypad');
    if (!keypad) { throw new Error('Set Number dialog did not open'); }
    for (var i = 0; i < text.length; i++) {
      var k = D.querySelector('.key[data-key="' + text.charAt(i) + '"]');
      if (!k) { throw new Error('no key for ' + text.charAt(i)); }
      k.click();
    }
    D.getElementById('snHideAfter').checked = !!hideAfter;
    D.getElementById('snApply').click();
  }

  test('typing 472 on the keypad arranges the beads for 472', function () {
    typeAndApply('472', false);
    A.equal(X.getValue(), 472, 'value is 472');
    A.equal(X.getSerialized(), '0472000', 'rods read 0472000: 472 sits left of the centre unit rod');
    A.equal(D.getElementById('overlay').hasAttribute('hidden'), true, 'dialog closed');

    var rodsNow = C.deserialize(X.getSerialized());
    A.equal(C.rodDigit(rodsNow[1]), 4, 'hundreds rod = 4');
    A.equal(C.rodDigit(rodsNow[2]), 7, 'tens rod = 7');
    A.equal(C.rodDigit(rodsNow[3]), 2, 'units rod = 2');

    /* The tens rod must physically show the upper bead down plus two up. */
    var tensUpper = D.querySelector('.bead[data-rod="2"][data-deck="upper"]');
    A.equal(tensUpper.style.getPropertyValue('--slot').trim(), '1', 'tens upper bead is at the beam');
    var upCount = 0;
    for (var b = 0; b < 4; b++) {
      var el = D.querySelector('.bead[data-rod="2"][data-deck="lower"][data-index="' + b + '"]');
      if (el.classList.contains('is-active')) { upCount++; }
    }
    A.equal(upCount, 2, 'tens rod has two lower beads at the beam');
  });

  test('the on-screen value matches the beads', function () {
    A.equal(D.getElementById('readoutValue').textContent.replace(/,/g, ''), '472',
            'readout shows 472');
    var digits = D.querySelectorAll('.rodlabel__digit');
    A.equal(digits[1].textContent, '4', 'hundreds digit chip');
    A.equal(digits[2].textContent, '7', 'tens digit chip');
    A.equal(digits[3].textContent, '2', 'units digit chip');
    A.equal(digits[4].textContent, '', 'the first spare rod shows no digit');
    A.equal(digits[6].textContent, '', 'nor does the last');
  });

  test('a range of numbers all land correctly', function () {
    var samples = ['0', '1', '4', '5', '7', '9', '10', '99', '100', '505',
                   '1234', '9999'];
    for (var i = 0; i < samples.length; i++) {
      typeAndApply(samples[i], false);
      A.equal(X.getValue(), Number(samples[i]), 'set ' + samples[i]);
      A.equal(C.rodsValue(C.deserialize(X.getSerialized())), Number(samples[i]),
              'beads agree for ' + samples[i]);
    }
  });

  test('zero clears every bead', function () {
    typeAndApply('0', false);
    A.equal(X.getValue(), 0, 'value is zero');
    A.equal(D.querySelectorAll('.bead.is-active').length, 0, 'no bead is active');
  });

  test('an out-of-range number is refused and the board is untouched', function () {
    typeAndApply('472', false);
    var before = X.getSerialized();
    X.openSetNumber();
    var text = '99999';           /* 5 digits, only 4 counting rods */
    for (var i = 0; i < text.length; i++) {
      D.querySelector('.key[data-key="' + text.charAt(i) + '"]').click();
    }
    D.getElementById('snApply').click();
    var err = D.getElementById('snError');
    A.equal(err.hasAttribute('hidden'), false, 'an error is shown');
    A.ok(err.textContent.length > 0, 'the error explains why');
    A.equal(D.getElementById('overlay').hasAttribute('hidden'), false, 'dialog stays open');
    A.equal(X.getSerialized(), before, 'the board did not move');
    X.closeSheet();
  });

  test('set-and-hide shows the beads but not the number', function () {
    typeAndApply('472', true);
    A.equal(X.getValue(), 472, 'beads still represent 472');
    A.equal(D.getElementById('app').getAttribute('data-answer'), 'off', 'answer is hidden');
    var readout = D.getElementById('readoutValue');
    A.equal(readout.getBoundingClientRect().height, 0, 'the number is not on screen');
    var digits = D.querySelectorAll('.rodlabel__digit');
    A.equal(W_visible(digits[6]), false, 'per-rod digits are hidden too');
  });

  function W_visible(el) {
    var cs = U.get().W.getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  }
});

T.suite('UI: answer visibility never moves beads', function (test, A) {
  var U = window.__ui, D, X;

  test('setup', function () {
    return U.ready().then(function () { var g = U.get(); D = g.D; X = g.A; });
  });

  test('hiding and showing leaves the board byte-for-byte identical', function () {
    X.setValue(5069);
    var serialised = X.getSerialized();
    var slots = [];
    var beads = D.querySelectorAll('.bead');
    for (var i = 0; i < beads.length; i++) {
      slots.push(beads[i].style.getPropertyValue('--slot').trim());
    }

    X.setAnswerVisible(false);
    A.equal(X.getSerialized(), serialised, 'state unchanged after hiding');
    X.setAnswerVisible(true);
    A.equal(X.getSerialized(), serialised, 'state unchanged after showing');
    X.setAnswerVisible(false);
    X.setAnswerVisible(false);
    X.setAnswerVisible(true);
    A.equal(X.getSerialized(), serialised, 'state unchanged after repeated toggling');
    A.equal(X.getValue(), 5069, 'value unchanged');

    var after = D.querySelectorAll('.bead');
    for (var j = 0; j < after.length; j++) {
      A.equal(after[j].style.getPropertyValue('--slot').trim(), slots[j],
              'bead ' + j + ' did not move');
    }
  });

  test('beads can still be moved while the answer is hidden', function () {
    X.setValue(0);
    X.setAnswerVisible(false);
    U.tapBead(3, 'lower', 0);
    A.equal(X.getValue(), 1, 'tap registered with the answer hidden');
    U.tapBead(3, 'upper', 0);
    A.equal(X.getValue(), 6, 'upper bead adds 5 with the answer hidden');
    A.equal(D.getElementById('app').getAttribute('data-answer'), 'off', 'still hidden');
    X.setAnswerVisible(true);
    A.equal(D.getElementById('readoutValue').textContent.replace(/,/g, ''), '6',
            'revealing shows the number that was there all along');
  });
});

T.suite('UI: manual bead movement', function (test, A) {
  var U = window.__ui, D, X;

  test('setup', function () {
    return U.ready().then(function () {
      var g = U.get(); D = g.D; X = g.A;
      X.setValue(0);
      X.setAnswerVisible(true);
    });
  });

  test('tapping lower beads counts 1, 2, 3, 4', function () {
    X.setValue(0);
    var expect = [1, 2, 3, 4];
    for (var i = 0; i < 4; i++) {
      X.setValue(0);
      U.tapBead(3, 'lower', i);
      A.equal(X.getValue(), expect[i], 'tapping lower bead ' + i + ' gives ' + expect[i]);
    }
  });

  test('tapping the upper bead counts 5', function () {
    X.setValue(0);
    U.tapBead(3, 'upper', 0);
    A.equal(X.getValue(), 5, 'upper bead is worth five');
    U.tapBead(3, 'upper', 0);
    A.equal(X.getValue(), 0, 'tapping again releases it');
  });

  test('every digit 0-9 can be built by tapping', function () {
    var recipes = [
      [0, []], [1, [['lower', 0]]], [2, [['lower', 1]]], [3, [['lower', 2]]],
      [4, [['lower', 3]]], [5, [['upper', 0]]], [6, [['upper', 0], ['lower', 0]]],
      [7, [['upper', 0], ['lower', 1]]], [8, [['upper', 0], ['lower', 2]]],
      [9, [['upper', 0], ['lower', 3]]]
    ];
    for (var i = 0; i < recipes.length; i++) {
      X.setValue(0);
      var steps = recipes[i][1];
      for (var s = 0; s < steps.length; s++) { U.tapBead(3, steps[s][0], steps[s][1]); }
      A.equal(X.getValue(), recipes[i][0], 'built digit ' + recipes[i][0]);
    }
  });

  test('each rod carries its own place value', function () {
    X.setValue(0);
    U.tapBead(3, 'lower', 0);      /* units */
    U.tapBead(2, 'lower', 0);      /* tens */
    U.tapBead(1, 'lower', 0);      /* hundreds */
    A.equal(X.getValue(), 111, 'one on each of the last three rods');
    X.setValue(0);
    U.tapBead(0, 'upper', 0);      /* leftmost of 7 rods = thousands */
    A.equal(X.getValue(), 5000, 'upper bead on the thousands rod');
  });

  test('dragging a bead up activates it, dragging down releases it', function () {
    X.setValue(0);
    var beadH = X.getLayout().beadH;
    U.dragBead(3, 'lower', 1, -beadH * 1.2);
    A.equal(X.getValue(), 2, 'dragging the second bead up gives 2');
    U.dragBead(3, 'lower', 1, beadH * 1.2);
    A.equal(X.getValue(), 1, 'dragging it back down leaves the first bead up');
    U.dragBead(3, 'upper', 0, beadH * 1.2);
    A.equal(X.getValue(), 6, 'dragging the upper bead down adds five');
  });

  test('a small movement is forgiven and treated as a tap', function () {
    /* Demanding a perfectly still finger on a phone is unusable, so any
       movement under the tap threshold still counts as a tap. */
    X.setValue(3);
    U.dragBead(3, 'lower', 3, -2);
    A.equal(X.getValue(), 4, 'a 2px wobble still registers as a tap');
  });

  test('a half-hearted drag between the thresholds does nothing', function () {
    var beadH = X.getLayout().beadH;
    var travel = Math.max(9, beadH * 0.3) + 1.5;   /* past tap, short of drag */
    A.ok(travel < beadH * 0.42, 'the test travel really is below the drag threshold');
    X.setValue(3);
    U.dragBead(3, 'lower', 3, -travel);
    A.equal(X.getValue(), 3, 'bead did not reach the beam, so nothing changed');
  });

  test('rapid repeated tapping never corrupts the board', function () {
    X.setValue(0);
    for (var n = 0; n < 200; n++) {
      var upper = (n % 3 === 0);
      U.tapBead(3, upper ? 'upper' : 'lower', upper ? 0 : (n % 4));
      var v = X.getValue();
      A.ok(v >= 0 && v <= 9999, 'value stays in range at step ' + n);
      A.equal(v, X.core.rodsValue(X.core.deserialize(X.getSerialized())),
              'beads and value agree');
    }
  });
});

T.suite('UI: undo, redo and clear', function (test, A) {
  var U = window.__ui, D, X;

  test('setup', function () {
    return U.ready().then(function () {
      var g = U.get(); D = g.D; X = g.A;
      X.setValue(0);
    });
  });

  test('undo and redo restore the real bead configuration', function () {
    X.setValue(0);
    U.tapBead(3, 'lower', 0);     /* 1 */
    U.tapBead(2, 'lower', 1);     /* 21 */
    U.tapBead(3, 'upper', 0);     /* 26 */
    A.equal(X.getValue(), 26, 'built 26 by hand');

    X.undo();
    A.equal(X.getValue(), 21, 'undo once');
    X.undo();
    A.equal(X.getValue(), 1, 'undo twice');
    X.undo();
    A.equal(X.getValue(), 0, 'undo three times');

    X.redo();
    A.equal(X.getValue(), 1, 'redo once');
    X.redo();
    A.equal(X.getValue(), 21, 'redo twice');
    X.redo();
    A.equal(X.getValue(), 26, 'redo three times');

    /* The beads themselves, not just the number, must have moved back. */
    var upper = D.querySelector('.bead[data-rod="3"][data-deck="upper"]');
    A.equal(upper.style.getPropertyValue('--slot').trim(), '1', 'units upper bead restored');
    A.equal(X.getSerialized(), '0026000', 'serialised board restored');
  });

  test('undo also reverses Set Number', function () {
    X.setValue(0);
    X.setValue(472);
    X.setValue(1234);
    A.equal(X.getValue(), 1234, 'latest value');
    X.undo();
    A.equal(X.getValue(), 472, 'back to 472');
    X.undo();
    A.equal(X.getValue(), 0, 'back to zero');
    X.redo();
    A.equal(X.getValue(), 472, 'forward to 472');
  });

  test('a new change clears the redo stack', function () {
    X.setValue(0);
    X.setValue(100);
    X.undo();
    A.ok(X.historyDepth().future > 0, 'redo available after undo');
    X.setValue(55);
    A.equal(X.historyDepth().future, 0, 'redo cleared by the new change');
  });

  test('undo and redo buttons enable and disable correctly', function () {
    X.setValue(0);
    while (X.historyDepth().past > 0) { X.undo(); }
    A.equal(D.getElementById('btnUndo').disabled, true, 'undo disabled at the start');
    X.setValue(7);
    A.equal(D.getElementById('btnUndo').disabled, false, 'undo enabled after a change');
    A.equal(D.getElementById('btnRedo').disabled, true, 'redo disabled until an undo');
    X.undo();
    A.equal(D.getElementById('btnRedo').disabled, false, 'redo enabled after an undo');
  });

  test('clear resets every rod to zero', function () {
    X.setValue(9999);
    A.equal(D.querySelectorAll('.bead.is-active').length, 4 * 5, 'every counting rod full at 9999');
    X.clearAll();
    A.equal(X.getValue(), 0, 'value is zero');
    A.equal(X.getSerialized(), '0000000', 'every rod reads zero');
    A.equal(D.querySelectorAll('.bead.is-active').length, 0, 'no bead left active');
    X.undo();
    A.equal(X.getValue(), 9999, 'clear can be undone');
  });
});

T.suite('UI: settings, rods and persistence', function (test, A) {
  var U = window.__ui, W, D, X, C;

  test('setup', function () {
    return U.ready().then(function () {
      var g = U.get(); W = g.W; D = g.D; X = g.A; C = X.core;
    });
  });

  test('changing the rod count rebuilds the board and keeps the units rod', function () {
    X.setRodCount(7);
    X.setValue(472);
    X.setRodCount(13);
    A.equal(D.querySelectorAll('.rod').length, 13, '13 rods on screen');
    A.equal(D.querySelectorAll('.bead').length, 13 * 5, '65 beads');
    A.equal(X.getValue(), 472, 'value preserved');
    A.equal(X.getSerialized(), '0000472000000', '472 sits left of the centre unit rod');

    X.setRodCount(3);
    A.equal(D.querySelectorAll('.rod').length, 3, '3 rods on screen');
    A.equal(X.getValue(), 99, 'clamped to what three rods can hold');

    X.setValue(99);
    X.setRodCount(7);
    A.equal(X.getValue(), 99, 'value kept when growing again');
  });

  test('rod count is clamped to the supported range', function () {
    X.setRodCount(99);
    A.equal(X.getSettings().rods, 13, 'clamped to 13');
    X.setRodCount(1);
    A.equal(X.getSettings().rods, 3, 'clamped to 3');
    X.setRodCount(7);
  });

  test('place labels follow the rod count', function () {
    X.setRodCount(7);
    var places = D.querySelectorAll('.rodlabel__place');
    A.equal(places.length, 7, 'one label per rod');
    A.equal(places[3].textContent, '1', 'the centre rod is units');
    A.equal(places[2].textContent, '10', 'tens to its left');
    A.equal(places[0].textContent, '1K', 'leftmost of seven is thousands');
    A.equal(places[4].textContent, '', 'rods right of units carry no place');
    A.equal(places[6].textContent, '', 'including the last one');
  });

  test('settings are written to localStorage and read back', function () {
    A.equal(X.storageWorks(), true, 'this browser allows local storage');
    X.setRodCount(9);
    var raw = W.localStorage.getItem('rainbow-abacus.settings.v1');
    A.ok(!!raw, 'something was stored');
    var saved = JSON.parse(raw);
    A.equal(saved.rods, 9, 'rod count persisted');
    A.ok(saved.theme !== undefined, 'theme persisted');
    A.ok(saved.animMs !== undefined, 'animation speed persisted');
    X.setRodCount(7);
  });

  test('a stored setting is applied on the next load', function () {
    /* Write a setting, reload the frame, and confirm it comes back. */
    W.localStorage.setItem('rainbow-abacus.settings.v1',
      JSON.stringify({ rods: 11, theme: 'columns', beadScale: 0.8, leadingZeros: true }));
    var frame = document.getElementById('appframe');
    return new Promise(function (resolve) {
      frame.addEventListener('load', function onLoad() {
        frame.removeEventListener('load', onLoad);
        setTimeout(resolve, 150);
      });
      frame.contentWindow.location.reload();
    }).then(function () {
      return U.ready();   /* the reload replaced the window object */
    }).then(function () {
      var g = U.get();
      var s = g.W.__abacus.getSettings();
      A.equal(s.rods, 11, 'rod count restored after reload');
      A.equal(s.theme, 'columns', 'theme restored after reload');
      A.equal(s.beadScale, 0.8, 'bead size restored after reload');
      A.equal(s.leadingZeros, true, 'leading zeros restored after reload');
      A.equal(g.D.querySelectorAll('.rod').length, 11, 'board rebuilt with 11 rods');
      g.W.localStorage.removeItem('rainbow-abacus.settings.v1');
    });
  });
});

T.suite('UI: presentation mode and practice', function (test, A) {
  var U = window.__ui, D, X;

  test('setup', function () {
    return U.ready().then(function () {
      var g = U.get(); D = g.D; X = g.A;
      X.setRodCount(7);
      X.setValue(0);
      X.setAnswerVisible(true);
    });
  });

  test('presentation mode hides the chrome and enlarges the board', function () {
    var appEl = D.getElementById('app');
    var before = D.getElementById('frame').getBoundingClientRect();
    X.setMode('present');
    A.equal(appEl.getAttribute('data-mode'), 'present', 'mode flag set');
    A.equal(D.getElementById('toolbar').getBoundingClientRect().height, 0, 'toolbar hidden');
    A.equal(D.querySelector('.topbar').getBoundingClientRect().height, 0, 'top bar hidden');
    return U.raf(8).then(function () {
      var after = D.getElementById('frame').getBoundingClientRect();
      A.ok(after.height >= before.height, 'board is at least as tall as before (' +
           before.height.toFixed(0) + ' -> ' + after.height.toFixed(0) + ')');
      A.ok(D.getElementById('btnPresentMenu').getBoundingClientRect().height > 0,
           'a way out is still on screen');
    });
  });

  test('the exit control is reachable and does not cover the rods', function () {
    var fab = D.getElementById('btnPresentMenu').getBoundingClientRect();
    var frameBox = D.getElementById('frame').getBoundingClientRect();
    A.ok(fab.width >= 40 && fab.height >= 40, 'the button is a comfortable touch size');
    var overlapsRods = !(fab.right < frameBox.left || fab.left > frameBox.right ||
                         fab.bottom < frameBox.top || fab.top > frameBox.bottom);
    A.equal(overlapsRods, false, 'the control sits clear of the board');
  });

  test('beads still work in presentation mode, then it exits cleanly', function () {
    X.setValue(0);
    U.tapBead(3, 'lower', 2);
    A.equal(X.getValue(), 3, 'beads respond in presentation mode');
    X.setMode('teach');
    A.equal(D.getElementById('app').getAttribute('data-mode'), 'teach', 'back to teaching mode');
    return U.raf(6).then(function () {
      A.ok(D.getElementById('toolbar').getBoundingClientRect().height > 0, 'toolbar is back');
    });
  });

  test('practice mode sets a hidden target and recognises a match', function () {
    X.startPractice(42, 42, true);
    A.equal(X.practice.on, true, 'practice is running');
    A.equal(X.practice.target, 42, 'target taken from the range');
    A.equal(X.getValue(), 0, 'board is cleared for the student');
    A.ok(D.getElementById('practiceStrip').getBoundingClientRect().height > 0,
         'the target strip is visible');

    U.tapBead(2, 'lower', 3);        /* tens = 4 */
    U.tapBead(3, 'lower', 1);        /* units = 2 */
    A.equal(X.getValue(), 42, 'student built 42');
    A.equal(D.getElementById('practiceState').textContent, 'Correct', 'match is recognised');
    A.ok(D.getElementById('practiceState').classList.contains('is-ok'), 'shown as correct');

    U.tapBead(3, 'lower', 1);        /* break it again */
    A.equal(D.getElementById('practiceState').textContent, 'Keep going', 'no longer correct');

    X.stopPractice();
    A.equal(X.practice.on, false, 'practice stopped');
    A.equal(D.getElementById('practiceStrip').getBoundingClientRect().height, 0, 'strip hidden');
  });
});

T.suite('UI: offline and touch safety', function (test, A) {
  var U = window.__ui, W, D;

  test('setup', function () {
    return U.ready().then(function () { var g = U.get(); W = g.W; D = g.D; });
  });

  test('the page requests nothing over the network', function () {
    var entries = W.performance.getEntriesByType('resource');
    var external = [];
    for (var i = 0; i < entries.length; i++) {
      if (/^https?:/i.test(entries[i].name)) { external.push(entries[i].name); }
    }
    A.equal(external.length, 0, 'no http(s) requests were made: ' + external.join(', '));
  });

  test('the markup references no external host', function () {
    var html = D.documentElement.outerHTML;
    var hits = html.match(/(?:src|href)\s*=\s*["']https?:\/\/[^"']+/gi) || [];
    A.equal(hits.length, 0, 'no absolute http(s) asset URLs: ' + hits.join(', '));
    A.equal(/@import/.test(html), false, 'no CSS @import');
  });

  test('the board blocks page scrolling during touch', function () {
    var frameEl = D.getElementById('frame');
    A.equal(W.getComputedStyle(frameEl).touchAction, 'none', 'frame sets touch-action:none');
    A.equal(W.getComputedStyle(D.getElementById('rods')).touchAction, 'none',
            'rods set touch-action:none');
    A.equal(W.getComputedStyle(D.body).overscrollBehaviorY, 'none',
            'no pull-to-refresh bounce');
  });

  test('the document never scrolls', function () {
    A.equal(D.documentElement.scrollWidth, D.documentElement.clientWidth, 'no sideways scroll');
    A.ok(D.body.scrollHeight <= D.documentElement.clientHeight + 1, 'no vertical scroll');
  });

  test('touch targets are large enough to hit', function () {
    var btns = D.querySelectorAll('.toolbar .btn');
    for (var i = 0; i < btns.length; i++) {
      var r = btns[i].getBoundingClientRect();
      A.ok(r.height >= 40, 'control "' + btns[i].textContent.trim() + '" is ' +
           r.height.toFixed(0) + 'px tall');
    }
    var beads = D.querySelectorAll('.bead');
    var b = beads[0].getBoundingClientRect();
    A.ok(b.height >= 18 && b.width >= 28, 'beads are a usable size (' +
         b.width.toFixed(0) + 'x' + b.height.toFixed(0) + ')');
  });
});

T.suite('UI: landscape layout', function (test, A) {
  var U = window.__ui, W, D, X;
  var frameEl = document.getElementById('appframe');

  function resizeFrame(w, h) {
    frameEl.style.width = w + 'px';
    frameEl.style.height = h + 'px';
    /* A media-query change plus two observer rounds need a moment to settle. */
    return U.raf(12);
  }

  test('setup', function () {
    /* Start from stored defaults so earlier suites cannot affect sizing. */
    return U.reload(null).then(function () {
      var g = U.get(); W = g.W; D = g.D; X = g.A;
      X.setValue(472);
      return resizeFrame(915, 412);
    });
  });

  test('the board still fits a short wide screen', function () {
    var vw = D.documentElement.clientWidth;
    var vh = D.documentElement.clientHeight;
    A.equal(vw, 915, 'frame really is landscape');
    var r = D.getElementById('frame').getBoundingClientRect();
    A.ok(r.right <= vw + 0.5, 'board fits the width (' + r.right.toFixed(0) + ')');
    A.ok(r.bottom <= vh + 0.5, 'board fits the height (' + r.bottom.toFixed(0) + ')');
    A.ok(r.width > vw * 0.5, 'board uses most of the width (' + r.width.toFixed(0) + ')');
  });

  test('every control is fully on screen in the side rail', function () {
    var vw = D.documentElement.clientWidth;
    var vh = D.documentElement.clientHeight;
    var btns = D.querySelectorAll('.toolbar .btn');
    A.equal(btns.length, 10, 'all ten controls present');
    for (var i = 0; i < btns.length; i++) {
      var r = btns[i].getBoundingClientRect();
      var name = btns[i].textContent.trim();
      A.ok(r.bottom <= vh + 0.5, 'control "' + name + '" bottom ' +
           r.bottom.toFixed(0) + ' within ' + vh);
      A.ok(r.right <= vw + 0.5, 'control "' + name + '" right ' +
           r.right.toFixed(0) + ' within ' + vw);
      A.ok(r.height >= 38, 'control "' + name + '" is tappable');
    }
  });

  test('the rail does not overlap the board', function () {
    var board = D.getElementById('frame').getBoundingClientRect();
    var rail = D.getElementById('toolbar').getBoundingClientRect();
    A.ok(board.right <= rail.left + 0.5, 'board ends before the rail begins');
  });

  test('presentation mode in landscape gives the board the whole screen', function () {
    X.setMode('present');
    return U.raf(12).then(function () {
      var vh = D.documentElement.clientHeight;
      var r = D.getElementById('frame').getBoundingClientRect();
      A.ok(r.height > vh * 0.7, 'board takes most of the height (' +
           r.height.toFixed(0) + ' of ' + vh + ')');
      A.ok(r.bottom <= vh + 0.5, 'still fits');
      X.setMode('teach');
    });
  });

  test('back to portrait without damage', function () {
    return resizeFrame(412, 860).then(function () {
      var vw = D.documentElement.clientWidth;
      var r = D.getElementById('frame').getBoundingClientRect();
      A.ok(r.right <= vw + 0.5, 'board refits portrait');
      A.equal(X.getValue(), 472, 'value survived both rotations');
    });
  });
});
T.suite('UI: the answer is readable in presentation mode', function (test, A) {
  var U = window.__ui, W, D, X;
  var frameEl = document.getElementById('appframe');

  test('setup', function () {
    return U.reload(null).then(function () {
      var g = U.get(); W = g.W; D = g.D; X = g.A;
      X.setValue(9999);
      X.setAnswerVisible(true);
      frameEl.style.width = '915px';
      frameEl.style.height = '412px';
      return U.raf(12);
    });
  });

  test('the value is on screen and legible in landscape presentation', function () {
    X.setMode('present');
    return U.raf(12).then(function () {
      var el = D.getElementById('readoutValue');
      var r = el.getBoundingClientRect();
      var cs = W.getComputedStyle(el);
      var vw = D.documentElement.clientWidth;
      var vh = D.documentElement.clientHeight;
      A.ok(r.width > 0 && r.height > 0,
           'readout has a size (' + r.width.toFixed(0) + 'x' + r.height.toFixed(0) +
           ' at ' + r.left.toFixed(0) + ',' + r.top.toFixed(0) + ')');
      A.ok(r.left >= 0 && r.top >= 0 && r.right <= vw && r.bottom <= vh,
           'readout is inside the viewport (' + r.left.toFixed(0) + ',' + r.top.toFixed(0) +
           ' to ' + r.right.toFixed(0) + ',' + r.bottom.toFixed(0) + ' in ' + vw + 'x' + vh + ')');
      A.ok(r.top < vh * 0.35, 'the value sits near the top where students can see it (y=' +
           r.top.toFixed(0) + ')');
      A.ok(parseFloat(cs.fontSize) >= 22,
           'readout is large enough to read from the back of a room (' + cs.fontSize + ')');
      A.equal(cs.visibility, 'visible', 'readout is visible');
      A.ok(parseFloat(cs.opacity) > 0.9, 'readout is opaque');
      A.equal(el.textContent.replace(/,/g, ''), '9999', 'it shows the right number');
    });
  });

  function assertNoOverlap(label) {
    var rv = D.getElementById('readoutValue').getBoundingClientRect();
    var fr = D.getElementById('frame').getBoundingClientRect();
    var clear = (rv.right <= fr.left + 0.5) || (rv.left >= fr.right - 0.5) ||
                (rv.bottom <= fr.top + 0.5) || (rv.top >= fr.bottom - 0.5);
    A.equal(clear, true, label + ': value sits clear of the board (value ' +
            rv.left.toFixed(0) + ',' + rv.top.toFixed(0) + '-' + rv.right.toFixed(0) + ',' +
            rv.bottom.toFixed(0) + '; board ' + fr.left.toFixed(0) + ',' + fr.top.toFixed(0) +
            '-' + fr.right.toFixed(0) + ',' + fr.bottom.toFixed(0) + ')');
  }

  test('the board never covers the value, in either landscape mode', function () {
    assertNoOverlap('present, 7 rods');
    X.setMode('teach');
    return U.raf(12).then(function () {
      assertNoOverlap('teach, 7 rods');
      X.setRodCount(13);
      X.setValue(9999999);
      return U.raf(12);
    }).then(function () {
      assertNoOverlap('teach, 13 rods');
      X.setMode('present');
      return U.raf(12);
    }).then(function () {
      assertNoOverlap('present, 13 rods');
      X.setRodCount(7);
      return U.raf(12);
    });
  });

  test('hiding the answer in presentation mode removes the number only', function () {
    var before = X.getSerialized();
    X.setAnswerVisible(false);
    return U.raf(4).then(function () {
      A.equal(D.getElementById('readoutValue').getBoundingClientRect().height, 0,
              'number gone');
      A.equal(X.getSerialized(), before, 'beads untouched');
      A.ok(D.getElementById('readoutHidden').getBoundingClientRect().height > 0,
           'a placeholder shows that an answer exists');
      X.setAnswerVisible(true);
      X.setMode('teach');
      frameEl.style.width = '412px';
      frameEl.style.height = '860px';
    });
  });
});

T.suite('UI: rod label strip alignment', function (test, A) {
  var U = window.__ui, D, X;

  test('setup', function () {
    return U.reload(null).then(function () {
      var g = U.get(); D = g.D; X = g.A;
      return U.raf(6);
    });
  });

  function placeTops() {
    var els = D.querySelectorAll('.rodlabel__place');
    var tops = [];
    for (var i = 0; i < els.length; i++) { tops.push(els[i].getBoundingClientRect().top); }
    return tops;
  }

  test('place labels line up even when leading rods show no digit', function () {
    X.setValue(472);          /* leaves four leading rods blank */
    return U.raf(4).then(function () {
      var tops = placeTops();
      A.equal(tops.length, 7, 'seven place labels');
      var min = Math.min.apply(null, tops);
      var max = Math.max.apply(null, tops);
      A.ok(max - min <= 1.5,
           'all place labels share a baseline (spread ' + (max - min).toFixed(2) + 'px)');
    });
  });

  test('they stay lined up at 13 rods and with leading zeros on', function () {
    X.setRodCount(13);
    X.setValue(9876543210);
    return U.raf(6).then(function () {
      var tops = placeTops();
      A.equal(tops.length, 13, 'thirteen place labels');
      var spread = Math.max.apply(null, tops) - Math.min.apply(null, tops);
      A.ok(spread <= 1.5, '13-rod labels share a baseline (spread ' + spread.toFixed(2) + 'px)');

      var s = X.getSettings();
      s.leadingZeros = true;
      X.setValue(472);
      return U.raf(4);
    }).then(function () {
      var spread2 = Math.max.apply(null, placeTops()) - Math.min.apply(null, placeTops());
      A.ok(spread2 <= 1.5, 'still aligned with leading zeros shown');
      X.setRodCount(7);
    });
  });

  test('the digit strip never spills past the board', function () {
    X.setValue(472);
    return U.raf(4).then(function () {
      var strip = D.getElementById('rodLabels').getBoundingClientRect();
      var board = D.getElementById('frame').getBoundingClientRect();
      A.ok(strip.width <= board.width + 1,
           'strip (' + strip.width.toFixed(0) + ') is no wider than the board (' +
           board.width.toFixed(0) + ')');
      A.ok(strip.left >= board.left - 1 && strip.right <= board.right + 1,
           'strip is aligned under the rods');
    });
  });
});

T.suite('UI: bead colouring and shape', function (test, A) {
  var U = window.__ui, W, D, X, C;

  test('setup', function () {
    return U.reload(null).then(function () {
      var g = U.get(); W = g.W; D = g.D; X = g.A; C = X.core;
      return U.raf(4);
    });
  });

  function fillOf(rod, deck, index) {
    var bead = D.querySelector('.bead[data-rod="' + rod + '"][data-deck="' + deck +
                               '"][data-index="' + index + '"]');
    if (!bead) { throw new Error('no bead ' + rod + '/' + deck + '/' + index); }
    return bead.querySelector('use').getAttribute('fill');
  }

  test('the default board colours by row, like the reference abacus', function () {
    A.equal(X.getSettings().theme, 'rainbow', 'default theme');
    A.equal(C.isRowTheme('rainbow'), true, 'which colours by row');

    /* Every rod shows the same colour at the same height. */
    for (var r = 1; r < 7; r++) {
      A.equal(fillOf(r, 'upper', 0), fillOf(0, 'upper', 0), 'rod ' + r + ' upper matches rod 0');
      for (var b = 0; b < 4; b++) {
        A.equal(fillOf(r, 'lower', b), fillOf(0, 'lower', b),
                'rod ' + r + ' lower bead ' + b + ' matches rod 0');
      }
    }

    /* And the five rows are five different colours. */
    var fills = [fillOf(0, 'upper', 0), fillOf(0, 'lower', 0), fillOf(0, 'lower', 1),
                 fillOf(0, 'lower', 2), fillOf(0, 'lower', 3)];
    var seen = {};
    for (var i = 0; i < fills.length; i++) {
      A.ok(!seen[fills[i]], 'row ' + i + ' has its own colour (' + fills[i] + ')');
      seen[fills[i]] = true;
    }
  });

  test('every bead points at a gradient that actually exists', function () {
    var beads = D.querySelectorAll('.bead use[fill^="url("]');
    A.ok(beads.length >= 35, 'beads have gradient fills');
    var missing = [];
    for (var i = 0; i < beads.length; i++) {
      var ref = beads[i].getAttribute('fill');
      var id = ref.replace(/^url\(#/, '').replace(/\)$/, '');
      if (!D.getElementById(id)) { missing.push(id); }
    }
    A.equal(missing.length, 0, 'no dangling gradient references: ' + missing.join(', '));
  });

  test('switching to a column theme recolours by rod instead', function () {
    var s = X.getSettings();
    s.theme = 'columns';
    X.setRodCount(7);
    return U.reload({ rods: 7, theme: 'columns' }).then(function () {
      var g = U.get(); W = g.W; D = g.D; X = g.A; C = g.A.core;
      return U.raf(4);
    }).then(function () {
      A.equal(X.getSettings().theme, 'columns', 'column theme active');
      /* Within one rod every bead is the same colour ... */
      for (var b = 0; b < 4; b++) {
        A.equal(fillOf(3, 'lower', b), fillOf(3, 'upper', 0),
                'rod 3 bead ' + b + ' shares the rod colour');
      }
      /* ... and neighbouring rods differ. */
      A.ok(fillOf(3, 'upper', 0) !== fillOf(4, 'upper', 0), 'adjacent rods differ');
      var missing = 0;
      var uses = D.querySelectorAll('.bead use[fill^="url("]');
      for (var i = 0; i < uses.length; i++) {
        var id = uses[i].getAttribute('fill').replace(/^url\(#/, '').replace(/\)$/, '');
        if (!D.getElementById(id)) { missing++; }
      }
      A.equal(missing, 0, 'column theme gradients all resolve too');
      return U.reload(null);
    });
  });

  test('the bead outline is the faceted bicone, not the old lens', function () {
    var g = U.get(); D = g.D;
    var body = D.getElementById('beadBody');
    A.ok(!!body, 'bead geometry is defined');
    var d = body.getAttribute('d');
    A.equal(/[CQ]/.test(d), false, 'the silhouette is straight edged, no curves');
    A.ok(d.indexOf('H69') >= 0, 'it has a flat top where the rod passes through');
    A.ok(d.indexOf('V35') >= 0 || d.indexOf('L98 35') >= 0, 'it has an equator ridge');
  });
});
