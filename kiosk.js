// Shared by every board: keep an Android TV WebView awake, and fit the
// 1920x1080 stage to the pixels that browser actually shows.
// ?scale=0.6 or ?zoom=60 forces the size. ?debug=1 and ?sizeinfo=1 print the
// viewport numbers large enough to read in a photo of the TV.
(function () {
  var STAGE_W = 1920, STAGE_H = 1080;
  var q = {};
  (location.search.replace(/^\?/, '').split('&')).forEach(function (p) {
    if (!p) return;
    var kv = p.split('=');
    q[kv[0]] = decodeURIComponent(kv[1] || '');
  });
  var bootAt = new Date().getTime();
  var scriptSrc = document.currentScript && document.currentScript.src;
  var AWAKE_MP4 = scriptSrc ? scriptSrc.replace(/kiosk\.js(?:\?.*)?$/, 'awake.mp4') : 'awake.mp4';
  var wakeLock = null, wakeVideo = null, wakeMode = 'none';
  var wakeError = '', playError = '', wakeAdvanced = false, wakeLastTime = -1;

  function num(v) { return (typeof v === 'number' && isFinite(v) && v > 0) ? v : 0; }
  function parseScale() {
    var s = parseFloat(q.scale);
    if (!(s > 0)) s = parseFloat(q.zoom);
    if (!(s > 0)) return 0;
    if (s > 3) s = s / 100;
    return s;
  }
  // Use the smallest real viewport (window, document, or visualViewport) and
  // always center. Do not divide by devicePixelRatio: on the Onn BrowseHere
  // box that cut the board to about half size.
  function measure(m) {
    var sources = [], i, area, best;
    function add(w, h) {
      w = num(w); h = num(h);
      if (w >= 200 && h >= 200) sources.push({ w: w, h: h });
    }
    add(m.innerW, m.innerH);
    add(m.clientW, m.clientH);
    add(m.vvW, m.vvH);
    best = sources[0] || { w: 1920, h: 1080 };
    area = best.w * best.h;
    for (i = 1; i < sources.length; i++) {
      if (sources[i].w * sources[i].h < area) { best = sources[i]; area = best.w * best.h; }
    }
    var w = best.w, h = best.h, override = m.override || 0;
    var s = override > 0 ? override : Math.min(w / STAGE_W, h / STAGE_H);
    if (!(s > 0)) s = 1;
    return { w: w, h: h, s: s, x: (w - STAGE_W * s) / 2, y: (h - STAGE_H * s) / 2 };
  }
  window.boardMeasure = measure;

  function metrics() {
    var vv = window.visualViewport;
    var root = document.documentElement;
    return {
      innerW: window.innerWidth, innerH: window.innerHeight,
      clientW: root && root.clientWidth, clientH: root && root.clientHeight,
      vvW: vv && vv.width, vvH: vv && vv.height,
      screenW: window.screen && screen.width, screenH: window.screen && screen.height,
      dpr: window.devicePixelRatio, ua: navigator.userAgent || '',
      override: parseScale()
    };
  }
  function fit(stage) {
    stage = stage || document.getElementById('stage');
    if (!stage) return;
    var box = measure(metrics());
    var t = 'translate(' + box.x + 'px,' + box.y + 'px) scale(' + box.s + ')';
    stage.style.webkitTransformOrigin = '0 0';
    stage.style.transformOrigin = '0 0';
    stage.style.webkitTransform = t;
    stage.style.transform = t;
    document.body.setAttribute('data-fit', Math.round(box.w) + 'x' + Math.round(box.h) + ' s=' + box.s.toFixed(3));
    showSizeInfo(box);
  }
  function round(n) { return (typeof n === 'number' && isFinite(n)) ? (Math.round(n * 100) / 100) : 'none'; }
  function showSizeInfo(box) {
    var el = document.getElementById('sizeinfo');
    if (q.debug !== '1' && q.sizeinfo !== '1') {
      if (el && el.parentNode) el.parentNode.removeChild(el);
      return;
    }
    var vv = window.visualViewport, root = document.documentElement;
    var lines = [
      'inner ' + round(window.innerWidth) + ' x ' + round(window.innerHeight),
      'client ' + round(root.clientWidth) + ' x ' + round(root.clientHeight),
      'visual ' + (vv ? (round(vv.width) + ' x ' + round(vv.height) + '  scale ' + round(vv.scale)) : 'none'),
      'screen ' + round(screen.width) + ' x ' + round(screen.height),
      'avail ' + round(screen.availWidth) + ' x ' + round(screen.availHeight),
      'dpr ' + round(window.devicePixelRatio),
      'chosen ' + round(box.w) + ' x ' + round(box.h),
      'scale ' + box.s.toFixed(3) + '   at ' + round(box.x) + ', ' + round(box.y),
      'wake api ' + (navigator.wakeLock ? 'yes' : 'no'),
      'wake held ' + (wakeLock && !wakeLock.released ? 'yes' : 'no') + (wakeError ? '  ' + wakeError : ''),
      'video ' + wakeMode + (wakeVideo ? ('  ' + (wakeVideo.paused ? 'paused' : 'playing') + '  time ' + round(wakeVideo.currentTime) + '  advancing ' + (wakeAdvanced ? 'yes' : 'no')) : ''),
      playError ? ('play error ' + playError) : 'play error none',
      'uptime ' + Math.round((new Date().getTime() - bootAt) / 1000) + 's',
      'nodes ' + document.getElementsByTagName('*').length,
      'heap ' + (window.performance && performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) + ' MB' : 'n/a'),
      'last error ' + (window.__lastError || 'none'),
      navigator.userAgent || ''
    ];
    if (!el) {
      el = document.createElement('div');
      el.id = 'sizeinfo';
      el.setAttribute('aria-hidden', 'true');
      document.body.appendChild(el);
    }
    var px = Math.max(36, Math.round(Math.min(window.innerWidth || 1280, window.innerHeight || 720) / 16));
    el.style.cssText = 'position:fixed;left:0;top:0;z-index:40;max-width:100%;box-sizing:border-box;margin:0;padding:18px 22px;background:rgba(0,0,0,.9);color:#ffe14a;font:' + px + 'px/1.25 Arial,sans-serif;font-weight:700;white-space:pre-wrap;pointer-events:none;';
    el.textContent = lines.join('\n');
  }
  window.boardFit = fit;

  // Same keep-awake as menus.pranch.me/assets/js/keep-awake.js: a 2x2 canvas
  // stream in a 2px video at the bottom-right, opacity 0.01, z-index -1.
  // If this WebView has no captureStream, that same element plays awake.mp4.
  function requestWakeLock() {
    if (!navigator.wakeLock || document.visibilityState === 'hidden') return;
    if (wakeLock && !wakeLock.released) return;
    wakeError = '';
    try {
      var pending = navigator.wakeLock.request('screen');
      if (pending && pending.then) {
        pending.then(function (sentinel) {
          wakeLock = sentinel;
          wakeError = '';
          if (sentinel.addEventListener) sentinel.addEventListener('release', function () { wakeLock = null; });
          showSizeInfo(measure(metrics()));
        }, function (err) {
          wakeLock = null;
          wakeError = (err && err.message) ? err.message : 'request failed';
          showSizeInfo(measure(metrics()));
        });
      }
    } catch (e) {
      wakeError = e && e.message ? e.message : 'request failed';
    }
  }
  function noteTime() {
    if (!wakeVideo) return;
    var t = wakeVideo.currentTime || 0;
    if (wakeLastTime >= 0 && t > wakeLastTime + 0.05) wakeAdvanced = true;
    wakeLastTime = t;
  }
  function playWake() {
    if (!wakeVideo) return;
    var pending = wakeVideo.play();
    if (pending && pending.then) {
      pending.then(function () { playError = ''; noteTime(); }, function (err) {
        playError = (err && err.message) ? err.message : 'play failed';
        if (wakeMode === 'stream') useFile();
      });
    }
  }
  function useFile() {
    if (!wakeVideo || wakeMode === 'file') return;
    wakeMode = 'file';
    try { wakeVideo.srcObject = null; } catch (e) {}
    wakeVideo.src = AWAKE_MP4;
    playWake();
  }
  function startVideoKeepAlive() {
    if (wakeVideo) return;
    var video = document.createElement('video');
    video.setAttribute('data-awake', '1');
    video.setAttribute('aria-hidden', 'true');
    video.muted = true;
    video.defaultMuted = true;
    video.setAttribute('muted', '');
    video.setAttribute('playsinline', '');
    video.playsInline = true;
    video.autoplay = true;
    video.loop = true;
    video.style.cssText = 'position:fixed;bottom:0;right:0;width:2px;height:2px;opacity:0.01;pointer-events:none;z-index:-1;';
    var canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 2;
    var streamed = false;
    if (canvas.captureStream && canvas.getContext) {
      var ctx = canvas.getContext('2d');
      if (ctx) {
        var toggle = false;
        var drawTick = function () {
          toggle = !toggle;
          ctx.fillStyle = toggle ? '#000000' : '#010101';
          ctx.fillRect(0, 0, 2, 2);
        };
        drawTick();
        try {
          video.srcObject = canvas.captureStream(1);
          streamed = true;
          wakeMode = 'stream';
          setInterval(drawTick, 1000);
        } catch (e) {
          playError = e && e.message ? e.message : 'captureStream failed';
        }
      }
    }
    if (!streamed) {
      wakeMode = 'file';
      video.src = AWAKE_MP4;
    }
    video.addEventListener('timeupdate', noteTime);
    video.addEventListener('pause', playWake);
    video.addEventListener('stalled', playWake);
    video.addEventListener('error', function () {
      playError = 'media error';
      if (wakeMode === 'stream') useFile();
    });
    if (document.body) document.body.appendChild(video);
    wakeVideo = video;
    playWake();
    ['click', 'touchstart', 'keydown'].forEach(function (evt) {
      document.addEventListener(evt, playWake, false);
    });
    setInterval(function () {
      if (!wakeVideo) return;
      noteTime();
      if (wakeVideo.paused || !wakeAdvanced) playWake();
      if (q.debug === '1' || q.sizeinfo === '1') showSizeInfo(measure(metrics()));
    }, 5000);
  }
  function boot() {
    fit();
    requestWakeLock();
    startVideoKeepAlive();
  }
  window.addEventListener('resize', function () { fit(); });
  window.addEventListener('orientationchange', function () { fit(); });
  window.addEventListener('pageshow', function () { fit(); requestWakeLock(); });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', function () { fit(); });
    window.visualViewport.addEventListener('scroll', function () { fit(); });
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') {
      requestWakeLock();
      if (wakeVideo) { var p = wakeVideo.play(); if (p && p.catch) p.catch(function () {}); }
    }
  });
  window.addEventListener('focus', requestWakeLock);
  setInterval(requestWakeLock, 60000);
  var ticks = 0, timer = setInterval(function () { fit(); if (++ticks >= 20) clearInterval(timer); }, 250);
  window.addEventListener('error', function (e) {
    window.__lastError = (e && (e.message || (e.error && e.error.message))) || 'error';
  });
  window.addEventListener('unhandledrejection', function (e) {
    var reason = e && e.reason;
    window.__lastError = (reason && reason.message) ? reason.message : 'unhandled rejection';
  });
  if (document.body) boot();
  else document.addEventListener('DOMContentLoaded', boot);
})();
