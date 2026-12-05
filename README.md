# Rainbow Abacus

An interactive rainbow abacus for teaching on an Android phone. It runs entirely
on the phone: **no server, no internet, no account, no app store**.

The whole application is one HTML file. Copy it to your phone, open it, teach.

![The abacus in landscape](shots/p2-landscape.png)

---

## 1. Get it onto your phone (the short version)

1. Take the file **`dist/RainbowAbacus.html`** (about 100 KB).
2. Get it onto the phone by whatever is easiest — USB cable, email it to
   yourself, send it to yourself on WhatsApp, drop it in Google Drive, or copy
   it to the SD card.
3. On the phone, open **Files** (or My Files / your file manager), find
   `RainbowAbacus.html`, tap it, and choose **Chrome** when asked what to open
   it with.
4. In Chrome, open the **⋮** menu and tap **Add to Home screen**. You now have
   an icon that opens the abacus directly.

That is the whole installation. A computer is only needed to copy the file
across the first time, and the internet is only needed if you choose to email
or message the file to yourself.

> If tapping the file does nothing, type the path into Chrome's address bar
> instead, for example `file:///storage/emulated/0/Download/RainbowAbacus.html`.
> Firefox for Android also opens local files reliably.

---

## 2. Teaching with it

| What you want to do | How |
| --- | --- |
| Show a number | **Set Number** → tap the digits → **Show on abacus** |
| Ask "what number is this?" | In Set Number, switch on **Hide the answer after setting** before applying |
| Reveal the answer | **Show Answer** |
| Move beads by hand | Tap a bead, or drag it up and down |
| Start again | **Clear All** |
| Take back a move | **Undo** / **Redo** |
| Fill the screen for sharing | the **⛶** button, top right |
| Give the class a target to build | **Practice** |
| Pick a number for them | **Random** |
| Add or subtract one place at a time | **+ / −** |

### Sharing your screen

Tap **⛶** for **Presentation mode**: the toolbars disappear, the abacus grows to
fill the screen, and a single small **⋯** button in the corner holds Set Number,
Show/Hide, Undo, Redo, Clear and Exit. Nothing covers the rods.

Turn the phone **sideways**. The abacus is a wide instrument and landscape gives
it far more room. Portrait works fine, there is simply more empty space.

### How it counts

The **units rod sits in the middle of the board**, marked by a white dot on the
beam, with another dot at each end — the same marks a physical abacus carries.
Place values climb to its **left**: units, tens, hundreds, thousands. The rods
to its right still carry beads and can be pushed about freely, but they hold no
place value, show no digit and do not change the number.

The single bead **above** the beam is worth **5**. Each of the four beads
**below** it is worth **1**. A bead counts only when it is touching the beam.

```
       9 = upper bead down (5) + four lower beads up (4)
       7 = upper bead down (5) + two lower beads up (2)
       4 = four lower beads up
       0 = nothing touching the beam
```

---

## 3. Settings

Open **Settings** to change: number of rods (3–13), bead size, colour theme,
animation speed, place-value labels, per-rod digits, leading zeros, thousands
separators, bead click sound, keep-screen-awake, and landscape lock for
presentation mode.

**Colour themes come in two kinds.** Row themes (the default **Rainbow rows**,
plus Cool rows, Classic wood and High contrast) give every rod the same five
colours — one for the bead above the beam and one for each row below it — which
is how most school abacuses are made, and it lets a student see at a glance how
many beads are up. Column themes (**Rainbow columns**, Vivid, Sunset) give each
rod its own colour instead, which makes place values easy to point at.

Settings are saved on the phone and are still there the next time you open the
app. Nothing is sent anywhere.

---

## 4. Offline behaviour, stated precisely

| Question | Answer |
| --- | --- |
| Does a server have to be running? | **No.** Nothing is served. The file runs from the phone's storage. |
| Does it need the internet? | **No.** It makes zero network requests — verified, see below. |
| Does it work in airplane mode? | **Yes.** |
| Does it still work after restarting the phone? | **Yes.** It is an ordinary file; settings live in the browser's local storage for that file. |
| Is a computer needed? | Only to copy the file over the first time, and only if you don't email or message it to yourself. |
| Any account or login? | **No.** |
| Are any fonts, images or libraries downloaded? | **No.** Every bead, icon and sound is generated in the file itself. |

### What "verified" means here

These are not assumptions. `tools/verify-file.ps1` opens the built file in
Chrome **with the browser forced into offline mode**, and checks that it boots,
that `performance.getEntriesByType('resource').length` is **0**, that Set Number
works, that every digit 0–9 renders correctly, and then **closes the browser
completely**, reopens it, and confirms the settings survived.

```
PASS  App boots from file:// while offline       -> true 35
PASS  Makes no network requests at all           -> resource requests: 0
PASS  Set Number works offline                   -> 472/0000472
PASS  Every digit 0-9 renders correctly          -> all digits 0-9 correct
PASS  Settings written to local storage          -> storageWorks=true rods=11 stored=yes
PASS  Settings survived closing and reopening    -> rods=11 beadsOnScreen=55
PASS  Still fully working in the new session     -> 1234567/00001234567
```

---

## 5. The optional installable version

`dist/pwa/` is the same application packaged as an installable web app, with a
manifest, icons and a service worker. Use it only if you want a **real app icon
that opens without any browser chrome at all**.

It has to be served over HTTP or HTTPS once, because browsers refuse to install
a service worker from a `file://` page. Put the folder on any static host (a
free GitHub Pages site is plenty), open it on the phone once, and choose
**Install app**. After that it is fully offline and the host is never needed
again.

To try it locally first:

```powershell
powershell -ExecutionPolicy Bypass -File tools\build.ps1
powershell -ExecutionPolicy Bypass -File tools\serve.ps1 -Port 8787 -AnyHost
```

then open `http://<your-computer-ip>:8787/` on the phone while both are on the
same Wi-Fi. (`-AnyHost` may need an administrator PowerShell on Windows.)

### That offline claim is tested too

`tools/verify-offline.ps1` serves `dist/pwa`, waits for the service worker to
install and reports exactly what it cached, then **kills the server, confirms
the port refuses connections, switches the browser to offline mode**, and loads
the page again:

```
1. Serving dist/pwa at http://localhost:8794/index.html
2. Service worker cache -> rainbow-abacus-v1 holds 6 files:
   / /icon-192.png /icon-512.png /icon-maskable-512.png /index.html /manifest.webmanifest
   Online, worker in control -> 35 beads, value 472, controlled=true
3. Server stopped. Port 8794 refuses connections = True
   Browser also switched to offline mode
4. Offline reload -> 35 beads; value=5069 rods=0005069 title=Rainbow Abacus

RESULT: PWA OFFLINE VERIFIED
```

**Which one should you use?** The single file. It is simpler, needs no host, and
does everything the installed version does apart from hiding the browser's
address bar. Presentation mode plus fullscreen gets you most of the way there
anyway.

---

## 6. Limitations, honestly

- **Not tested on a physical Android phone.** Everything was tested in headless
  Chromium — the same engine Chrome for Android uses — at phone viewport sizes
  in both orientations, driving real pointer events. That covers the logic,
  layout, touch handling and offline behaviour, but it is not the same as a
  finger on real glass. Please try the bead feel yourself first.
- **The sound is generated, not recorded**, using the Web Audio API, so there is
  no audio file to download. Browsers only allow audio after you have tapped the
  screen once, which in practice means the very first bead tap may be silent.
  The sound has not been listened to on a device.
- **Fullscreen, landscape lock and keep-screen-awake are best effort.** They are
  attempted and silently skipped if the phone refuses. Presentation mode works
  either way. No app can reliably hide the Android navigation bar or stop
  notifications from a web page, and this one does not pretend to.
- **The address bar.** Opened as a plain file, Chrome keeps its address bar
  unless you enter fullscreen. The installable version in `dist/pwa/` removes it
  permanently if that matters to you.
- **Decimals and negative numbers are not supported**, because a physical abacus
  of this kind does not show them. Because the units rod sits at the centre,
  only it and the rods to its left count, so 7 rods show up to 9,999 and 13
  rods up to 9,999,999. Add rods in Settings if you need more digits.
- **Local storage can be refused** in a private window or a locked-down WebView.
  If that happens the app falls back to keeping settings in the address bar and
  says so in Settings, rather than silently losing them.

---

## 7. For developers

No Node, npm, Python or bundler is required. The build is a PowerShell script
that inlines three files and draws the icons.

### Layout

```
src/
  index.html     markup, inline SVG bead geometry and icons, dialog templates
  styles.css     all presentation; every size derives from --bead-h
  core.js        pure logic: counting, bead slots, taps, drags, layout maths
  app.js         DOM, touch handling, dialogs, modes, persistence
  manifest.webmanifest, sw.js      used only by the installable build
tests/
  runner.js      tiny assertion runner
  core.tests.js  pure logic
  ui.tests.js    the real app in an iframe, driven with real pointer events
  build.tests.js the built single file
tools/
  build.ps1          -> dist/RainbowAbacus.html and dist/pwa/
  test.ps1           runs the browser suite, prints results
  verify-file.ps1    single file offline + settings across a restart
  verify-offline.ps1 PWA offline with the server killed
  check-all.ps1      all of the above in order
  shot.ps1           screenshots at an exact phone size
  serve.ps1          static server, for trying the PWA only
  cdp.ps1            minimal DevTools Protocol client used by the verifiers
```

### Commands

```powershell
powershell -ExecutionPolicy Bypass -File tools\check-all.ps1   # build + every check
powershell -ExecutionPolicy Bypass -File tools\build.ps1       # build only
powershell -ExecutionPolicy Bypass -File tools\test.ps1        # tests only
```

`src/index.html` opens directly in a browser during development — the sources
are plain `<link>` and `<script src>` tags, so there is nothing to watch or
compile.

### Design notes

- **Why one HTML file.** The hard requirement was no server and no internet. A
  single file transfers over any channel, opens from storage, and cannot break
  because a dependency moved. `localStorage` was checked and genuinely works
  from `file://` in Chrome, so preferences persist without any of it.
- **Digit ↔ beads is a bijection.** Because the lower bead count is capped at 4
  and the upper bead is binary, each digit 0–9 has exactly one bead arrangement.
  That is why the entire board serialises losslessly to a digit string, which in
  turn is what makes undo, redo and persistence trivial and exact.
- **One number drives the whole layout.** Everything — bead width, column pitch,
  beam, frame, label sizes — is a multiple of `--bead-h`, so the board scales to
  any screen from a single calculation in `computeLayout`.
- **Beads are SVG, not images.** Each bead is one shared faceted path filled by
  a gradient built in JavaScript from that bead's colour, so themes, rod counts
  and bead sizes all change instantly and nothing is ever fetched. The facet
  edges come from repeated gradient offsets ("hard stops") rather than separate
  elements per facet, so a bead is a single path no matter how it is shaded.
- **Written in plain ES5.** No arrow functions, `let`, `const` or `async`, so the
  single file also runs on older Android WebViews without a transpiler.

### Test coverage

112 automated checks run in a real browser engine:

```
TOTAL 112   PASS 112   FAIL 0
RESULT: ALL TESTS PASSED
```

They cover every digit 0–9, value round trips for all 10,000 values on four
rods, Set Number driven through the real keypad, out-of-range rejection leaving
the board untouched, hiding the answer leaving every bead byte-for-byte
unmoved, tap and drag thresholds, 4,000 randomised interactions without
corrupting a rod, undo/redo restoring real bead positions, rod count changes
from 3 to 13, settings surviving a reload, portrait and landscape layouts with
no overflow, `touch-action` blocking page scroll, and the built file requesting
nothing over the network.
