/*
 * PairCrypto – small, dependency-free encryption for phone → TV pairing.
 * ChaCha20 for encryption + HMAC-SHA256 for integrity (encrypt-then-MAC).
 * Shared by the TV app and the phone page. Plain ES5 so it runs on older TVs.
 *
 * Sealed format (base64url): nonce(12) || ciphertext || tag(32)
 */
var PairCrypto = (function () {
  'use strict';

  /* ---------- SHA-256 ---------- */
  var K = [], H0 = [];
  (function () {
    function frac(x) { return ((x - Math.floor(x)) * 4294967296) | 0; }
    var n = 2, found = 0;
    while (found < 64) {
      var prime = true;
      for (var f = 2; f * f <= n; f++) if (n % f === 0) { prime = false; break; }
      if (prime) {
        if (found < 8) H0[found] = frac(Math.pow(n, 1 / 2));
        K[found] = frac(Math.pow(n, 1 / 3));
        found++;
      }
      n++;
    }
  })();

  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }

  function sha256(bytes) {
    var l = bytes.length;
    var padded = ((l + 9 + 63) >> 6) << 6;
    var m = new Uint8Array(padded), i;
    m.set(bytes);
    m[l] = 0x80;
    var hi = Math.floor(l / 536870912), lo = (l * 8) >>> 0;
    m[padded - 8] = (hi >>> 24) & 255; m[padded - 7] = (hi >>> 16) & 255;
    m[padded - 6] = (hi >>> 8) & 255;  m[padded - 5] = hi & 255;
    m[padded - 4] = (lo >>> 24) & 255; m[padded - 3] = (lo >>> 16) & 255;
    m[padded - 2] = (lo >>> 8) & 255;  m[padded - 1] = lo & 255;

    var h = H0.slice(), W = new Array(64);
    for (var off = 0; off < padded; off += 64) {
      for (i = 0; i < 16; i++) {
        var p = off + i * 4;
        W[i] = (m[p] << 24) | (m[p + 1] << 16) | (m[p + 2] << 8) | m[p + 3];
      }
      for (i = 16; i < 64; i++) {
        var s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
        var s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
      }
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (i = 0; i < 64; i++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (hh + S1 + ch + K[i] + W[i]) | 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) | 0;
        hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
      h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
    }
    var out = new Uint8Array(32);
    for (i = 0; i < 8; i++) {
      out[i * 4] = (h[i] >>> 24) & 255; out[i * 4 + 1] = (h[i] >>> 16) & 255;
      out[i * 4 + 2] = (h[i] >>> 8) & 255; out[i * 4 + 3] = h[i] & 255;
    }
    return out;
  }

  function concat(a, b) {
    var out = new Uint8Array(a.length + b.length);
    out.set(a); out.set(b, a.length);
    return out;
  }

  function hmac(key, msg) {
    if (key.length > 64) key = sha256(key);
    var k = new Uint8Array(64), ip = new Uint8Array(64), op = new Uint8Array(64), i;
    k.set(key);
    for (i = 0; i < 64; i++) { ip[i] = k[i] ^ 0x36; op[i] = k[i] ^ 0x5c; }
    return sha256(concat(op, sha256(concat(ip, msg))));
  }

  /* ---------- ChaCha20 (RFC 8439 block function) ---------- */
  function chacha20(key, nonce, input, counter) {
    var st = new Uint32Array(16), x = new Uint32Array(16), i;
    st[0] = 0x61707865; st[1] = 0x3320646e; st[2] = 0x79622d32; st[3] = 0x6b206574;
    for (i = 0; i < 8; i++) st[4 + i] = key[i * 4] | (key[i * 4 + 1] << 8) | (key[i * 4 + 2] << 16) | (key[i * 4 + 3] << 24);
    st[12] = counter || 0;
    for (i = 0; i < 3; i++) st[13 + i] = nonce[i * 4] | (nonce[i * 4 + 1] << 8) | (nonce[i * 4 + 2] << 16) | (nonce[i * 4 + 3] << 24);

    function q(a, b, c, d) {
      x[a] += x[b]; x[d] ^= x[a]; x[d] = (x[d] << 16) | (x[d] >>> 16);
      x[c] += x[d]; x[b] ^= x[c]; x[b] = (x[b] << 12) | (x[b] >>> 20);
      x[a] += x[b]; x[d] ^= x[a]; x[d] = (x[d] << 8) | (x[d] >>> 24);
      x[c] += x[d]; x[b] ^= x[c]; x[b] = (x[b] << 7) | (x[b] >>> 25);
    }

    var out = new Uint8Array(input.length), block = new Uint8Array(64);
    for (var pos = 0; pos < input.length; pos += 64) {
      x.set(st);
      for (i = 0; i < 10; i++) {
        q(0, 4, 8, 12); q(1, 5, 9, 13); q(2, 6, 10, 14); q(3, 7, 11, 15);
        q(0, 5, 10, 15); q(1, 6, 11, 12); q(2, 7, 8, 13); q(3, 4, 9, 14);
      }
      for (i = 0; i < 16; i++) {
        var w = (x[i] + st[i]) >>> 0;
        block[i * 4] = w & 255; block[i * 4 + 1] = (w >>> 8) & 255;
        block[i * 4 + 2] = (w >>> 16) & 255; block[i * 4 + 3] = (w >>> 24) & 255;
      }
      var n = Math.min(64, input.length - pos);
      for (i = 0; i < n; i++) out[pos + i] = input[pos + i] ^ block[i];
      st[12] = (st[12] + 1) >>> 0;
    }
    return out;
  }

  /* ---------- encoding helpers ---------- */
  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

  function b64u(bytes) {
    var s = '', i;
    for (i = 0; i < bytes.length; i += 3) {
      var n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
      s += B64.charAt((n >>> 18) & 63) + B64.charAt((n >>> 12) & 63);
      if (i + 1 < bytes.length) s += B64.charAt((n >>> 6) & 63);
      if (i + 2 < bytes.length) s += B64.charAt(n & 63);
    }
    return s;
  }

  function unb64u(str) {
    str = String(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/[=\s]/g, '');
    var out = new Uint8Array(Math.floor(str.length * 3 / 4)), o = 0, buf = 0, bits = 0;
    for (var i = 0; i < str.length; i++) {
      var v = B64.indexOf(str.charAt(i));
      if (v < 0) throw new Error('bad base64');
      buf = (buf << 6) | v; bits += 6;
      if (bits >= 8) { bits -= 8; out[o++] = (buf >>> bits) & 255; }
    }
    return out.subarray(0, o);
  }

  function utf8(str) {
    var s = unescape(encodeURIComponent(str)), out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }

  function fromUtf8(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return decodeURIComponent(escape(s));
  }

  function randomBytes(n) {
    var out = new Uint8Array(n);
    var c = window.crypto || window.msCrypto;
    if (c && c.getRandomValues) {
      c.getRandomValues(out);
    } else {
      // Very old engines only. Not cryptographically strong.
      for (var i = 0; i < n; i++) out[i] = Math.floor(Math.random() * 256);
    }
    return out;
  }

  /* ---------- seal / open ---------- */
  function subkeys(key) {
    return { enc: hmac(key, utf8('tuner-enc-v1')), mac: hmac(key, utf8('tuner-mac-v1')) };
  }

  function seal(key, obj) {
    var k = subkeys(key);
    var nonce = randomBytes(12);
    var ct = chacha20(k.enc, nonce, utf8(JSON.stringify(obj)), 1);
    var body = concat(nonce, ct);
    return b64u(concat(body, hmac(k.mac, body)));
  }

  function open(key, str) {
    try {
      var all = unb64u(str);
      if (all.length < 12 + 32) return null;
      var body = all.subarray(0, all.length - 32), tag = all.subarray(all.length - 32);
      var k = subkeys(key);
      var expect = hmac(k.mac, body), diff = 0;
      for (var i = 0; i < 32; i++) diff |= expect[i] ^ tag[i];
      if (diff !== 0) return null;
      var pt = chacha20(k.enc, body.subarray(0, 12), body.subarray(12), 1);
      return JSON.parse(fromUtf8(pt));
    } catch (e) {
      return null;
    }
  }

  return {
    sha256: sha256, hmac: hmac, chacha20: chacha20,
    b64u: b64u, unb64u: unb64u, utf8: utf8,
    randomBytes: randomBytes, seal: seal, open: open
  };
})();

if (typeof module !== 'undefined') module.exports = PairCrypto;
