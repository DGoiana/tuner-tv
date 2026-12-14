/*
 * Phone pairing: the TV shows a QR code holding a one-time channel name and
 * a secret key (in the URL #fragment, which browsers never send to servers).
 * The phone page encrypts the playlist with that key and posts it to the relay;
 * the TV polls the relay, decrypts, and replies with an encrypted "ack".
 */
var Pair = (function () {
  'use strict';

  var cfg = window.TUNER_CONFIG || {};
  var relay = String(cfg.relay || 'https://ntfy.sh').replace(/\/+$/, '');
  var POLL_MS = 5000, BACKOFF_MS = 15000;

  var session = null;      // { topic, key }
  var since = 'all';
  var seen = {};
  var timer = null, xhr = null, running = false;
  var onPayload = function () {};
  var onState = function () {};

  function enabled() { return !!cfg.pairPage; }

  function ensureSession() {
    if (session) return session;
    var rnd = PairCrypto.randomBytes(15);
    session = {
      topic: 'tuner_' + PairCrypto.b64u(rnd),
      key: PairCrypto.randomBytes(32)
    };
    since = 'all';
    seen = {};
    return session;
  }

  function pairUrl() {
    var s = ensureSession();
    var url = cfg.pairPage + '#p=' + s.topic + '.' + PairCrypto.b64u(s.key);
    if (relay !== 'https://ntfy.sh') url += '&r=' + encodeURIComponent(relay);
    return url;
  }

  function schedule(ms) {
    clearTimeout(timer);
    if (running) timer = setTimeout(poll, ms);
  }

  function poll() {
    if (!running) return;
    var s = ensureSession();
    xhr = new XMLHttpRequest();
    var req = xhr;
    try {
      req.open('GET', relay + '/' + s.topic + '/json?poll=1&since=' + encodeURIComponent(since), true);
      req.timeout = 15000;
      req.onreadystatechange = function () {
        if (req.readyState !== 4 || req !== xhr) return;
        if (req.status >= 200 && req.status < 300) {
          onState('waiting');
          handleLines(req.responseText || '');
          schedule(POLL_MS);
        } else {
          onState('offline');
          schedule(BACKOFF_MS);
        }
      };
      req.ontimeout = function () { if (req === xhr) { onState('offline'); schedule(BACKOFF_MS); } };
      req.send();
    } catch (e) {
      onState('offline');
      schedule(BACKOFF_MS);
    }
  }

  function handleLines(text) {
    var lines = text.split('\n');
    for (var i = 0; i < lines.length; i++) {
      if (!lines[i]) continue;
      var msg;
      try { msg = JSON.parse(lines[i]); } catch (e) { continue; }
      if (!msg || msg.event !== 'message' || !msg.id || seen[msg.id]) continue;
      seen[msg.id] = true;
      since = msg.id;
      var payload = PairCrypto.open(session.key, msg.message || '');
      if (payload && payload.kind === 'playlist') {
        var reply = onPayload(payload);
        send({ kind: 'ack', ok: !!(reply && reply.ok), name: reply && reply.name, error: reply && reply.error });
      }
    }
  }

  function send(obj) {
    if (!session) return;
    try {
      var x = new XMLHttpRequest();
      x.open('POST', relay + '/' + session.topic, true);
      x.send(PairCrypto.seal(session.key, obj));
    } catch (e) {}
  }

  function start(handlers) {
    if (!enabled()) return false;
    onPayload = handlers.onPayload || onPayload;
    onState = handlers.onState || onState;
    ensureSession();
    if (!running) {
      running = true;
      poll();
    }
    return true;
  }

  function stop() {
    running = false;
    clearTimeout(timer);
    if (xhr) { try { xhr.abort(); } catch (e) {} xhr = null; }
  }

  return { enabled: enabled, start: start, stop: stop, url: pairUrl };
})();
