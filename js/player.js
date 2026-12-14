/*
 * Player abstraction.
 *  - On a Samsung TV it uses the native AVPlay engine (webapis.avplay),
 *    which plays HLS (.m3u8), MPEG-TS (.ts), DASH and progressive streams.
 *  - In a desktop browser it falls back to <video> + hls.js so the UI can
 *    be previewed and tested without a TV.
 *
 * Status callback: listener(state, value)
 *   state = 'buffering' (value = percent) | 'playing' | 'paused' | 'error' (value = message) | 'ended' | 'stopped'
 */
var Player = (function () {
  var av = null;
  try {
    if (window.webapis && window.webapis.avplay) av = window.webapis.avplay;
  } catch (e) {}

  var objEl = null, videoEl = null, hls = null;
  var token = 0, curUrl = null, rect = null, paused = false;
  var listener = function () {};

  function emit(my, state, value) {
    if (my === token) listener(state, value);
  }

  function init(onStatus) {
    listener = onStatus || listener;
    objEl = document.getElementById('av-player');
    videoEl = document.getElementById('html5-video');
    if (av) {
      if (videoEl) videoEl.parentNode.removeChild(videoEl);
      videoEl = null;
    } else {
      if (objEl) objEl.parentNode.removeChild(objEl);
      objEl = null;
      bindVideo();
    }
  }

  function placeElement(r) {
    var el = av ? objEl : videoEl;
    if (!el) return;
    el.style.left = r.x + 'px';
    el.style.top = r.y + 'px';
    el.style.width = r.w + 'px';
    el.style.height = r.h + 'px';
  }

  function setRect(r) {
    rect = r;
    placeElement(r);
    if (av && curUrl) {
      try { av.setDisplayRect(r.x, r.y, r.w, r.h); } catch (e) {}
    }
  }

  /* ---------- Samsung AVPlay ---------- */
  function avReset() {
    var s = 'NONE';
    try { s = av.getState(); } catch (e) {}
    if (s === 'READY' || s === 'PLAYING' || s === 'PAUSED') {
      try { av.stop(); } catch (e) {}
    }
    if (s !== 'NONE') {
      try { av.close(); } catch (e) {}
    }
  }

  function avPlay(url, r, my) {
    avReset();
    try {
      av.open(url);
      av.setListener({
        onbufferingstart: function () { emit(my, 'buffering', 0); },
        onbufferingprogress: function (p) { emit(my, 'buffering', p); },
        onbufferingcomplete: function () { emit(my, 'playing'); },
        onstreamcompleted: function () { emit(my, 'ended'); },
        onerror: function (err) { emit(my, 'error', String(err)); },
        onevent: function () {},
        oncurrentplaytime: function () {},
        onsubtitlechange: function () {},
        ondrmevent: function () {}
      });
      av.setDisplayRect(r.x, r.y, r.w, r.h);
      try { av.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX'); } catch (e) {}
      av.prepareAsync(function () {
        if (my !== token) return;
        try {
          av.play();
          emit(my, 'playing');
        } catch (e) {
          emit(my, 'error', e.message || String(e));
        }
      }, function (err) {
        emit(my, 'error', (err && (err.message || err.name)) || 'Could not open stream');
      });
    } catch (e) {
      emit(my, 'error', e.message || String(e));
    }
  }

  /* ---------- HTML5 fallback (desktop preview) ---------- */
  function bindVideo() {
    if (!videoEl) return;
    videoEl.addEventListener('waiting', function () { listener('buffering', 0); });
    videoEl.addEventListener('playing', function () { listener('playing'); });
    videoEl.addEventListener('ended', function () { listener('ended'); });
    videoEl.addEventListener('error', function () {
      if (curUrl) listener('error', 'This stream cannot play in a desktop browser');
    });
  }

  var hlsLoading = false, hlsWaiters = [];
  function loadHlsJs(cb) {
    if (window.Hls) return cb(true);
    hlsWaiters.push(cb);
    if (hlsLoading) return;
    hlsLoading = true;
    var s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/hls.js@1/dist/hls.min.js';
    s.onload = function () { flush(true); };
    s.onerror = function () { flush(false); };
    document.head.appendChild(s);
    function flush(ok) {
      hlsLoading = false;
      var w = hlsWaiters; hlsWaiters = [];
      for (var i = 0; i < w.length; i++) w[i](ok);
    }
  }

  function startVideo() {
    var p = videoEl.play();
    if (p && p.catch) {
      p.catch(function (err) {
        if (err && err.name === 'NotAllowedError') {
          videoEl.muted = true;
          videoEl.play();
        }
      });
    }
  }

  function html5Play(url, my) {
    if (hls) { try { hls.destroy(); } catch (e) {} hls = null; }
    var isHls = /\.m3u8(\?|$)/i.test(url);
    if (isHls && !videoEl.canPlayType('application/vnd.apple.mpegurl')) {
      loadHlsJs(function (ok) {
        if (my !== token) return;
        if (!ok || !window.Hls || !window.Hls.isSupported()) {
          emit(my, 'error', 'HLS is not supported in this browser');
          return;
        }
        hls = new window.Hls();
        hls.on(window.Hls.Events.ERROR, function (ev, d) {
          if (d && d.fatal) emit(my, 'error', d.details || 'Stream error');
        });
        hls.loadSource(url);
        hls.attachMedia(videoEl);
        startVideo();
      });
    } else {
      videoEl.src = url;
      startVideo();
    }
  }

  /* ---------- public ---------- */
  function play(url, r) {
    var my = ++token;
    curUrl = url;
    paused = false;
    setRect(r);
    listener('buffering', 0);
    if (av) avPlay(url, r, my);
    else if (videoEl) html5Play(url, my);
  }

  function stop() {
    token++;
    curUrl = null;
    paused = false;
    if (av) {
      avReset();
    } else if (videoEl) {
      if (hls) { try { hls.destroy(); } catch (e) {} hls = null; }
      videoEl.pause();
      videoEl.removeAttribute('src');
      try { videoEl.load(); } catch (e) {}
    }
    listener('stopped');
  }

  function togglePause() {
    if (!curUrl) return;
    try {
      if (av) {
        if (paused) av.play(); else av.pause();
      } else if (videoEl) {
        if (paused) startVideo(); else videoEl.pause();
      }
      paused = !paused;
      listener(paused ? 'paused' : 'playing');
    } catch (e) {}
  }

  return {
    init: init,
    play: play,
    stop: stop,
    setRect: setRect,
    togglePause: togglePause,
    isNative: function () { return !!av; },
    isActive: function () { return !!curUrl; }
  };
})();
