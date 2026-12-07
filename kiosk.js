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

  var wakeLock = null, wakeVideo = null, wakeOn = false;
  function requestWakeLock() {
    if (!navigator.wakeLock || document.visibilityState === 'hidden') return;
    if (wakeLock && !wakeLock.released) return;
    try {
      var pending = navigator.wakeLock.request('screen');
      if (pending && pending.then) {
        pending.then(function (sentinel) {
          wakeLock = sentinel;
          if (sentinel.addEventListener) sentinel.addEventListener('release', function () { wakeLock = null; });
        }, function () {});
      }
    } catch (e) {}
  }
  // Chromium only treats a playing video as a wake lock when it is actually
  // visible and at least about 200x140 CSS pixels. Opacity 0.01 stays invisible
  // on top of the board, and the video sits behind the stage so fades are unchanged.
  function startVideoKeepAlive() {
    if (wakeVideo) return;
    var video = document.createElement('video');
    video.setAttribute('data-awake', '1');
    video.setAttribute('aria-hidden', 'true');
    video.muted = true;
    video.defaultMuted = true;
    video.setAttribute('muted', '');
    video.setAttribute('playsinline', '');
    video.autoplay = true;
    video.loop = true;
    video.controls = false;
    if ('disablePictureInPicture' in video) video.disablePictureInPicture = true;
    video.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;min-width:240px;min-height:180px;opacity:0.01;pointer-events:none;z-index:0;object-fit:cover;';
    var canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    if (canvas.captureStream && canvas.getContext) {
      var ctx = canvas.getContext('2d');
      if (!ctx) return;
      var toggle = false;
      var draw = function () {
        toggle = !toggle;
        ctx.fillStyle = toggle ? '#000000' : '#010101';
        ctx.fillRect(0, 0, 16, 16);
      };
      draw();
      try { video.srcObject = canvas.captureStream(1); } catch (e) { return; }
      setInterval(draw, 1000);
    } else return;
    var stage = document.getElementById('stage');
    if (stage && stage.parentNode) stage.parentNode.insertBefore(video, stage);
    else document.body.appendChild(video);
    wakeVideo = video;
    var play = function () {
      var p = video.play();
      if (p && p.then) p.then(function () { wakeOn = true; }, function () {});
      else wakeOn = true;
    };
    play();
    ['click', 'touchstart', 'keydown'].forEach(function (evt) {
      document.addEventListener(evt, function () { if (!wakeOn) play(); }, false);
    });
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
  if (document.body) boot();
  else document.addEventListener('DOMContentLoaded', boot);
})();
