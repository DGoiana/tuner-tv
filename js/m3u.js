/*
 * M3U / M3U Plus playlist parser.
 * Handles #EXTINF attributes (tvg-id, tvg-name, tvg-logo, group-title),
 * #EXTGRP lines, commas inside quoted attributes and CRLF line endings.
 */
var M3U = (function () {
  var ATTR_RE = /([A-Za-z0-9_\-]+)\s*=\s*"([^"]*)"/g;

  function parseExtinf(line) {
    var body = line.substring(line.indexOf(':') + 1);
    var inQuote = false, cut = -1, i, c;
    for (i = 0; i < body.length; i++) {
      c = body.charAt(i);
      if (c === '"') inQuote = !inQuote;
      else if (c === ',' && !inQuote) { cut = i; break; }
    }
    var head = cut >= 0 ? body.substring(0, cut) : body;
    var name = cut >= 0 ? body.substring(cut + 1) : '';
    var attrs = {}, m;
    ATTR_RE.lastIndex = 0;
    while ((m = ATTR_RE.exec(head)) !== null) {
      attrs[m[1].toLowerCase()] = m[2];
    }
    return { name: name.replace(/^\s+|\s+$/g, ''), attrs: attrs };
  }

  /**
   * @param {string} text   raw playlist text
   * @param {object} opts   { liveOnly: bool } – drops Xtream movie/series entries
   * @return {Array} channels [{num, name, logo, group, url, tvgId, key}]
   */
  function parse(text, opts) {
    opts = opts || {};
    var lines = String(text || '').split(/\r?\n/);
    var out = [], cur = null, extgrp = null, i, line;

    for (i = 0; i < lines.length; i++) {
      line = lines[i].replace(/^\s+|\s+$/g, '');
      if (!line) continue;

      if (line.indexOf('#EXTINF') === 0) {
        cur = parseExtinf(line);
        extgrp = null;
      } else if (line.indexOf('#EXTGRP:') === 0) {
        extgrp = line.substring(8).replace(/^\s+|\s+$/g, '');
      } else if (line.charAt(0) === '#') {
        continue; // #EXTM3U, #EXTVLCOPT, #KODIPROP …
      } else {
        var url = line;
        if (opts.liveOnly && /\/(movie|series)\//i.test(url)) { cur = null; continue; }
        var a = (cur && cur.attrs) || {};
        var name = (cur && cur.name) || a['tvg-name'] || '';
        out.push({
          num: out.length + 1,
          name: name || ('Channel ' + (out.length + 1)),
          logo: a['tvg-logo'] || a.logo || '',
          group: a['group-title'] || extgrp || '',
          tvgId: a['tvg-id'] || '',
          url: url,
          key: url + '|' + (name || '')
        });
        cur = null;
        extgrp = null;
      }
    }
    return out;
  }

  return { parse: parse };
})();

if (typeof module !== 'undefined') module.exports = M3U;
