/* Verifies the built single-file distributable: that it boots, that it is
   genuinely self-contained, and that the core teaching features still work
   after inlining. */
T.suite('Build: the single distributable file', function (test, A) {
  var frame = document.getElementById('distframe');
  var W, D, X;

  test('dist/RainbowAbacus.html boots on its own', function () {
    return new Promise(function (resolve, reject) {
      var tries = 0;
      (function poll() {
        try {
          W = frame.contentWindow;
          D = frame.contentDocument;
          if (W && W.__abacus && D.querySelectorAll('.bead').length) {
            X = W.__abacus;
            return resolve();
          }
        } catch (e) { /* still loading */ }
        if (++tries > 120) { return reject(new Error('built file never booted')); }
        setTimeout(poll, 50);
      })();
    }).then(function () {
      A.equal(D.querySelectorAll('.bead').length, 35, 'board built from the single file');
      A.equal(X.getValue(), 0, 'starts at zero');
    });
  });

  test('it loads no external files at all', function () {
    var res = W.performance.getEntriesByType('resource');
    var names = [];
    for (var i = 0; i < res.length; i++) { names.push(res[i].name); }
    A.equal(names.length, 0,
            'a self-contained file requests nothing: ' + names.join(', '));
  });

  test('its markup has no stylesheet, script or asset links', function () {
    A.equal(D.querySelectorAll('link[rel="stylesheet"]').length, 0, 'no external stylesheet');
    A.equal(D.querySelectorAll('script[src]').length, 0, 'no external script');
    A.equal(D.querySelectorAll('link[rel="manifest"]').length, 0,
            'the single file does not point at a manifest it cannot reach');
    var imgs = D.querySelectorAll('img, image, use[href^="http"]');
    A.equal(imgs.length, 0, 'no bitmap or remote vector assets');
    var html = D.documentElement.outerHTML;
    A.equal(/(?:src|href)\s*=\s*["']https?:/i.test(html), false, 'no absolute http(s) URLs');
    A.equal(/@import/.test(html), false, 'no CSS @import');
    A.equal(/fonts\.googleapis|cdn\./i.test(html), false, 'no hosted fonts or CDNs');
  });

  test('it does not try to register a service worker from a local file', function () {
    var html = D.documentElement.outerHTML;
    A.equal(/serviceWorker\s*\.\s*register/.test(html), false,
            'service worker registration is stripped from the single file build');
  });

  test('Set Number still works end to end after inlining', function () {
    X.setValue(472);
    A.equal(X.getValue(), 472, 'value set');
    A.equal(X.getSerialized(), '0472000', 'beads arranged left of the centre unit rod');
    A.equal(D.getElementById('readoutValue').textContent.replace(/,/g, ''), '472',
            'readout agrees');

    X.openSetNumber();
    var keys = '305';
    for (var i = 0; i < keys.length; i++) {
      D.querySelector('.key[data-key="' + keys.charAt(i) + '"]').click();
    }
    D.getElementById('snApply').click();
    A.equal(X.getValue(), 305, 'keypad entry works in the built file');
  });

  test('bead taps, hiding and undo all work in the built file', function () {
    X.setValue(0);
    var unit = X.core.unitRodIndex(7);
    var bead = D.querySelector('.bead[data-rod="' + unit + '"][data-deck="upper"]');
    var r = bead.getBoundingClientRect();
    var mk = function (type) {
      return new W.PointerEvent(type, {
        pointerId: 1, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true,
        clientX: r.left + r.width / 2, clientY: r.top + r.height / 2
      });
    };
    bead.dispatchEvent(mk('pointerdown'));
    bead.dispatchEvent(mk('pointerup'));
    A.equal(X.getValue(), 5, 'tapping the upper bead gives 5');

    X.setAnswerVisible(false);
    A.equal(X.getValue(), 5, 'hiding does not change the value');
    A.equal(D.getElementById('app').getAttribute('data-answer'), 'off', 'answer hidden');
    X.setAnswerVisible(true);

    X.undo();
    A.equal(X.getValue(), 0, 'undo works');
    X.redo();
    A.equal(X.getValue(), 5, 'redo works');
  });

  test('settings persist from the built file too', function () {
    A.equal(X.storageWorks(), true, 'local storage is available to the built file');
    X.setRodCount(9);
    var raw = W.localStorage.getItem('rainbow-abacus.settings.v1');
    A.ok(!!raw && JSON.parse(raw).rods === 9, 'rod count stored');
    X.setRodCount(7);
  });
});
