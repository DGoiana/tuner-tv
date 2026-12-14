/*
 * Tuner settings you can change before packaging the app.
 */
var TUNER_CONFIG = {
  // Starting colour theme: 'midnight' (blue), 'ocean' (teal), 'berry' (pink) or 'graphite'.
  // You can also change it any time on the TV under Settings → Theme.
  theme: 'midnight',

  // Welcome animation when the app opens, and the name it greets.
  // Both can also be changed on the TV under Settings → Welcome animation.
  welcome: true,
  welcomeName: 'Diogo',

  // Web address where you host phone/index.html (see README → "Phone setup").
  // Example: 'https://yourname.github.io/tuner-phone/'
  // Leave empty to hide the QR code.
  pairPage: 'https://dgoiana.github.io/tuner-tv/phone/',

  // Relay that carries the encrypted message from your phone to the TV.
  // The public ntfy.sh service works out of the box; you can also point this
  // at your own ntfy server.
  relay: 'https://ntfy.sh'
};
