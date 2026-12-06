// Shared by every board: keep an Android TV WebView awake, and fit the
// 1920x1080 stage to the pixels that browser actually shows.
// ?scale=0.6 or ?zoom=60 forces the size when the TV reports a bad viewport.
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
  // Pick the visible CSS size. Some TV WebViews report the layout viewport in
  // device pixels, so a 1920 stage is drawn 1:1 and only the top-left shows.
  function measure(m) {
    var w = num(m.innerW), h = num(m.innerH);
    var cw = num(m.clientW), ch = num(m.clientH);
    var vw = num(m.vvW), vh = num(m.vvH);
    if (cw && ch && cw * ch < w * h) { w = cw; h = ch; }
    if (vw && vh && vw * vh < w * h) { w = vw; h = vh; }
    if (!w || !h) { w = cw || vw || 1920; h = ch || vh || 1080; }
    var shrunk = false;
    var dpr = num(m.dpr) || 1;
    var sw = num(m.screenW), sh = num(m.screenH);
    var tv = /Android|WebView|AFTB|AFTM|BRAVIA|CrKey|GoogleTV|ONN|TV/i.test(m.ua || '');
    if (tv && dpr > 1.05 && sw && sh && Math.abs(w - sw) < sw * 0.08) {
      var cssW = sw / dpr, cssH = sh / dpr;
      if (cssW > 320 && cssH > 240 && cssW < w * 0.92) { w = cssW; h = cssH; shrunk = true; }
    }
    var override = m.override || 0;
    var s = override > 0 ? override : Math.min(w / STAGE_W, h / STAGE_H);
    if (!(s > 0)) s = 1;
    var x = (override || shrunk) ? 0 : (w - STAGE_W * s) / 2;
    var y = (override || shrunk) ? 0 : (h - STAGE_H * s) / 2;
    return { w: w, h: h, s: s, x: x, y: y, shrunk: shrunk };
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
