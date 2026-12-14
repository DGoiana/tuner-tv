/* Tiny localStorage wrapper. Everything is namespaced and JSON-encoded. */
var Store = {
  get: function (key, fallback) {
    try {
      var v = window.localStorage.getItem('tuner.' + key);
      return v === null ? fallback : JSON.parse(v);
    } catch (e) {
      return fallback;
    }
  },
  set: function (key, value) {
    try {
      window.localStorage.setItem('tuner.' + key, JSON.stringify(value));
    } catch (e) { /* storage full or unavailable */ }
  },
  remove: function (key) {
    try { window.localStorage.removeItem('tuner.' + key); } catch (e) {}
  }
};
