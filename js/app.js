/*
 * Tuner – IPTV player for Samsung Tizen TVs.
 * Zones: 'groups' | 'search' | 'channels' | 'full' | 'settings'
 */
(function () {
  'use strict';

  var K = {
    LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13,
    BACK: 10009, CH_UP: 427, CH_DOWN: 428, PAGE_UP: 33, PAGE_DOWN: 34,
    PLAY: 415, PAUSE: 19, PLAYPAUSE: 10252, STOP: 413,
    RED: 403, GREEN: 404, YELLOW: 405, BLUE: 406, INFO: 457,
    IME_DONE: 65376, IME_CANCEL: 65385
  };
  var ON_TV = !!(window.tizen && window.tizen.tvinputdevice);

  var PREVIEW = { x: 1120, y: 150, w: 720, h: 405 };
  var FULL = { x: 0, y: 0, w: 1920, h: 1080 };
  var GROUP_ROW = 60, GROUP_ROWS = 14, CHAN_ROW = 76, CHAN_ROWS = 10;
  var LONG_PRESS_MS = 700, ZAP_DELAY = 450, NUM_DELAY = 1600, OSD_MS = 5000;

  // Public test streams so the app can be tried without a provider.
  var DEMO_M3U = [
    '#EXTM3U',
    '#EXTINF:-1 tvg-id="mux" group-title="Test streams",Mux test stream (HLS)',
    'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    '#EXTINF:-1 tvg-id="apple" group-title="Test streams",Apple BipBop (HLS adaptive)',
    'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_ts/master.m3u8',
    '#EXTINF:-1 tvg-id="akamai" group-title="Test streams",Akamai live test (HLS)',
    'https://cph-p2p-msl.akamaized.net/hls/live/2000341/test/master.m3u8'
  ].join('\n');

  var ICONS = {
    search: '<svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M15.5 15.5L21 21" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
    all: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7.6" height="7.6" rx="1.8" fill="currentColor"/><rect x="13.4" y="3" width="7.6" height="7.6" rx="1.8" fill="currentColor"/><rect x="3" y="13.4" width="7.6" height="7.6" rx="1.8" fill="currentColor"/><rect x="13.4" y="13.4" width="7.6" height="7.6" rx="1.8" fill="currentColor"/></svg>',
    fav: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 2.6l2.85 5.95 6.55.82-4.8 4.53 1.22 6.5L12 17.25 6.18 20.4l1.22-6.5-4.8-4.53 6.55-.82z"/></svg>',
    recent: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M12 7.2V12l3.4 2.2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    settings: '<svg viewBox="0 0 24 24"><path d="M3.5 7h9M18.5 7h2M3.5 17h3M12.5 17h8" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="15.5" cy="7" r="2.6" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="9.5" cy="17" r="2.6" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>'
  };

  var S = {
    playlists: Store.get('playlists', []),
    activeId: Store.get('activeId', null),
    channels: [],
    keyIndex: {},
    groups: [],
    groupSel: 1,
    view: [],
    zone: 'groups',
    playing: -1,
    prevPlaying: -1,
    status: 'stopped',
    full: false,
    query: '',
    loading: false
  };

  var groupList, chanList;
  var timers = {};
  var press = null;
  var numBuf = '';
  var lastBack = 0;
  var pendingZap = -1;

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function initials(name) {
    var w = String(name).replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
    if (!w.length) return '';
    return (w.length > 1 ? w[0].charAt(0) + w[1].charAt(0) : w[0].substring(0, 2)).toUpperCase();
  }
  function later(name, ms, fn) {
    clearTimeout(timers[name]);
    timers[name] = setTimeout(fn, ms);
  }
  function hostOf(url) {
    var m = /^[a-z]+:\/\/([^\/:?#]+)/i.exec(url || '');
    return m ? m[1] : url;
  }

  /* ================= storage helpers ================= */
  function activePlaylist() {
    for (var i = 0; i < S.playlists.length; i++) if (S.playlists[i].id === S.activeId) return S.playlists[i];
    return null;
  }
  function savePlaylists() {
    Store.set('playlists', S.playlists);
    Store.set('activeId', S.activeId);
  }
  function favKeys() { return Store.get('fav.' + S.activeId, []); }
  function recentKeys() { return Store.get('recent.' + S.activeId, []); }
  function isFav(c) { return favKeys().indexOf(c.key) >= 0; }

  function keysToIdx(keys) {
    var out = [];
    for (var i = 0; i < keys.length; i++) {
      var ci = S.keyIndex[keys[i]];
      if (ci != null) out.push(ci);
    }
    return out;
  }

  function pushRecent(key) {
    var r = recentKeys().filter(function (k) { return k !== key; });
    r.unshift(key);
    Store.set('recent.' + S.activeId, r.slice(0, 40));
  }

  /* ================= toast / loading / clock ================= */
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.className = 'show';
    later('toast', 2800, function () { t.className = ''; });
  }
  function showLoading(text) {
    S.loading = true;
    $('loading-text').textContent = text;
    $('loading').className = 'show';
  }
  function hideLoading() {
    S.loading = false;
    $('loading').className = '';
  }
  function tickClock() {
    var d = new Date();
    var h = d.getHours(), m = d.getMinutes();
    $('clock').textContent = (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }

  /* ================= groups & views ================= */
  function buildGroups() {
    var g = [
      { type: 'search', name: 'Search' },
      { type: 'all', name: 'All channels', count: S.channels.length },
      { type: 'fav', name: 'Favorites' },
      { type: 'recent', name: 'Recently watched' },
      { type: 'settings', name: 'Settings' }
    ];
    var map = {}, order = [], i, name;
    for (i = 0; i < S.channels.length; i++) {
      name = S.channels[i].group || 'Uncategorized';
      if (!map[name]) { map[name] = []; order.push(name); }
      map[name].push(i);
    }
    for (i = 0; i < order.length; i++) {
      g.push({ type: 'group', name: order[i], idx: map[order[i]], count: map[order[i]].length, first: i === 0 });
    }
    S.groups = g;
  }

  function viewFor(g) {
    var out = [], i;
    switch (g.type) {
      case 'all':
        for (i = 0; i < S.channels.length; i++) out.push(i);
        return out;
      case 'fav': return keysToIdx(favKeys());
      case 'recent': return keysToIdx(recentKeys());
      case 'group': return g.idx.slice();
      case 'search':
        var q = S.query.toLowerCase().replace(/^\s+|\s+$/g, '');
        if (!q) return out;
        for (i = 0; i < S.channels.length; i++) {
          if (S.channels[i].name.toLowerCase().indexOf(q) >= 0) out.push(i);
        }
        return out;
      default: return out;
    }
  }

  function curGroup() { return S.groups[S.groupSel] || { type: 'all', name: '' }; }

  function applyGroup(i, focusCi) {
    S.groupSel = i;
    var g = curGroup();
    S.view = viewFor(g);
    var target = focusCi != null ? focusCi : S.playing;
    var f = S.view.indexOf(target);
    chanList.setItems(S.view, f >= 0 ? f : 0);
    updateListHead();
    groupList.refresh();
  }

  function updateListHead() {
    var g = curGroup();
    $('list-title').textContent = g.name;
    $('list-count').textContent = g.type === 'settings' ? '' : (S.view.length + (S.view.length === 1 ? ' channel' : ' channels'));
    var col = $('channels-col');
    if (g.type === 'search') col.className = 'searching'; else col.className = '';
  }

  function renderGroup(g) {
    var count = g.count;
    if (g.type === 'fav') count = keysToIdx(favKeys()).length;
    else if (g.type === 'recent') count = keysToIdx(recentKeys()).length;
    else if (g.type === 'search' || g.type === 'settings') count = null;
    var ico = ICONS[g.type] ? '<span class="ico">' + ICONS[g.type] + '</span>' : '<span class="ico blank"></span>';
    return ico + '<span class="gname">' + esc(g.name) + '</span>' +
      (count != null ? '<span class="gcount">' + count + '</span>' : '');
  }

  function renderChannel(ci) {
    var c = S.channels[ci];
    var logo = '<span class="logo"><b>' + esc(initials(c.name)) + '</b>' +
      (c.logo ? '<img src="' + esc(c.logo) + '" onload="this.parentNode.className+=\' ok\'" onerror="this.parentNode.removeChild(this)">' : '') +
      '</span>';
    return '<span class="num">' + c.num + '</span>' + logo +
      '<span class="cname">' + esc(c.name) + '</span>' +
      (isFav(c) ? '<span class="star">' + ICONS.fav + '</span>' : '') +
      (ci === S.playing ? '<span class="live"><i></i><i></i><i></i></span>' : '');
  }

  function emptyText() {
    var g = curGroup();
    if (!S.channels.length) return 'No playlist loaded.<br>Open <b>Playlists &amp; settings</b> to add one.';
    switch (g.type) {
      case 'fav': return 'No favorites yet.<br>Hold <b>OK</b> on a channel (or press the yellow button) to add it here.';
      case 'recent': return 'Channels you watch will show up here.';
      case 'search': return S.query ? 'No channels match “' + esc(S.query) + '”.' : 'Press <b>OK</b> on the search box and type a channel name.';
      case 'settings': return 'Press <b>OK</b> to add, switch or remove playlists.';
      default: return 'This group is empty.';
    }
  }

  /* ================= zones & hints ================= */
  function setZone(z) {
    S.zone = z;
    groupList.setActive(z === 'groups');
    chanList.setActive(z === 'channels');
    $('search-box').className = z === 'search' ? 'focused' : '';
    updateHints();
  }

  function hint(key, label, cls) {
    return '<span class="h"><span class="k' + (cls ? ' ' + cls : '') + '">' + key + '</span>' + label + '</span>';
  }

  function updateHints() {
    var h;
    if (S.zone === 'channels') h = hint('OK', 'Play') + hint('OK OK', 'Full screen') + hint('HOLD OK', 'Favorite');
    else if (S.zone === 'search') h = hint('OK', 'Type') + hint('&#9660;', 'Results');
    else h = hint('OK', 'Open') + hint('0–9', 'Go to channel') + hint('BACK', 'Exit');
    $('hints').innerHTML = h;
  }

  /* ================= info / status ================= */
  function setStageMsg(html) {
    var el = $('stage-msg');
    if (html) { el.innerHTML = html; el.className = 'show'; }
    else { el.className = ''; el.innerHTML = ''; }
  }

  function statusText() {
    switch (S.status) {
      case 'buffering': return S.bufPct > 0 ? 'Buffering ' + S.bufPct + '%' : 'Connecting…';
      case 'playing': return 'Live';
      case 'paused': return 'Paused';
      case 'error': return 'Stream unavailable';
      case 'ended': return 'Stream ended';
      default: return 'Stopped';
    }
  }

  function updateInfo() {
    var c = S.channels[S.playing];
    var logo = $('info-logo');
    if (!c) {
      $('info-label').textContent = 'Preview';
      $('info-name').textContent = 'Nothing playing';
      $('info-meta').textContent = S.channels.length ? 'Pick a channel and press OK' : '';
      logo.style.display = 'none';
      $('info-status').className = '';
      $('info-status').innerHTML = '';
      if (!S.full) setStageMsg(S.channels.length ? 'Select a channel and press <b>OK</b> to watch' : '');
      return;
    }
    $('info-label').textContent = 'Now playing';
    $('info-name').textContent = c.name;
    $('info-meta').textContent = 'Channel ' + c.num + (c.group ? '  ·  ' + c.group : '');
    if (c.logo) {
      logo.innerHTML = '<img src="' + esc(c.logo) + '" onerror="this.parentNode.style.display=\'none\'">';
      logo.style.display = 'block';
    } else {
      logo.style.display = 'none';
    }
    var cls = S.status === 'playing' ? 'live' : S.status === 'error' ? 'error' : S.status === 'buffering' ? 'buffering' : '';
    $('info-status').className = cls;
    $('info-status').innerHTML = '<span class="dot"></span>' + esc(statusText());

    if (S.status === 'buffering') setStageMsg(statusText());
    else if (S.status === 'error') setStageMsg('<span class="big">Stream unavailable</span>The channel may be offline, or your provider blocked the connection.');
    else if (S.status === 'ended') setStageMsg('Stream ended');
    else setStageMsg('');

    $('osd-status').textContent = statusText();
    $('osd-status').style.color = S.status === 'error' ? 'var(--err)' : S.status === 'playing' ? 'var(--live)' : 'var(--accent)';
  }

  function onPlayerStatus(state, value) {
    if (state === 'stopped') { S.status = 'stopped'; return; }
    S.status = state;
    S.bufPct = state === 'buffering' ? (value | 0) : 0;
    if (state === 'error' && window.console) console.log('[Tuner] playback error:', value);
    updateInfo();
    if (S.full && state === 'error') showOSD(S.playing, true);
  }

  /* ================= playback ================= */
  function playChannel(ci, full) {
    var c = S.channels[ci];
    if (!c) return;
    if (S.playing !== ci && S.playing >= 0) S.prevPlaying = S.playing;
    S.playing = ci;
    pushRecent(c.key);
    Store.set('last.' + S.activeId, c.key);
    S.status = 'buffering';
    S.bufPct = 0;
    Player.play(c.url, full || S.full ? FULL : PREVIEW);
    updateInfo();
    chanList.refresh();
    groupList.refresh();
    if (full && !S.full) enterFull();
    else if (S.full) showOSD(ci);
  }

  function enterFull() {
    if (S.playing < 0) return;
    S.full = true;
    document.body.classList.add('fullscreen');
    document.documentElement.classList.add('fullscreen');
    Player.setRect(FULL);
    setZone('full');
    updateInfo();
    showOSD(S.playing);
  }

  function exitFull() {
    if (pendingZap >= 0) { clearTimeout(timers.zap); var z = pendingZap; pendingZap = -1; playChannel(z, false); }
    S.full = false;
    document.body.classList.remove('fullscreen');
    document.documentElement.classList.remove('fullscreen');
    hideOSD();
    Player.setRect(PREVIEW);
    var f = S.view.indexOf(S.playing);
    if (f >= 0) chanList.setFocus(f);
    chanList.refresh();
    setZone(S.view.length ? 'channels' : 'groups');
    updateInfo();
  }

  function showOSD(ci, sticky) {
    var c = S.channels[ci];
    if (!c) return;
    $('osd-num').textContent = 'CHANNEL ' + c.num;
    $('osd-name').textContent = c.name;
    $('osd-meta').textContent = (c.group || '') + (isFav(c) ? '   ★ Favorite' : '');
    var lg = $('osd-logo');
    if (c.logo) { lg.innerHTML = '<img src="' + esc(c.logo) + '" onerror="this.parentNode.style.display=\'none\'">'; lg.style.display = 'block'; }
    else lg.style.display = 'none';
    $('osd-status').textContent = ci === S.playing ? statusText() : '…';
    $('osd').className = 'show';
    clearTimeout(timers.osd);
    if (!sticky) timers.osd = setTimeout(hideOSD, OSD_MS);
  }
  function hideOSD() { clearTimeout(timers.osd); $('osd').className = ''; }

  function zap(delta) {
    var list = S.view.indexOf(S.playing) >= 0 ? S.view : null;
    var base = pendingZap >= 0 ? pendingZap : S.playing;
    var next;
    if (list) {
      var p = list.indexOf(base);
      if (p < 0) p = list.indexOf(S.playing);
      next = list[(p + delta + list.length) % list.length];
    } else {
      next = (base + delta + S.channels.length) % S.channels.length;
    }
    pendingZap = next;
    showOSD(next);
    later('zap', ZAP_DELAY, function () {
      var z = pendingZap; pendingZap = -1;
      if (z >= 0) {
        playChannel(z, true);
        var f = S.view.indexOf(z);
        if (f >= 0) chanList.setFocus(f);
      }
    });
  }

  function toggleFav(ci) {
    var c = S.channels[ci];
    if (!c) return;
    var f = favKeys(), i = f.indexOf(c.key);
    if (i >= 0) { f.splice(i, 1); toast('Removed from Favorites'); }
    else { f.push(c.key); toast('★  Added ' + c.name + ' to Favorites'); }
    Store.set('fav.' + S.activeId, f);
    if (curGroup().type === 'fav') {
      var keep = chanList.focus;
      applyGroup(S.groupSel);
      chanList.setFocus(Math.min(keep, S.view.length - 1));
    }
    chanList.refresh();
    groupList.refresh();
    if (S.full) showOSD(ci);
  }

  /* ================= number entry ================= */
  function numberKey(d) {
    if (!S.channels.length) return;
    if (numBuf.length >= 5) numBuf = '';
    numBuf += String(d);
    $('numentry').textContent = numBuf;
    $('numentry').className = 'show';
    later('num', NUM_DELAY, commitNumber);
  }
  function commitNumber() {
    var n = parseInt(numBuf, 10);
    numBuf = '';
    $('numentry').className = '';
    if (!(n >= 1 && n <= S.channels.length)) { toast('No channel ' + (isNaN(n) ? '' : n)); return; }
    var ci = n - 1;
    if (S.full) { playChannel(ci, true); return; }
    if (S.view.indexOf(ci) < 0) { groupList.setFocus(1); applyGroup(1, ci); }
    chanList.setFocus(S.view.indexOf(ci));
    setZone('channels');
    playChannel(ci, false);
  }

  /* ================= playlist loading ================= */
  function xtreamUrl(pl) {
    return pl.server + '/get.php?username=' + encodeURIComponent(pl.user) +
      '&password=' + encodeURIComponent(pl.pass) +
      '&type=m3u_plus&output=' + (pl.fmt === 'hls' ? 'm3u8' : 'ts');
  }

  function httpGet(url, cb) {
    var x = new XMLHttpRequest(), done = false;
    function finish(err, text) { if (done) return; done = true; cb(err, text); }
    try {
      x.open('GET', url, true);
      x.timeout = 60000;
      x.onreadystatechange = function () {
        if (x.readyState !== 4) return;
        if ((x.status >= 200 && x.status < 300) || (x.status === 0 && x.responseText)) finish(null, x.responseText);
        else finish(x.status ? 'server answered HTTP ' + x.status : 'network error');
      };
      x.ontimeout = function () { finish('request timed out'); };
      x.send();
    } catch (e) {
      finish(e.message || 'request failed');
    }
  }

  function fetchPlaylist(pl, cb) {
    if (pl.type === 'demo') return setTimeout(function () { cb(null, DEMO_M3U); }, 0);
    httpGet(pl.type === 'xtream' ? xtreamUrl(pl) : pl.url, cb);
  }

  function setChannels(list) {
    S.channels = list;
    S.keyIndex = {};
    for (var i = 0; i < list.length; i++) S.keyIndex[list[i].key] = i;
    S.playing = -1;
    S.prevPlaying = -1;
    S.query = '';
    $('search-input').value = '';
    buildGroups();
    groupList.setItems(S.groups, 1);
    applyGroup(1);
  }

  function loadActive() {
    var pl = activePlaylist();
    Player.stop();
    S.playing = -1;
    if (!pl) {
      setChannels([]);
      $('hdr-playlist').textContent = '';
      updateInfo();
      openSettings(true);
      return;
    }
    $('hdr-playlist').textContent = pl.name;
    showLoading('Loading ' + pl.name + '…');
    fetchPlaylist(pl, function (err, text) {
      if (err) {
        hideLoading();
        setChannels([]);
        updateInfo();
        toast('Could not load playlist: ' + err);
        openSettings(false);
        return;
      }
      $('loading-text').textContent = 'Reading channels…';
      setTimeout(function () {
        var list = M3U.parse(text, { liveOnly: pl.type === 'xtream' });
        hideLoading();
        setChannels(list);
        if (!list.length) {
          updateInfo();
          toast('No channels found in this playlist');
          openSettings(false);
          return;
        }
        toast(list.length + ' channels loaded');
        var last = Store.get('last.' + S.activeId, null);
        var ci = last != null ? S.keyIndex[last] : null;
        if (ci != null) {
          chanList.setFocus(S.view.indexOf(ci));
          setZone('channels');
          playChannel(ci, false);
        } else {
          setZone('channels');
          updateInfo();
        }
      }, 30);
    });
  }

  /* ================= settings ================= */
  var SET = { fmt: 'ts', mode: 'm3u', manual: false, draft: {}, confirmDel: null, prevZone: 'groups' };

  function field(id, placeholder, type) {
    return '<input class="focusable" id="' + id + '" type="' + (type || 'text') + '" placeholder="' + esc(placeholder) + '" autocomplete="off">';
  }

  function renderSettings(firstRun) {
    // keep anything already typed when the screen is redrawn
    var inputs = $('settings-body').querySelectorAll('input'), i;
    for (i = 0; i < inputs.length; i++) SET.draft[inputs[i].id] = inputs[i].value;

    var pairing = Pair.enabled();
    var manual = SET.manual || !pairing;
    var h = '<h1>' + (firstRun ? 'Welcome to Tuner' : 'Settings') + '</h1>' +
      '<p class="sub">' + (firstRun ? 'Add your IPTV playlist to start watching.' : 'Playlists, phone setup and theme.') + '</p>';

    if (pairing) {
      h += '<div class="pair-card"><div class="qr-box"><canvas id="pair-qr"></canvas></div>' +
        '<div class="pair-text"><div class="pair-title">Scan with your phone</div>' +
        '<p>Open the link, paste your playlist link or Xtream login, and it appears here in a few seconds.</p>' +
        '<p class="pair-small">Encrypted on your phone. Only this TV can read it.</p>' +
        '<div id="pair-status"><span class="dot"></span><span id="pair-status-text">Connecting…</span></div></div></div>';
    }

    if (S.playlists.length) {
      h += '<h2>Your playlists</h2>';
      for (i = 0; i < S.playlists.length; i++) {
        var pl = S.playlists[i];
        var kind = pl.type === 'xtream' ? 'Xtream' : pl.type === 'demo' ? 'Demo' : 'M3U';
        h += '<div class="row2">' +
          '<div class="focusable btn pl" data-act="use" data-id="' + pl.id + '">' +
          (pl.id === S.activeId ? '<span class="pl-active"></span>' : '') +
          '<span class="pl-name">' + esc(pl.name) + '</span><span class="pl-meta">' + kind + '</span></div>' +
          '<div class="focusable btn danger" data-act="del" data-id="' + pl.id + '">Remove</div></div>';
      }
    }

    if (manual) {
      h += '<h2>' + (pairing ? 'Type it with the remote' : 'Add a playlist') + '</h2>' +
        '<div class="row2">' +
        '<div class="focusable btn seg' + (SET.mode === 'm3u' ? ' on' : '') + '" data-act="mode" data-mode="m3u">M3U link</div>' +
        '<div class="focusable btn seg' + (SET.mode === 'xt' ? ' on' : '') + '" data-act="mode" data-mode="xt">Xtream Codes</div></div>';
      if (SET.mode === 'm3u') {
        h += field('m3u-url', 'Playlist link, e.g. http://provider.com/playlist.m3u', 'url') +
          field('m3u-name', 'Name (optional)') +
          '<div class="focusable btn primary" data-act="add-m3u">Add playlist</div>';
      } else {
        h += field('xt-server', 'Server, e.g. http://provider.com:8080', 'url') +
          '<div class="row2">' + field('xt-user', 'Username') + field('xt-pass', 'Password', 'password') + '</div>' +
          '<div class="focusable btn" data-act="fmt" id="fmt-btn">' + fmtLabel() + '</div>' +
          '<div class="focusable btn primary" data-act="add-xt">Add account</div>';
      }
    }

    h += '<h2>Theme</h2><div class="row2">';
    for (i = 0; i < THEMES.length; i++) {
      var th = THEMES[i];
      h += '<div class="focusable btn seg' + (th.id === currentTheme ? ' on' : '') + '" data-act="theme" data-theme="' + th.id + '">' +
        '<span class="sw" style="background:' + th.color + '"></span>' + th.name + '</div>';
    }
    h += '</div>';

    h += '<h2>Welcome animation</h2>' +
      '<div class="row2"><div class="focusable btn seg' + (welcomeOn() ? ' on' : '') + '" data-act="welcome-toggle">' + (welcomeOn() ? 'On' : 'Off') + '</div>' +
      field('welcome-name', 'Your name') +
      '<div class="focusable btn" data-act="welcome-play">Play it now</div></div>';

    h += '<h2>More</h2>';
    if (!manual) h += '<div class="focusable btn ghost" data-act="manual">Type it with the remote instead</div>';
    h += '<div class="focusable btn ghost" data-act="demo">Try the demo channels</div>';
    if (S.channels.length) h += '<div class="focusable btn ghost" data-act="close">Back to TV</div>';

    $('settings-body').innerHTML = h;
    for (var id in SET.draft) {
      if (SET.draft.hasOwnProperty(id) && $(id)) $(id).value = SET.draft[id];
    }
    if ($('welcome-name') && SET.draft['welcome-name'] == null) $('welcome-name').value = welcomeName();
    drawPairCard();
  }

  /* ================= welcome intro ================= */
  var CFG = window.TUNER_CONFIG || {};

  function welcomeOn() { return Store.get('welcomeOn', CFG.welcome !== false); }
  function welcomeName() { return Store.get('welcomeName', CFG.welcomeName || ''); }

  function playWelcome() {
    var root = document.documentElement;
    var name = welcomeName().replace(/^\s+|\s+$/g, '');
    var second = name ? name + '.' : 'welcome.';
    $('w-name').textContent = second;
    var longest = Math.max(6, second.length);
    $('w-words').style.fontSize = Math.min(240, Math.floor(1700 / (longest * 0.62))) + 'px';
    root.classList.remove('welcome', 'welcome-skip');
    void root.offsetWidth; // restart the CSS animations
    root.classList.add('welcome');
    S.welcome = true;
    clearTimeout(timers.welcome);
    timers.welcome = setTimeout(function () { endWelcome(false); }, 4500);
  }

  function endWelcome(skip) {
    if (!S.welcome) return;
    S.welcome = false;
    clearTimeout(timers.welcome);
    var root = document.documentElement;
    if (skip) {
      root.classList.add('welcome-skip');
      setTimeout(function () { root.classList.remove('welcome', 'welcome-skip'); }, 380);
    } else {
      root.classList.remove('welcome');
    }
  }

  /* ================= themes ================= */
  var THEMES = [
    { id: 'midnight', name: 'Midnight', color: '#8b9bff' },
    { id: 'ocean', name: 'Ocean', color: '#39d9c0' },
    { id: 'berry', name: 'Berry', color: '#ff7aa2' },
    { id: 'graphite', name: 'Graphite', color: '#f4f4f5' }
  ];
  var currentTheme = 'midnight';

  function applyTheme(id, save) {
    var ok = false, root = document.documentElement, i;
    for (i = 0; i < THEMES.length; i++) {
      root.classList.remove('theme-' + THEMES[i].id);
      if (THEMES[i].id === id) ok = true;
    }
    if (!ok) id = 'midnight';
    if (id !== 'midnight') root.classList.add('theme-' + id);
    currentTheme = id;
    if (save) Store.set('theme', id);
  }

  /* ================= phone pairing ================= */
  var pairState = 'connecting';

  function drawPairCard() {
    var canvas = $('pair-qr');
    if (!canvas) return;
    try { QR.drawToCanvas(canvas, Pair.url(), 300); }
    catch (e) { canvas.parentNode.innerHTML = '<div class="qr-err">QR code unavailable</div>'; }
    setPairState(pairState);
  }

  function setPairState(state) {
    pairState = state;
    var el = $('pair-status'), txt = $('pair-status-text');
    if (!el || !txt) return;
    el.className = state;
    txt.textContent = state === 'waiting' ? 'Waiting for your phone…' :
      state === 'offline' ? 'Can\'t reach the relay. Check the TV\'s internet connection.' :
      state === 'received' ? 'Received from your phone. Loading…' : 'Connecting…';
  }

  function startPairing() {
    Pair.start({
      onPayload: receivePlaylist,
      onState: function (st) { if (pairState !== 'received') setPairState(st); }
    });
  }

  function receivePlaylist(p) {
    var pl, existing = null, i, name;
    if (p.type === 'xtream') {
      var server = String(p.server || '').replace(/^\s+|\s+$/g, '').replace(/\/+$/, '');
      if (server && !/^https?:\/\//i.test(server)) server = 'http://' + server;
      var user = String(p.user || ''), pass = String(p.pass || '');
      if (!server || !user || !pass) return { ok: false, error: 'Server, username and password are all needed' };
      pl = { type: 'xtream', server: server, user: user, pass: pass, fmt: p.fmt === 'hls' ? 'hls' : 'ts',
        name: String(p.name || '') || (user + ' @ ' + hostOf(server)) };
      for (i = 0; i < S.playlists.length; i++) {
        if (S.playlists[i].type === 'xtream' && S.playlists[i].server === server && S.playlists[i].user === user) existing = S.playlists[i];
      }
    } else {
      var url = String(p.url || '').replace(/^\s+|\s+$/g, '');
      if (!/^https?:\/\/\S+$/i.test(url)) return { ok: false, error: 'That doesn\'t look like a playlist link' };
      pl = { type: 'url', url: url, name: String(p.name || '') || hostOf(url) };
      for (i = 0; i < S.playlists.length; i++) {
        if (S.playlists[i].type === 'url' && S.playlists[i].url === url) existing = S.playlists[i];
      }
    }
    if (existing) {
      for (var f in pl) if (pl.hasOwnProperty(f)) existing[f] = pl[f];
      S.activeId = existing.id;
      name = existing.name;
    } else {
      pl.id = 'p' + Date.now();
      S.playlists.push(pl);
      S.activeId = pl.id;
      name = pl.name;
    }
    savePlaylists();
    setPairState('received');
    toast('Playlist received from your phone');
    setTimeout(function () {
      if (S.zone === 'settings') closeSettings();
      setPairState('waiting');
      loadActive();
    }, 700);
    return { ok: true, name: name };
  }

  function fmtLabel() {
    return 'Format: ' + (SET.fmt === 'hls' ? 'HLS (.m3u8)' : 'MPEG-TS (.ts)');
  }

  function settingsEls() {
    return Array.prototype.slice.call($('settings-body').querySelectorAll('.focusable'));
  }

  function setSettingFocus(el) {
    var els = settingsEls();
    for (var i = 0; i < els.length; i++) els[i].classList.remove('focused');
    if (!el) return;
    el.classList.add('focused');
    // keep in view
    var panel = $('settings-body');
    var pr = panel.getBoundingClientRect(), er = el.getBoundingClientRect();
    if (er.bottom > pr.bottom - 60) panel.scrollTop += er.bottom - pr.bottom + 60;
    else if (er.top < pr.top + 60) panel.scrollTop -= pr.top + 60 - er.top;
    if (SET.confirmDel && el.getAttribute('data-id') !== SET.confirmDel) resetDeleteConfirm();
  }

  function focusedSetting() { return $('settings-body').querySelector('.focused'); }

  function settingsMove(dir) {
    var els = settingsEls(), cur = focusedSetting();
    var i = els.indexOf(cur);
    if (i < 0) { setSettingFocus(els[0]); return; }
    var top = function (el) { return Math.round(el.getBoundingClientRect().top); };
    var t = top(cur), j;
    if (dir === 'left' || dir === 'right') {
      j = i + (dir === 'right' ? 1 : -1);
      if (els[j] && Math.abs(top(els[j]) - t) < 6) setSettingFocus(els[j]);
      return;
    }
    if (dir === 'down') {
      for (j = i + 1; j < els.length; j++) if (top(els[j]) > t + 6) { setSettingFocus(els[j]); return; }
    } else {
      for (j = i - 1; j >= 0; j--) {
        if (top(els[j]) < t - 6) {
          var rowTop = top(els[j]);
          while (j > 0 && Math.abs(top(els[j - 1]) - rowTop) < 6) j--;
          setSettingFocus(els[j]);
          return;
        }
      }
      $('settings-body').scrollTop = 0;
    }
  }

  function resetDeleteConfirm() {
    SET.confirmDel = null;
    var els = $('settings-body').querySelectorAll('[data-act="del"]');
    for (var i = 0; i < els.length; i++) els[i].textContent = 'Remove';
  }

  function openSettings(firstRun) {
    if (S.zone !== 'settings') SET.prevZone = S.zone === 'full' ? 'channels' : S.zone;
    S.zone = 'settings';
    renderSettings(firstRun);
    $('settings').className = 'show';
    $('settings-body').scrollTop = 0;
    var first = $('settings-body').querySelector(S.playlists.length || Pair.enabled() ? '.focusable' : '#m3u-url');
    setSettingFocus(first);
    startPairing();
  }

  function saveWelcomeName() {
    var el = $('welcome-name');
    if (el) { Store.set('welcomeName', el.value.replace(/^\s+|\s+$/g, '')); delete SET.draft['welcome-name']; }
  }

  function closeSettings() {
    saveWelcomeName();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    $('settings').className = '';
    Pair.stop();
    setZone(SET.prevZone === 'settings' ? 'groups' : SET.prevZone);
    if (S.zone === 'channels' && !S.view.length) setZone('groups');
  }

  function val(id) { var el = $(id); return el ? el.value.replace(/^\s+|\s+$/g, '') : ''; }

  function addPlaylist(pl) {
    SET.draft = {};
    SET.manual = false;
    S.playlists.push(pl);
    S.activeId = pl.id;
    savePlaylists();
    closeSettings();
    loadActive();
  }

  function settingsActivate(el) {
    if (!el) return;
    if (el.tagName === 'INPUT') { el.focus(); return; }
    var act = el.getAttribute('data-act'), id = el.getAttribute('data-id'), i;
    switch (act) {
      case 'use':
        S.activeId = id;
        savePlaylists();
        closeSettings();
        loadActive();
        break;
      case 'del':
        if (SET.confirmDel !== id) {
          resetDeleteConfirm();
          SET.confirmDel = id;
          el.textContent = 'Press OK again';
          return;
        }
        SET.confirmDel = null;
        S.playlists = S.playlists.filter(function (p) { return p.id !== id; });
        Store.remove('fav.' + id); Store.remove('recent.' + id); Store.remove('last.' + id);
        if (S.activeId === id) {
          Player.stop();
          S.activeId = S.playlists.length ? S.playlists[0].id : null;
          setChannels([]);
          $('hdr-playlist').textContent = '';
          updateInfo();
        }
        savePlaylists();
        toast('Playlist removed');
        renderSettings(!S.playlists.length);
        setSettingFocus($('settings-body').querySelector('.focusable'));
        break;
      case 'welcome-toggle':
        Store.set('welcomeOn', !welcomeOn());
        el.textContent = welcomeOn() ? 'On' : 'Off';
        if (welcomeOn()) el.classList.add('on'); else el.classList.remove('on');
        break;
      case 'welcome-play':
        saveWelcomeName();
        closeSettings();
        playWelcome();
        break;
      case 'theme':
        applyTheme(el.getAttribute('data-theme'), true);
        renderSettings(!S.playlists.length);
        setSettingFocus($('settings-body').querySelector('[data-theme="' + currentTheme + '"]'));
        break;
      case 'manual':
        SET.manual = true;
        renderSettings(!S.playlists.length);
        setSettingFocus($('settings-body').querySelector('[data-act="mode"]'));
        break;
      case 'mode':
        SET.mode = el.getAttribute('data-mode');
        renderSettings(!S.playlists.length);
        setSettingFocus($('settings-body').querySelector('[data-mode="' + SET.mode + '"]'));
        break;
      case 'add-m3u':
        var url = val('m3u-url');
        if (!/^https?:\/\/\S+/i.test(url)) { toast('Enter a link that starts with http:// or https://'); setSettingFocus($('m3u-url')); return; }
        addPlaylist({ id: 'p' + Date.now(), type: 'url', url: url, name: val('m3u-name') || hostOf(url) });
        break;
      case 'add-xt':
        var server = val('xt-server').replace(/\/+$/, '');
        var user = val('xt-user'), pass = val('xt-pass');
        if (!server) { toast('Enter the server URL'); setSettingFocus($('xt-server')); return; }
        if (!/^https?:\/\//i.test(server)) server = 'http://' + server;
        if (!user || !pass) { toast('Enter your username and password'); setSettingFocus($(user ? 'xt-pass' : 'xt-user')); return; }
        addPlaylist({ id: 'p' + Date.now(), type: 'xtream', server: server, user: user, pass: pass, fmt: SET.fmt, name: user + ' @ ' + hostOf(server) });
        break;
      case 'fmt':
        SET.fmt = SET.fmt === 'ts' ? 'hls' : 'ts';
        el.textContent = fmtLabel();
        break;
      case 'demo':
        for (i = 0; i < S.playlists.length; i++) {
          if (S.playlists[i].type === 'demo') { S.activeId = S.playlists[i].id; savePlaylists(); closeSettings(); loadActive(); return; }
        }
        addPlaylist({ id: 'p' + Date.now(), type: 'demo', name: 'Public test streams' });
        break;
      case 'close':
        closeSettings();
        break;
    }
  }

  function settingsKey(k) {
    var ae = document.activeElement;
    if (ae && ae.tagName === 'INPUT') {
      if (ae.id === 'welcome-name' && (k === K.IME_DONE || k === K.ENTER || k === K.DOWN || k === K.UP || k === K.BACK || k === K.IME_CANCEL)) {
        setTimeout(saveWelcomeName, 0);
      }
      if (k === K.IME_DONE || k === K.ENTER || k === K.DOWN) { ae.blur(); settingsMove('down'); return true; }
      if (k === K.IME_CANCEL || k === K.BACK || k === K.UP) { ae.blur(); if (k === K.UP) settingsMove('up'); return true; }
      return false; // let the keyboard type
    }
    switch (k) {
      case K.UP: settingsMove('up'); break;
      case K.DOWN: settingsMove('down'); break;
      case K.LEFT: settingsMove('left'); break;
      case K.RIGHT: settingsMove('right'); break;
      case K.ENTER: settingsActivate(focusedSetting()); break;
      case K.BACK:
        if (S.channels.length) closeSettings();
        else exitPrompt();
        break;
      default: return false;
    }
    return true;
  }

  /* ================= exit ================= */
  function exitPrompt() {
    var now = Date.now();
    if (now - lastBack < 2500) {
      try { Player.stop(); window.tizen.application.getCurrentApplication().exit(); }
      catch (e) { toast('Exit is only available on the TV'); }
      return;
    }
    lastBack = now;
    toast('Press BACK again to exit');
  }

  /* ================= key handling ================= */
  function normalizeKey(e, typing) {
    var k = e.keyCode;
    if (ON_TV) return k;
    // desktop testing shortcuts
    if (k === 27) return K.BACK;
    if (k === 8 && !typing) return K.BACK;
    if (!typing) {
      if (k === 82) return K.RED;     // r
      if (k === 71) return K.GREEN;   // g
      if (k === 89) return K.YELLOW;  // y
      if (k === 66) return K.BLUE;    // b
      if (k === 73) return K.INFO;    // i
      if (k === 32) return K.PLAYPAUSE;
    }
    return k;
  }

  function groupsKey(k) {
    switch (k) {
      case K.UP: if (groupList.move(-1)) previewGroup(); break;
      case K.DOWN: if (groupList.move(1)) previewGroup(); break;
      case K.CH_UP: case K.PAGE_UP: if (groupList.move(-GROUP_ROWS)) previewGroup(); break;
      case K.CH_DOWN: case K.PAGE_DOWN: if (groupList.move(GROUP_ROWS)) previewGroup(); break;
      case K.RIGHT: case K.ENTER: openGroup(groupList.focus, k === K.ENTER); break;
      case K.BACK: exitPrompt(); break;
      case K.BLUE: openSettings(false); break;
      case K.GREEN: if (S.prevPlaying >= 0) playChannel(S.prevPlaying, false); break;
      case K.PLAYPAUSE: case K.PLAY: if (S.playing >= 0) enterFull(); break;
      default: return false;
    }
    return true;
  }

  function previewGroup() {
    later('grp', 160, function () {
      if (groupList.focus !== S.groupSel) applyGroup(groupList.focus);
    });
  }

  function openGroup(i, viaOk) {
    clearTimeout(timers.grp);
    if (i !== S.groupSel) applyGroup(i);
    var g = curGroup();
    if (g.type === 'settings') { if (viaOk) openSettings(false); return; }
    if (g.type === 'search') {
      setZone('search');
      if (viaOk) $('search-input').focus();
      return;
    }
    if (S.view.length) setZone('channels');
  }

  function searchKey(k) {
    switch (k) {
      case K.ENTER: $('search-input').focus(); break;
      case K.DOWN: if (S.view.length) { chanList.setFocus(0); setZone('channels'); } break;
      case K.LEFT: case K.BACK: setZone('groups'); break;
      default: return false;
    }
    return true;
  }

  function searchTypingKey(k) {
    var input = $('search-input');
    if (k === K.IME_DONE || k === K.ENTER || k === K.DOWN) {
      input.blur();
      runSearch();
      if (S.view.length) { chanList.setFocus(0); setZone('channels'); } else setZone('search');
      return true;
    }
    if (k === K.IME_CANCEL || k === K.BACK || k === K.UP) {
      input.blur();
      setZone('search');
      return true;
    }
    return false;
  }

  function runSearch() {
    S.query = $('search-input').value;
    if (curGroup().type === 'search') {
      S.view = viewFor(curGroup());
      chanList.setItems(S.view, 0);
      updateListHead();
    }
  }

  function channelsKey(k) {
    var g = curGroup();
    switch (k) {
      case K.UP:
        if (chanList.focus === 0 && g.type === 'search') setZone('search');
        else chanList.move(-1);
        break;
      case K.DOWN: chanList.move(1); break;
      case K.CH_UP: case K.PAGE_UP: chanList.move(-CHAN_ROWS); break;
      case K.CH_DOWN: case K.PAGE_DOWN: chanList.move(CHAN_ROWS); break;
      case K.LEFT: case K.BACK: setZone('groups'); break;
      case K.YELLOW: toggleFav(chanList.current()); break;
      case K.GREEN: if (S.prevPlaying >= 0) playChannel(S.prevPlaying, false); break;
      case K.BLUE: openSettings(false); break;
      case K.PLAYPAUSE: case K.PLAY:
        if (S.playing >= 0) enterFull(); else if (chanList.current() != null) playChannel(chanList.current(), true);
        break;
      case K.STOP: Player.stop(); S.playing = -1; updateInfo(); chanList.refresh(); break;
      default: return false;
    }
    return true;
  }

  function fullKey(k) {
    switch (k) {
      case K.UP: zap(-1); break;
      case K.DOWN: zap(1); break;
      case K.CH_UP: case K.PAGE_UP: zap(1); break;
      case K.CH_DOWN: case K.PAGE_DOWN: zap(-1); break;
      case K.LEFT: case K.RIGHT: showOSD(pendingZap >= 0 ? pendingZap : S.playing); break;
      case K.INFO:
        if ($('osd').className === 'show') hideOSD(); else showOSD(S.playing);
        break;
      case K.BACK: exitFull(); break;
      case K.YELLOW: toggleFav(S.playing); break;
      case K.GREEN: if (S.prevPlaying >= 0) playChannel(S.prevPlaying, true); break;
      case K.PLAYPAUSE: case K.PLAY: case K.PAUSE: Player.togglePause(); showOSD(S.playing); break;
      case K.STOP: exitFull(); Player.stop(); S.playing = -1; updateInfo(); chanList.refresh(); break;
      default: return false;
    }
    return true;
  }

  function shortOk(zone) {
    if (zone === 'channels') {
      var ci = chanList.current();
      if (ci == null) return;
      if (ci === S.playing && S.status !== 'error') enterFull();
      else playChannel(ci, false);
    } else if (zone === 'full') {
      if ($('osd').className === 'show') hideOSD(); else showOSD(S.playing);
    }
  }
  function longOk(zone) {
    if (zone === 'channels') toggleFav(chanList.current());
    else if (zone === 'full') toggleFav(S.playing);
  }

  function onKeyDown(e) {
    var ae = document.activeElement;
    var typing = !!(ae && ae.tagName === 'INPUT');
    var k = normalizeKey(e, typing);
    var handled = false;

    if (S.welcome) { endWelcome(true); e.preventDefault(); return; }
    if (S.loading) { e.preventDefault(); return; }

    if (S.zone === 'settings') {
      handled = settingsKey(k);
    } else if (typing) {
      handled = searchTypingKey(k);
    } else if (k >= 48 && k <= 57) {
      numberKey(k - 48);
      handled = true;
    } else if (k === K.ENTER && (S.zone === 'channels' || S.zone === 'full')) {
      handled = true;
      if (!press) {
        var zone = S.zone;
        press = { zone: zone, fired: false };
        press.timer = setTimeout(function () {
          if (press) { press.fired = true; longOk(press.zone); }
        }, LONG_PRESS_MS);
      }
    } else {
      switch (S.zone) {
        case 'groups': handled = groupsKey(k); break;
        case 'search': handled = searchKey(k); break;
        case 'channels': handled = channelsKey(k); break;
        case 'full': handled = fullKey(k); break;
      }
    }
    if (handled || !typing) e.preventDefault();
  }

  function onKeyUp(e) {
    if (e.keyCode === K.ENTER && press) {
      clearTimeout(press.timer);
      var p = press;
      press = null;
      if (!p.fired && p.zone === S.zone) shortOk(p.zone);
    }
  }

  function registerKeys() {
    if (!ON_TV) return;
    var keys = ['MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop', 'ChannelUp', 'ChannelDown',
      'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue', 'Info',
      '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
    try {
      window.tizen.tvinputdevice.registerKeyBatch(keys);
    } catch (e) {
      for (var i = 0; i < keys.length; i++) {
        try { window.tizen.tvinputdevice.registerKey(keys[i]); } catch (err) {}
      }
    }
  }

  /* ================= boot ================= */
  function init() {
    applyTheme(Store.get('theme', (window.TUNER_CONFIG || {}).theme || 'midnight'), false);
    groupList = new VList($('groups'), {
      rowHeight: GROUP_ROW, visible: GROUP_ROWS, render: renderGroup,
      rowClass: function (g, i) {
        return (i === S.groupSel ? 'selected' : '') + (g.first ? ' first-group' : '');
      },
      empty: function () { return ''; }
    });
    chanList = new VList($('channels'), {
      rowHeight: CHAN_ROW, visible: CHAN_ROWS, render: renderChannel,
      rowClass: function (ci) { return ci === S.playing ? 'playing' : ''; },
      empty: emptyText
    });

    Player.init(onPlayerStatus);
    registerKeys();
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);

    $('search-input').addEventListener('input', function () { later('search', 300, runSearch); });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        Player.stop();
      } else if (S.playing >= 0) {
        Player.play(S.channels[S.playing].url, S.full ? FULL : PREVIEW);
      }
    });

    tickClock();
    setInterval(tickClock, 15000);

    buildGroups();
    groupList.setItems(S.groups, 1);
    applyGroup(1);
    setZone('groups');
    updateInfo();
    if (welcomeOn()) playWelcome();
    loadActive();
  }

  // expose a few hooks for automated testing in a browser
  window.TunerDebug = { state: S, playChannel: playChannel, enterFull: enterFull, playWelcome: function () { playWelcome(); } };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
