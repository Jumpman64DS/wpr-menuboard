// Menu board player for Wentzville (WPR) and Cottleville (CPR). Plain ES5 for older TV browsers.
// WPR is served at the site root and reads schedule.json. CPR is served at cpr/ and reads cpr/schedule.json.
// Options in the URL:  ?test=2027-01-01T12:00 simulates that local time (add &speed=30 to run faster).  ?debug=1 shows the overlay.  ?scale=0.6 or ?zoom=60 forces the board size.
(function () {
  var stage = document.getElementById('stage'), dbg = document.getElementById('dbg');
  var q = {}; (location.search.replace('?', '').split('&')).forEach(function (p) { if (p) { var kv = p.split('='); q[kv[0]] = decodeURIComponent(kv[1] || ''); } });
  var TEST = q.test || '', SPEED = parseFloat(q.speed) || 1, T0 = new Date().getTime(), testBase = null;
  var ADTEST = /test\.html$/.test(location.pathname);   // ad test page reuses this stage; it does not run the store loop
  if (TEST) { var m = TEST.match(/(\d+)-(\d+)-(\d+)T(\d+):(\d+)/); testBase = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]); }
  if (!ADTEST && dbg && (TEST || q.debug)) dbg.style.display = 'block';
  var CPR = /\/cpr(\/|$)/.test(location.pathname);
  var ROOT = CPR ? '../' : '';          // picture paths in the schedule are from the site root
  var STORE = CPR ? 'cpr' : 'wpr';
  var SCHED_KEY = CPR ? 'cprSched' : 'wprSched';
  var sched = null, adIdx = 0, deckPos = 0, lastDeck = '', sinceAd = 0, adSlots = 0, lastFile = '', logArr = [];
  var adQueue = [], adSetKey = '', lastQueued = null;
  window.__log = logArr;

  function asset(file) { return ROOT + file; }
  function fit() { if (window.boardFit) window.boardFit(stage); }
  fit();

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function simMs() {
    if (testBase !== null) return testBase + (new Date().getTime() - T0) * SPEED;
    return new Date().getTime();
  }
  function now() {  // {date, dow (1=Mon..7=Sun), min since midnight, sec}, TV time or the simulated clock
    var d = new Date(simMs()), utc = testBase !== null;
    var y = utc ? d.getUTCFullYear() : d.getFullYear(), mo = utc ? d.getUTCMonth() : d.getMonth(), da = utc ? d.getUTCDate() : d.getDate();
    var h = utc ? d.getUTCHours() : d.getHours(), mi = utc ? d.getUTCMinutes() : d.getMinutes(), se = utc ? d.getUTCSeconds() : d.getSeconds();
    return { date: y + '-' + pad(mo + 1) + '-' + pad(da), dow: (utc ? d.getUTCDay() : d.getDay()) || 7, min: h * 60 + mi, sec: se };
  }
  function clockStamp(n) { return n.date + ' dow' + n.dow + ' ' + pad(Math.floor(n.min / 60)) + ':' + pad(n.min % 60) + ':' + pad(n.sec); }
  function waitSim(sec, cb) {   // sec of simulated clock, so a fade or a decode does not add to the slide
    var due = simMs() + sec * 1000, speed = testBase !== null ? SPEED : 1;
    var left = (due - simMs()) / speed;
    setTimeout(cb, left > 0 ? left : 0);
  }
  function mins(s) { var p = s.split(':'); return +p[0] * 60 + +p[1]; }
  function inList(a, v) { for (var i = 0; i < a.length; i++) { if (a[i] === v) return true; } return false; }

  // weekday in a holiday rule is 1=Monday .. 7=Sunday, same as the schedule rules. n=-1 is the last one that month.
  function nthWeekday(year, month, weekday, n) {
    var target = weekday === 7 ? 0 : weekday, day, cursor, dow, lastDay;
    if (n < 0) {
      cursor = new Date(Date.UTC(year, month, 0));
      dow = cursor.getUTCDay();
      day = cursor.getUTCDate() - ((dow - target + 7) % 7);
    } else {
      cursor = new Date(Date.UTC(year, month - 1, 1));
      dow = cursor.getUTCDay();
      day = 1 + ((target - dow + 7) % 7) + (n - 1) * 7;
      lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
      if (day < 1 || day > lastDay) return '';
    }
    return year + '-' + pad(month) + '-' + pad(day);
  }
  function holidayDate(h, year) {  // the YYYY-MM-DD this entry uses in that year, or ''
    var md, month, weekday, n;
    if (!h) return '';
    if (h.md) {
      md = String(h.md).replace(/\s+/g, '');
      if (/^\d{2}-\d{2}$/.test(md)) return year + '-' + md;
    }
    if (h.date) {
      md = String(h.date).replace(/\s+/g, '');
      if (/^\d{4}-\d{2}-\d{2}$/.test(md)) return md;
      if (/^\d{2}-\d{2}$/.test(md)) return year + '-' + md;
    }
    if (h.rule === 'nthWeekday') {
      month = +h.month; weekday = +h.weekday; n = +h.n;
      if (!month || !weekday || n !== n || !n) return '';
      return nthWeekday(year, month, weekday, n);
    }
    return '';
  }
  function atTime(iso) {  // same shape as now(), for ?test=2027-01-18T12:00
    var m = String(iso || '').match(/(\d+)-(\d+)-(\d+)T(\d+):(\d+)/), d;
    if (!m) return null;
    d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
    return { date: d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()), dow: d.getUTCDay() || 7, min: d.getUTCHours() * 60 + d.getUTCMinutes() };
  }
  // Same order as Displai: holiday list first, then the rules top to bottom. First match wins.
  // A holiday window replaces lunch, dinner, and weekend. Closing and the other rules still win outside that window.
  function pickDeck(n, schedule) {
    var src = schedule || sched, i, h, r, year, date;
    year = +String(n.date).slice(0, 4);
    for (i = 0; i < ((src && src.holidays) || []).length; i++) {
      h = src.holidays[i];
      date = holidayDate(h, year);
      if (date === n.date && n.min >= mins(h.from) && n.min < mins(h.to)) return { deck: h.deck || 'holiday', why: 'HOLIDAY ' + h.name };
    }
    for (i = 0; i < ((src && src.rules) || []).length; i++) { r = src.rules[i];
      if (inList(r.days, n.dow) && n.min >= mins(r.from) && n.min < mins(r.to)) return { deck: r.deck, why: r.name }; }
    return { deck: null, why: 'outside all windows' };
  }

  function get(url, cb) {
    var x = new XMLHttpRequest(); x.open('GET', url + (url.indexOf('?') < 0 ? '?' : '&') + 't=' + new Date().getTime(), true);
    x.onreadystatechange = function () { if (x.readyState === 4) { cb((x.status === 200 || (x.status === 0 && x.responseText)) ? x.responseText : null); } };
    try { x.send(); } catch (e) { cb(null); }
  }
  function loadSchedule(cb) {
    get('schedule.json', function (txt) {
      var ok = false;
      try { var j = JSON.parse(txt); if (j && j.decks && j.rules) { sched = j; ok = true; try { localStorage.setItem(SCHED_KEY, txt); } catch (e) {} } } catch (e) {}
      if (!ok && !sched) { try { var s = localStorage.getItem(SCHED_KEY); if (s) sched = JSON.parse(s); } catch (e) {} }  // keep last good copy
      if (cb) cb();
    });
  }

  // An ad shows only if not "enabled": false, it belongs to this store, and today's month-day is inside its optional "start".."end".
  // "stores" missing means both stores. A window may wrap over New Year.
  // Start/end are MM-DD, or Easter, Easter+N, Easter-N, or AshWed (Easter-46). Relative dates use the year of the day being tested.
  function forThisStore(a) {
    if (!a.stores || !a.stores.length) return true;
    return inList(a.stores, STORE);
  }
  // BEGIN ad-window (the ad test page calls resolveWindow from here)
  function easterSunday(year) {  // Anonymous Gregorian algorithm. UTC midnight of Easter Sunday.
    var a = year % 19, b = Math.floor(year / 100), c = year % 100;
    var d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    var h = (19 * a + b - d - g + 15) % 30;
    var i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
    var m = Math.floor((a + 11 * h + 22 * l) / 451);
    var month = Math.floor((h + l - 7 * m + 114) / 31);
    var day = ((h + l - 7 * m + 114) % 31) + 1;
    return Date.UTC(year, month - 1, day);
  }
  function resolveWindow(token, year) {  // -> "MM-DD" for that year, or "" if the token is not a window
    if (token == null || token === '') return '';
    var raw = String(token).replace(/\s+/g, '');
    if (/^\d{2}-\d{2}$/.test(raw)) return raw;
    var offset = null;
    if (/^ashwed$/i.test(raw)) offset = -46;
    else if (/^easter$/i.test(raw)) offset = 0;
    else {
      var em = raw.match(/^easter([+-])(\d+)$/i);
      if (em) offset = (em[1] === '-' ? -1 : 1) * (+em[2]);
    }
    if (offset === null || isNaN(offset)) return '';
    var d = new Date(easterSunday(year) + offset * 86400000);
    return pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }
  // END ad-window
  function adOn(a, date) {
    if (a.enabled === false) { return false; }
    if (!a.start || !a.end) { return true; }
    var start = resolveWindow(a.start, +date.slice(0, 4)), end = resolveWindow(a.end, +date.slice(0, 4)), md = date.slice(5);
    if (!start || !end) { return true; }  // a window we cannot read does not hide the ad
    return start <= end ? (md >= start && md <= end) : (md >= start || md <= end);
  }
  function adsToday(list, date) { var out = [], i; for (i = 0; i < list.length; i++) { if (forThisStore(list[i]) && adOn(list[i], date)) { out.push(list[i]); } } return out; }
  function isVideo(f) { return /\.(mp4|webm)$/i.test(f); }
  var showing = null, preloaded = {}, preloadOrder = [], imgPool = [], vidPool = [], FADE = 700, showGen = 0;
  function held(el) {   // still owned by the preload map, on screen, or fading out
    var k;
    if (!el || el === showing || el.parentNode) return true;
    for (k in preloaded) if (preloaded[k] === el) return true;
    return false;
  }
  function takeEl(isVid) {
    var pool = isVid ? vidPool : imgPool, i, el;
    for (i = 0; i < pool.length; i++) {
      if (!held(pool[i])) return pool[i];
    }
    el = document.createElement(isVid ? 'video' : 'img');
    if (isVid) { el.muted = true; el.setAttribute('muted', ''); el.setAttribute('playsinline', ''); el.preload = 'auto'; }
    pool.push(el);
    return el;
  }
  function fileUrl(file) { return encodeURI(asset(file)); }
  function sameSrc(el, file) {
    if (!el) return false;
    var url = fileUrl(file), attr = el.getAttribute('src') || '';
    if (attr === url || attr === file) return true;
    if (!el.src) return false;
    var a = document.createElement('a');
    a.href = url;
    return el.src === a.href;
  }
  function unalias(el) {   // one element must never be the preload for two files
    var k, at, doomed = [];
    for (k in preloaded) if (preloaded[k] === el) doomed.push(k);
    for (k = 0; k < doomed.length; k++) {
      delete preloaded[doomed[k]];
      at = preloadOrder.indexOf(doomed[k]);
      if (at >= 0) preloadOrder.splice(at, 1);
    }
  }
  function releaseMedia(el) {   // drop the decoded bitmap; Android WebView keeps it if src stays set
    if (!el || el === showing) return;
    el.onload = el.onerror = el.oncanplay = el.onended = el.ontimeupdate = null;
    el.className = '';
    if (el.tagName === 'VIDEO') { try { el.pause(); } catch (e) {} el.removeAttribute('src'); try { el.load(); } catch (e2) {} }
    else el.removeAttribute('src');
    if (el.parentNode) el.parentNode.removeChild(el);
  }
  function clearStage() {
    var nodes = [], i;
    for (i = 0; i < stage.childNodes.length; i++) nodes.push(stage.childNodes[i]);
    showing = null;
    for (i = 0; i < nodes.length; i++) releaseMedia(nodes[i]);
  }
  function nextFrame(fn) { if (window.requestAnimationFrame) requestAnimationFrame(fn); else setTimeout(fn, 32); }
  function afterPaint(fn) { nextFrame(function () { nextFrame(fn); }); }
  function dropPreload(file) {
    var el = preloaded[file], at;
    if (!el) return;
    delete preloaded[file];
    at = preloadOrder.indexOf(file);
    if (at >= 0) preloadOrder.splice(at, 1);
    releaseMedia(el);
  }
  function preload(file) {
    if (!file || preloaded[file]) return;
    while (preloadOrder.length >= 2) dropPreload(preloadOrder[0]);
    var el = takeEl(isVideo(file));
    unalias(el);
    if (!sameSrc(el, file)) {
      el.src = fileUrl(file);
      if (isVideo(file)) { try { el.load(); } catch (e) {} }
      else if (el.decode) el.decode().catch(function () {});
    }
    preloaded[file] = el;
    preloadOrder.push(file);
  }
  // What the following slide will be, without moving the playlist forward.
  function peekFile(deck, adList) {
    if (adList && adList.length && (deck.adsOnly || sinceAd >= (sched.adEvery || 1))) {
      var rot = sched.menuInRotation, nxt = (!deck.adsOnly && deck.slides && deck.slides.length) ? deck.slides[deckPos % deck.slides.length] : null;
      if (rot && rot.file && rot.everyNthAd && (adSlots + 1) % rot.everyNthAd === 0 && lastFile !== rot.file && (!nxt || nxt.file !== rot.file)) return rot.file;
      var upcoming = peekQueuedAd(adList);
      return upcoming ? upcoming.file : null;
    }
    if (deck.slides && deck.slides.length) return deck.slides[deckPos % deck.slides.length].file;
    return null;
  }
  function show(file, done) {   // decode first, then crossfade. The slide on screen stays until the new one is painted.
    var el, fired = false, old = showing, fromCache = preloaded[file], gen = ++showGen, at, url = fileUrl(file);
    if (fromCache && !fromCache.parentNode && sameSrc(fromCache, file)) {
      el = fromCache; delete preloaded[file];
      at = preloadOrder.indexOf(file); if (at >= 0) preloadOrder.splice(at, 1);
      unalias(el);
    }
    function fail() {
      if (fired) return;
      if (gen !== showGen) { if (el && el._gen === gen && el !== showing) releaseMedia(el); return; }
      fired = true; clearTimeout(tm); if (el && el !== showing) releaseMedia(el); done(false, null);
    }
    function reveal() {
      if (fired || gen !== showGen) { if (!fired && el && el._gen === gen && el !== showing) releaseMedia(el); return; }
      if (!sameSrc(el, file)) { fail(); return; }   // never start this slide's timer on the previous picture
      fired = true; clearTimeout(tm);
      if (!el.parentNode) stage.appendChild(el);   // on top of the current slide; do not remove that slide yet
      el.offsetWidth;                               // commit opacity 0 before the fade
      el.className = 'on';
      el.setAttribute('data-file', file);
      showing = el;
      if (old && old !== el) { setTimeout(function () { if (old !== showing) releaseMedia(old); }, FADE + 60); }
      done(true, el);
    }
    var tm = setTimeout(fail, 8000);
    if (isVideo(file)) {
      if (!el) el = takeEl(true);
      el._gen = gen;
      el.setAttribute('data-file', file);
      function readyVid() {
        if (el.getAttribute('data-file') !== file) return;
        try { el.play(); } catch (e) {}
        reveal();
      }
      el._token = (el._token || 0) + 1;
      var token = el._token;
      function still() { return token === el._token && el._gen === gen && el.getAttribute('data-file') === file && sameSrc(el, file); }
      el.onerror = function () { if (still()) fail(); };
      el.oncanplay = function () { if (still() && el.readyState >= 2) readyVid(); };
      if (!sameSrc(el, file)) { el.src = url; try { el.load(); } catch (e2) {} }
      else if (el.readyState >= 2) readyVid();
    } else {
      if (!el) el = takeEl(false);
      el._gen = gen;
      el._token = (el._token || 0) + 1;
      var token = el._token;
      function still() { return token === el._token && el._gen === gen && el.getAttribute('data-file') === file && sameSrc(el, file); }
      function readyImg() {
        if (!still()) return;
        if (el.naturalWidth) reveal();
        else fail();
      }
      el.onerror = function () { if (token === el._token && el._gen === gen) fail(); };
      el.onload = function () { if (still()) readyImg(); };
      el.setAttribute('data-file', file);
      if (!sameSrc(el, file)) el.src = url;
      else if (el.complete && el.naturalWidth) readyImg();
    }
  }

  function remember(line) { logArr.push(line); if (logArr.length > 40) logArr.splice(0, logArr.length - 40); }
  function wait(sec, cb) { document.body.setAttribute('data-log', logArr.slice(-8).join(';')); setTimeout(cb, sec * 1000 / SPEED); }
  // A video with no "seconds" plays through. If it errors or stops advancing, skip after 3 minutes.
  function playUntilEnd(el, file, done) {
    var finished = false, timer, next = done || step;
    function go(why) {
      if (finished) { return; }
      finished = true;
      clearTimeout(timer);
      if (why) remember(why + ' ' + file);
      next();
    }
    function arm() { clearTimeout(timer); timer = setTimeout(function () { go('STALLED'); }, 3 * 60 * 1000); }
    el.ontimeupdate = arm;
    el.onended = function () { go(); };
    el.onerror = arm;
    arm();
    if (el.ended) { go(); }
  }

  function shuffle(list) {
    var a = list.slice(), i, j, tmp;
    for (i = a.length - 1; i > 0; i--) { j = Math.floor(Math.random() * (i + 1)); tmp = a[i]; a[i] = a[j]; a[j] = tmp; }
    return a;
  }
  function adTags(a) {  // categories used only to spread the playlist; the sheet order is not the play order
    var name = (a.name || '') + ' ' + (a.file || '');
    return {
      fz: /\bFZ\b|fun\s*zone/i.test(name),
      store: !!(a.stores && a.stores.length),
      dated: !!(a.start && a.end),
      video: isVideo(a.file)
    };
  }
  function adClash(a, b) {
    if (!a || !b) return 0;
    var x = adTags(a), y = adTags(b), n = 0;
    if (x.fz && y.fz) n += 50;
    if (x.store && y.store) n += 8;
    if (x.dated && y.dated) n += 8;
    if (x.video && y.video) n += 8;
    return n;
  }
  function adPrimary(a) {
    var t = adTags(a);
    if (t.fz) return 'fz';
    if (t.video) return 'video';
    if (t.store) return 'store';
    if (t.dated) return 'dated';
    return 'rest';
  }
  function spreadAds(list, prev) {  // one of each active ad; Fun Zone, store-only, dated, and video ads are kept apart
    var buckets = {}, i, k, keys, out = [], last, bestK, bestRank, rank;
    for (i = 0; i < list.length; i++) {
      k = adPrimary(list[i]);
      if (!buckets[k]) buckets[k] = [];
      buckets[k].push(list[i]);
    }
    keys = [];
    for (k in buckets) { buckets[k] = shuffle(buckets[k]); keys.push(k); }
    while (out.length < list.length) {
      last = out.length ? out[out.length - 1] : prev;
      bestK = null; bestRank = -1e9;
      for (i = 0; i < keys.length; i++) {
        k = keys[i];
        if (!buckets[k].length) continue;
        rank = buckets[k].length - adClash(last, buckets[k][0]) * 1000;
        if (out.length && buckets[k].length === 1) rank -= adClash(buckets[k][0], out[0]) * 1000;
        if (rank > bestRank) { bestRank = rank; bestK = k; }
      }
      out.push(buckets[bestK].shift());
    }
    return out;
  }
  function adSet(list) {
    var files = [], i;
    for (i = 0; i < list.length; i++) files.push(list[i].file);
    files.sort();
    return files.join('|');
  }
  function fillAdQueue(list) {
    var key = adSet(list);
    if (key !== adSetKey || !adQueue.length) {
      adSetKey = key;
      adQueue = spreadAds(list, lastQueued);
    }
  }
  function takeQueuedAd(list) {
    fillAdQueue(list);
    var ad = adQueue.shift();
    lastQueued = ad || lastQueued;
    return ad;
  }
  function peekQueuedAd(list) {
    fillAdQueue(list);
    return adQueue[0] || null;
  }

  function step() {
    if (!sched) { loadSchedule(function () { wait(sched ? 0 : 5, step); }); return; }
    var n = now(), pick = pickDeck(n), item, kind = 'price', deck;
    var stamp = n.date + ' dow' + n.dow + ' ' + pad(Math.floor(n.min / 60)) + ':' + pad(n.min % 60);
    if (!pick.deck || !sched.decks[pick.deck]) {      // outside all windows -> blank (or a deck named in "outsideWindows")
      var out = sched.outsideWindows;
      if (out && out !== 'blank' && sched.decks[out]) { pick = { deck: out, why: 'outside windows -> ' + out }; }
      else { clearStage(); lastDeck = ''; lastFile = ''; dbg.textContent = 'time: ' + stamp + '\ndeck: (blank)  ' + pick.why; remember('blank'); wait(10, step); return; }
    }
    deck = sched.decks[pick.deck];
    if (pick.deck !== lastDeck) { deckPos = 0; sinceAd = 0; lastFile = ''; lastDeck = pick.deck; }
    var adList = deck.ads ? adsToday(sched.ads || [], n.date).concat(adsToday(deck.extraAds || [], n.date)) : null;   // ads that are enabled, for this store, and inside their start/end window today
    var adsOnly = !!deck.adsOnly, hasSlides = deck.slides && deck.slides.length;
    var nxt = (!adsOnly && hasSlides) ? deck.slides[deckPos % deck.slides.length] : null;
    if (adList && adList.length && (adsOnly || sinceAd >= (sched.adEvery || 1))) {
      var rot = sched.menuInRotation, takeMenu = false;
      adSlots++;   // ad spots keep their cadence; showing the menu does not rewind the ad list
      if (rot && rot.file && rot.everyNthAd && adSlots % rot.everyNthAd === 0 && lastFile !== rot.file && (!nxt || nxt.file !== rot.file)) takeMenu = true;
      if (takeMenu) { item = { file: rot.file, seconds: rot.seconds || 10 }; kind = 'menu'; }
      else { item = takeQueuedAd(adList); kind = 'ad'; }
      sinceAd = 0;
    } else if (hasSlides) { item = deck.slides[deckPos % deck.slides.length]; kind = 'price'; }
    else { clearStage(); lastFile = ''; dbg.textContent = 'time: ' + stamp + '\ndeck: ' + pick.deck + ' (no slides)'; remember('blank'); wait(10, step); return; }
    beginSlide(item, kind, deck, adList, stamp, pick);
  }
  var priceFails = 0;
  function beginSlide(item, kind, deck, adList, stamp, pick) {
    var peekSince = sinceAd, peekPos = deckPos, ahead;
    if (kind === 'price') { peekSince = sinceAd + 1; peekPos = deckPos + 1; }
    sinceAd = peekSince; deckPos = peekPos;
    ahead = peekFile(deck, adList);
    sinceAd = kind === 'price' ? sinceAd - 1 : sinceAd;
    deckPos = kind === 'price' ? deckPos - 1 : deckPos;
    lastFile = item.file;
    preload(ahead);
    var isVid = isVideo(item.file), hasSeconds = item.seconds != null && item.seconds !== '';
    var secs = hasSeconds ? item.seconds : 10;   // pictures with a blank Seconds cell use 10s; videos do not
    if (dbg) dbg.textContent = 'time: ' + stamp + '\ndeck: ' + pick.deck + '  (' + pick.why + ')\nshowing: ' + kind + ' - ' + item.file;
    show(item.file, function (ok, el) {
      var painted = (el && (el.getAttribute('src') || el.getAttribute('data-file'))) || '';
      if (dbg) dbg.textContent += '\npainted: ' + (painted || '(none)');
      if (!ok) {
        remember('SKIPPED|' + kind + '|' + item.file);
        if ((kind === 'price' || kind === 'menu') && priceFails < 1) {
          priceFails++;
          wait(0.2, function () { beginSlide(item, kind, deck, adList, stamp, pick); });
          return;
        }
        if (kind === 'price') deckPos++;   // skip the broken price; do not count it, so the next slide is not another ad
        priceFails = 0;
        wait(1, step);
        return;
      }
      priceFails = 0;
      if (kind === 'price') { deckPos++; sinceAd++; }
      var shown = now();
      remember(clockStamp(shown) + '|' + pick.deck + '|' + kind + '|' + secs + '|' + item.file + '|painted ' + painted);
      if (dbg) dbg.textContent = 'time: ' + clockStamp(shown) + '\ndeck: ' + pick.deck + '  (' + pick.why + ')\nshowing: ' + kind + ' - ' + item.file + '\npainted: ' + painted;
      if (isVid && !hasSeconds) { playUntilEnd(el, item.file); return; }
      waitSim(secs, step);
    });
  }

  if (ADTEST) {   // test.html drives the playlist; the stage, fade, and video playback above stay the store's
    window.__board = { show: show, preload: preload, isVideo: isVideo, resolveWindow: resolveWindow, playUntilEnd: playUntilEnd, fit: fit, holidayDate: holidayDate, pickDeck: pickDeck, atTime: atTime };
    return;
  }
  var reloading = false;
  function safeReload() {   // a failed reload drops this browser back to its bookmarks page
    if (reloading || navigator.onLine === false) return;
    var sep = location.href.indexOf('?') >= 0 ? '&' : '?';
    var x = new XMLHttpRequest();
    x.open('GET', location.href + sep + '_ok=' + new Date().getTime(), true);
    x.timeout = 8000;
    x.onreadystatechange = function () {
      if (x.readyState !== 4 || reloading) return;
      if (x.status === 200 && x.responseText && x.responseText.indexOf('<html') >= 0) { reloading = true; location.reload(); }
    };
    try { x.send(); } catch (e) {}
  }
  loadSchedule(step);
  setInterval(function () { loadSchedule(); }, 5 * 60 * 1000);      // pick up schedule changes
  if (!TEST) { setInterval(function () { var n = now(); if (n.min === 240) safeReload(); }, 60000); }  // refresh page code ~4 AM, only if the page itself loads
  // OPTIONAL offline cache; ignored by browsers that don't support it
  try { if (!TEST && 'serviceWorker' in navigator && /^https?:/.test(location.protocol)) { navigator.serviceWorker.register(asset('sw.js')); } } catch (e) {}
})();
