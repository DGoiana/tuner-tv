/*
 * Virtualised vertical list for remote-control navigation.
 * Only the visible rows exist in the DOM, so playlists with tens of
 * thousands of channels stay fast on TV hardware.
 */
function VList(el, opts) {
  this.el = el;
  this.rowH = opts.rowHeight;
  this.visible = opts.visible;
  this.renderRow = opts.render;
  this.rowClass = opts.rowClass || function () { return ''; };
  this.emptyText = opts.empty || function () { return ''; };
  this.items = [];
  this.focus = 0;
  this.top = 0;
  this.active = false;

  this.rows = [];
  for (var i = 0; i < this.visible; i++) {
    var r = document.createElement('div');
    r.className = 'row';
    r.style.top = (i * this.rowH) + 'px';
    r.style.height = this.rowH + 'px';
    r._idx = -1;
    el.appendChild(r);
    this.rows.push(r);
  }
  this.emptyEl = document.createElement('div');
  this.emptyEl.className = 'vlist-empty';
  el.appendChild(this.emptyEl);

  this.track = document.createElement('div');
  this.track.className = 'scroll-track';
  this.thumb = document.createElement('div');
  this.thumb.className = 'scroll-thumb';
  this.track.appendChild(this.thumb);
  el.appendChild(this.track);
}

VList.prototype.setItems = function (items, focus) {
  this.items = items || [];
  this.focus = Math.max(0, Math.min(focus || 0, this.items.length - 1));
  this.top = 0;
  this._ensure(true);
  this.refresh();
};

VList.prototype.setFocus = function (idx) {
  if (!this.items.length) return false;
  idx = Math.max(0, Math.min(idx, this.items.length - 1));
  if (idx === this.focus) return false;
  this.focus = idx;
  this._ensure(false);
  this.draw();
  return true;
};

VList.prototype.move = function (delta) {
  return this.setFocus(this.focus + delta);
};

VList.prototype.current = function () {
  return this.items[this.focus];
};

VList.prototype.setActive = function (on) {
  this.active = on;
  if (on) this.el.classList.add('active'); else this.el.classList.remove('active');
};

VList.prototype._ensure = function (center) {
  var n = this.items.length, v = this.visible;
  if (center) {
    this.top = this.focus - Math.floor(v / 2);
  } else if (this.focus < this.top) {
    this.top = this.focus;
  } else if (this.focus >= this.top + v) {
    this.top = this.focus - v + 1;
  }
  this.top = Math.max(0, Math.min(this.top, n - v));
};

/* Force every visible row to re-render (data changed). */
VList.prototype.refresh = function () {
  for (var i = 0; i < this.rows.length; i++) this.rows[i]._idx = -1;
  this.draw();
};

VList.prototype.draw = function () {
  var n = this.items.length, i, slot, row, idx;
  for (slot = 0; slot < this.rows.length; slot++) {
    row = this.rows[slot];
    idx = this.top + slot;
    if (idx >= n) {
      row.style.display = 'none';
      row._idx = -1;
      continue;
    }
    row.style.display = '';
    if (row._idx !== idx) {
      row.innerHTML = this.renderRow(this.items[idx], idx);
      row._idx = idx;
    }
    var cls = 'row' + (idx === this.focus ? ' focused' : '');
    var extra = this.rowClass(this.items[idx], idx);
    if (extra) cls += ' ' + extra;
    if (row.className !== cls) row.className = cls;
  }

  if (n === 0) {
    this.emptyEl.innerHTML = this.emptyText();
    this.emptyEl.style.display = 'block';
  } else {
    this.emptyEl.style.display = 'none';
  }

  if (n > this.visible) {
    var H = this.visible * this.rowH;
    var th = Math.max(40, Math.round(H * this.visible / n));
    var tt = Math.round((H - th) * (this.top / (n - this.visible)));
    this.track.style.display = 'block';
    this.track.style.height = H + 'px';
    this.thumb.style.height = th + 'px';
    this.thumb.style.top = tt + 'px';
  } else {
    this.track.style.display = 'none';
  }
};
