# Tuner – IPTV player for Samsung TVs (Tizen)

Tuner is a live TV app for Samsung Smart TVs (Tizen, 2016 models and newer). You give it your provider's **M3U playlist link** or **Xtream Codes login**, and you control it with the TV remote.

Tuner does not include any channels. Only use playlists that you have the right to watch.

## Features
- M3U and M3U Plus playlists, with channel logos and groups
- Xtream Codes accounts: you can pick TS or HLS output, and movies and series are filtered out
- Plays through Samsung's native **AVPlay** engine, which handles HLS (.m3u8), MPEG‑TS (.ts) and DASH
- Preview window: press OK once to preview a channel and again to go full screen
- Channel groups, search, Favorites, Recently watched, and it resumes the last channel you watched
- Number keys jump straight to a channel number. Up and down (or CH+/CH−) switch channels in full screen
- Can hold several playlists and switch between them
- **Phone setup:** scan a QR code on the TV and paste your playlist on your phone. The details are encrypted end to end
- A welcome animation when the app opens ("Hello, Diogo."). Press any key to skip it
- Four colour themes you can switch between on the TV: Midnight, Ocean, Berry and Graphite
- Fast with very large playlists: the list only draws the rows on screen, and 60,000 channels parse in about 0.1 s

## Remote controls
| Key | Channel list | Full screen |
|---|---|---|
| ▲ ▼ | Move | Previous / next channel |
| ◀ ▶ | Groups ↔ channels | Show channel info |
| OK | Play in preview, then full screen | Show or hide info |
| Hold OK / Yellow | Add or remove Favorite | Add or remove Favorite |
| 0–9 | Jump to channel number | Jump to channel number |
| CH+ / CH− | Page up / down | Next / previous channel |
| Green | Previous channel | Previous channel |
| Blue | Playlists & settings | – |
| Play/Pause | Go full screen | Pause / resume |
| BACK | Back to groups. Press twice to exit | Back to the channel list |

## Installing on your TV (sideloading)

Samsung only lets you install your own apps through **Developer Mode**. You need a Windows, Mac or Linux computer on the same network as the TV.

1. **Install Tizen Studio** from developer.samsung.com (search for "Tizen Studio"). Then open the *Package Manager* and install **Tizen SDK tools**. On the *Extension SDK* tab, install **TV Extensions** and **Samsung Certificate Extension**.
2. **Turn on Developer Mode on the TV.** Open **Apps** and press **1 2 3 4 5** on the remote. Switch Developer mode **On**, enter your computer's IP address, and then turn the TV off and on again. (Find the TV's own IP under Settings → General → Network → Network Status → IP Settings.)
3. **Connect to the TV.** In Tizen Studio, go to Tools → *Device Manager* → *Remote Device Manager*, click **+**, enter the TV's IP address (port 26101), and turn on the connection.
4. **Create a Samsung certificate.** Go to Tools → *Certificate Manager* → **+** → **Samsung** → **TV**. Create an author certificate, sign in with a Samsung account, and create a distributor certificate. Because the TV is connected, its DUID is added automatically. Set this certificate profile as active.
5. **Import and run the app.** Unzip this folder. Then choose File → Import → Tizen → *Tizen Project*, select the `Tuner` folder (the one that holds `config.xml`), right‑click the project, and choose **Run As → Tizen Web Application**. Tuner installs and opens on the TV, and from then on it appears in your Apps list.

**Command‑line alternative.** This uses the `tizen` CLI and `sdb` from Tizen Studio's `tools` folders:
```
sdb connect <TV-IP>
tizen package -t wgt -s <your-certificate-profile> -- /path/to/Tuner
tizen install -n Tuner.wgt -s <TV-IP>:26101
```

Notes:
- An app installed in Developer Mode stays installed, but a Samsung developer certificate is only valid for a limited time. If the app stops opening, re‑sign it with a renewed certificate and reinstall it.
- To put it on a different TV, add that TV's DUID to your distributor certificate (or create a new one), then re‑package the app.

## Phone setup (QR code)
With phone setup on, the Playlists screen shows a QR code. When you scan it, your phone opens a small page where you can paste your M3U link or Xtream login. A few seconds later, the playlist appears on the TV.

**How it works:** the QR code holds a random one‑time channel name and a secret key. The key sits in the part of the link after `#`, and browsers never send that part to any server. Your phone encrypts the details with that key (ChaCha20 + HMAC‑SHA256) and hands them to a relay, [ntfy.sh](https://ntfy.sh), a free public service. The TV collects the message, decrypts it, and sends back an encrypted "got it". The relay only ever sees scrambled data.

**One‑time setup:** host the phone page anywhere on the web over https. GitHub Pages is free:
1. Create a free account at github.com. Then make a new **public** repository, called something like `tuner-phone`.
2. Upload `phone/index.html` from this folder to the repository (*Add file → Upload files*).
3. In the repository, open **Settings → Pages**. Under *Branch*, choose **main** and **/(root)**, then save. After a minute, your page is live at `https://<your-username>.github.io/tuner-phone/`.
4. Open `js/config.js` and paste that address into `pairPage`:
   ```js
   pairPage: 'https://<your-username>.github.io/tuner-phone/',
   ```
5. Package and install the app on the TV as described above.

If `pairPage` is empty, the QR code is hidden and you type your playlist with the remote instead. To use your own ntfy server instead of the public one, set `relay` in `js/config.js`. The TV passes it to the phone page automatically.

## Colour theme
There are four themes to pick from on the TV, under **Settings → Theme**: Midnight (blue, the default), Ocean (teal), Berry (pink) and Graphite (black and white). Your choice is remembered. `theme` in `js/config.js` only sets which one the app starts with.

## Welcome animation
When the app opens, it greets you by name, then zooms through into the channel list. Press any key to skip it. Under **Settings → Welcome animation** on the TV, you can turn it on or off, change the name, or replay it. The starting values are `welcome` and `welcomeName` in `js/config.js`.

## First run
When Tuner first opens, it shows the Playlists screen:
- **Phone:** scan the QR code and paste your playlist on your phone. This needs the phone setup above.
- **M3U link:** press OK on the URL field, type the link with the on‑screen keyboard, and select **Add playlist**.
- **Xtream Codes:** enter the server (for example `http://provider.com:8080`), your username and your password. If some channels don't play, change the stream format to HLS.
- **Add public test streams** loads a few public demo streams, so you can check that playback works before you add your own playlist.

## Project layout
```
config.xml        Tizen manifest (app id TunerIPTV1.Tuner, permissions, network access)
index.html        Screen layout
css/style.css     1920×1080 TV styling
js/m3u.js         Playlist parser
js/player.js      AVPlay wrapper (falls back to <video>/hls.js in a desktop browser)
js/vlist.js       Fast scrolling list for the remote
js/app.js         Remote navigation, groups, favorites, playlists screen
js/config.js      Your settings: phone page address, relay, colour theme
js/pair.js        Phone pairing (QR code + relay polling)
js/paircrypto.js  Encryption for pairing (no outside libraries)
js/qr.js          QR code generator (no outside libraries)
phone/index.html  The page your phone opens. Host it once (see Phone setup)
icon.png          512×512 app icon
```

## Testing on a computer
Serve the folder with any web server (for example `python3 -m http.server`) and open `index.html` in Chrome. Use the arrow keys, Enter and Esc (for BACK), plus `y` for Yellow, `g` for Green and `b` for Blue. Phone pairing can be tried locally too: point `pairPage` at the phone page on your local server. Streams in a browser are limited by the browser's own codec support. On the TV, AVPlay plays far more formats.

## Ideas for next steps
- EPG (now/next programme info) from XMLTV or the Xtream `get_short_epg` API
- Catch‑up TV and a VOD section for Xtream accounts
- A parental PIN for chosen groups
- A custom User‑Agent per playlist (some providers require one)

Playlist logins are stored only on the TV, in the app's local storage.
