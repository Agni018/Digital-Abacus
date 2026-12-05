/* Tiny zero-dependency assertion runner. Results are written into the DOM so a
   headless Chrome `--dump-dom` run can read them back. */
(function (root) {
  'use strict';
  var suites = [];
  var current = null;

  function suite(name, fn) { suites.push({ name: name, fn: fn }); }

  function fail(msg) { throw new Error(msg); }

  var assert = {
    ok: function (v, msg) { if (!v) { fail((msg || 'expected truthy') + ' (got ' + v + ')'); } },
    equal: function (a, b, msg) {
      if (a !== b) { fail((msg || 'equal') + ': expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a)); }
    },
    deep: function (a, b, msg) {
      var x = JSON.stringify(a), y = JSON.stringify(b);
      if (x !== y) { fail((msg || 'deepEqual') + ': expected ' + y + ', got ' + x); }
    },
    close: function (a, b, tol, msg) {
      if (Math.abs(a - b) > (tol || 0.001)) { fail((msg || 'close') + ': expected ~' + b + ', got ' + a); }
    },
    throws: function (fn, msg) {
      var threw = false;
      try { fn(); } catch (e) { threw = true; }
      if (!threw) { fail((msg || 'expected throw')); }
    }
  };

  function test(name, fn) { current.tests.push({ name: name, fn: fn }); }

  function run(done) {
    var results = [];
    var pass = 0, failn = 0;
    var queue = suites.slice();

    function next() {
      if (!queue.length) { return finish(); }
      var s = queue.shift();
      current = { name: s.name, tests: [] };
      var maybePromise;
      try { maybePromise = s.fn(test, assert); }
      catch (e) {
        results.push({ suite: s.name, name: '(suite setup)', ok: false, err: e.message });
        failn++;
        return next();
      }
      var tests = current.tests.slice();
      function runTests() {
        var i = 0;
        function step() {
          if (i >= tests.length) { return next(); }
          var t = tests[i++];
          var r;
          try { r = t.fn(assert); }
          catch (e) {
            results.push({ suite: s.name, name: t.name, ok: false, err: e.message });
            failn++;
            return step();
          }
          if (r && typeof r.then === 'function') {
            /* Guard against a test that never settles, so the suite always
               reports instead of hanging the whole run. */
            var guard = new Promise(function (_, rej) {
              setTimeout(function () { rej(new Error('timed out after 8s')); }, 8000);
            });
            return Promise.race([r, guard]).then(function () {
              results.push({ suite: s.name, name: t.name, ok: true }); pass++; step();
            }, function (e) {
              results.push({ suite: s.name, name: t.name, ok: false, err: (e && e.message) || String(e) });
              failn++; step();
            });
          }
          results.push({ suite: s.name, name: t.name, ok: true }); pass++;
          step();
        }
        step();
      }
      if (maybePromise && typeof maybePromise.then === 'function') {
        return maybePromise.then(runTests, function (e) {
          results.push({ suite: s.name, name: '(suite setup)', ok: false, err: (e && e.message) || String(e) });
          failn++; next();
        });
      }
      runTests();
    }

    function finish() {
      var lines = [];
      var lastSuite = null;
      for (var i = 0; i < results.length; i++) {
        var r = results[i];
        if (r.suite !== lastSuite) { lines.push(''); lines.push('## ' + r.suite); lastSuite = r.suite; }
        lines.push((r.ok ? '  PASS  ' : '  FAIL  ') + r.name + (r.ok ? '' : '\n          -> ' + r.err));
      }
      lines.push('');
      lines.push('========================================');
      lines.push('TOTAL ' + (pass + failn) + '   PASS ' + pass + '   FAIL ' + failn);
      lines.push(failn === 0 ? 'RESULT: ALL TESTS PASSED' : 'RESULT: FAILURES PRESENT');
      var out = document.getElementById('out');
      if (out) { out.textContent = lines.join('\n'); }
      document.title = failn === 0 ? 'TESTS-PASSED-' + pass : 'TESTS-FAILED-' + failn;
      if (done) { done(failn); }
    }

    next();
  }

  root.T = { suite: suite, run: run };
})(window);
