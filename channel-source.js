/* =========================================
   TVRadioID — Sumber daftar kanal eksternal
   Memantau beberapa playlist. Pembaruan TIDAK diterapkan otomatis:
   user harus menekan tombol "Perbaharui" pada notifikasi masing-masing sumber.
   ========================================= */
(() => {
  'use strict';

  const SOURCES = [
    {
      id: 'free-tv',
      name: 'Free-TV/IPTV',
      url: 'https://raw.githubusercontent.com/Free-TV/IPTV/refs/heads/master/playlist.m3u8',
    },
    {
      id: 'iptv-org-indonesia',
      name: 'iptv-org Indonesia',
      url: 'https://iptv-org.github.io/iptv/countries/id.m3u',
    },
    {
      id: 'indroze',
      name: 'IPTV Indonesia (Indroze)',
      url: 'https://raw.githubusercontent.com/indroze/IPTV-Indonesia/refs/heads/main/playlist.m3u',
    },
    {
      id: 'yosita',
      name: 'IPTV Indonesia (Yosita)',
      url: 'https://raw.githubusercontent.com/yositapjani/iptv-indonesia/refs/heads/main/indonesia.m3u',
    },
  ];

  const SIG_KEY = 'tvradio_channel_source_sig';
  const DISMISS_KEY = 'tvradio_channel_source_dismissed';
  const CHANNELS_KEY = 'tvradio_source_channels';
  const CHECK_MS = 10 * 60 * 1000;

  const CSS = `
    .channel-update-wrap{position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:99999;
      display:flex;flex-direction:column;gap:.6rem;width:min(94vw,720px);
      font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
    .channel-update-banner{display:flex;align-items:center;gap:.8rem;padding:.85rem 1rem;
      border-radius:var(--radius,16px);background:var(--card,rgba(15,23,42,.97));color:var(--text,#f8fafc);
      border:1px solid var(--line,rgba(255,255,255,.16));box-shadow:var(--shadow,0 14px 44px rgba(0,0,0,.4));
      font-size:.82rem;line-height:1.45;animation:cub-in .2s ease}
    @keyframes cub-in{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:translateY(0)}}
    .cub-icon{font-size:1.15rem;flex:none;color:var(--accent,#ea580c)}
    .cub-text{flex:1;min-width:0}
    .cub-text strong{display:block;font-size:.88rem;margin-bottom:.15rem;font-family:var(--font-display,inherit)}
    .cub-text span{color:var(--text-dim,var(--muted,#6f6a63))}
    .cub-btn{flex:none;min-height:44px;padding:.55rem .85rem;border:1px solid var(--line,transparent);border-radius:var(--radius,16px);cursor:pointer;font:inherit;
      font-weight:700;font-size:.8rem;color:var(--text,#171717);background:var(--bg,#f6f6f4)}
    .cub-btn:hover{border-color:var(--accent,#ea580c);color:var(--accent,#ea580c)}
    .cub-btn[disabled]{opacity:.6;cursor:progress}
    .cub-close{flex:none;min-width:44px;min-height:44px;border:0;background:transparent;color:var(--text-dim,#6f6a63);cursor:pointer;font-size:1rem;padding:.2rem .35rem}
    .cub-close:hover{color:var(--accent,#ea580c)}
    @media(max-width:560px){.channel-update-wrap{top:8px}.channel-update-banner{flex-wrap:wrap}.cub-btn{width:100%}}
  `;

  // Stream yang terbukti salah negara: playlist Yosita menamai URL ini
  // "iNews" (Indonesia), padahal isinya INews India (iptv-org: INews.in).
  // Jangan masukkan lagi lewat tombol Perbaharui sumber eksternal.
  const BLOCKED_STREAMS = new Set([
    'https://cdn.pishow.tv/ott/live/411/master.m3u8',
  ]);

  const pending = new Map();
  let checking = false;

  function read(key) { try { return localStorage.getItem(key); } catch { return null; } }
  function write(key, value) { try { localStorage.setItem(key, value); } catch { /* ignore */ } }
  function key(prefix, source) { return `${prefix}_${source.id}`; }

  // Migrasi kunci lama (satu sumber) ke format per-sumber.
  function migrateLegacy() {
    const first = SOURCES[0];
    const pairs = [
      [SIG_KEY, read(SIG_KEY)],
      [DISMISS_KEY, read(DISMISS_KEY)],
      [CHANNELS_KEY, read(CHANNELS_KEY)],
    ];
    pairs.forEach(([prefix, legacyValue]) => {
      if (legacyValue && !read(key(prefix, first))) write(key(prefix, first), legacyValue);
    });
  }

  function injectStyles() {
    if (document.getElementById('channel-source-style')) return;
    const style = document.createElement('style');
    style.id = 'channel-source-style';
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  function fallbackHash(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16);
  }

  async function hashText(text) {
    if (globalThis.crypto && crypto.subtle && globalThis.TextEncoder) {
      try {
        const bytes = new TextEncoder().encode(text);
        const digest = await crypto.subtle.digest('SHA-256', bytes);
        return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
      } catch { /* fall through */ }
    }
    return fallbackHash(text);
  }

  async function fetchPlaylist(url) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    try {
      const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.text();
    } finally {
      clearTimeout(timer);
    }
  }

  function parsePlaylist(text) {
    const entries = [];
    let pending = null;
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (line.startsWith('#EXTINF:')) {
        const body = line.slice(8);
        const comma = body.lastIndexOf(',');
        const displayName = (comma >= 0 ? body.slice(comma + 1) : body).trim();
        const tvg = /\btvg-name="([^"]*)"/.exec(body);
        const group = /\bgroup-title="([^"]*)"/.exec(body);
        const logo = /\btvg-logo="([^"]*)"/.exec(body);
        pending = {
          name: (tvg && tvg[1] ? tvg[1] : displayName) || 'Channel',
          displayName: displayName || 'Channel',
          group: (group && group[1] ? group[1] : 'Lainnya').trim() || 'Lainnya',
          logo: logo && logo[1] ? logo[1] : '',
        };
      } else if (line && !line.startsWith('#') && /^https?:\/\//i.test(line)) {
        if (pending) { entries.push({ ...pending, url: line }); pending = null; }
        else {
          let host = 'Channel';
          try { host = new URL(line).hostname; } catch { /* ignore */ }
          entries.push({ name: host, displayName: host, group: 'Lainnya', logo: '', url: line });
        }
      }
    }
    return entries;
  }

  function channelId(source, url) {
    return `src-${source.id}-${fallbackHash(url).padStart(8, '0')}`;
  }

  function toChannel(entry, source) {
    return {
      id: channelId(source, entry.url),
      type: 'tv',
      name: entry.displayName || entry.name,
      city: '',
      province: entry.group || 'Lainnya',
      country: '',
      category: 'sumber',
      stream: entry.url,
      desc: `Grup: ${entry.group || 'Lainnya'} · Sumber: ${source.name}`,
      logo: entry.logo || '',
      source: source.name,
      status: 'unknown',
      external: true,
    };
  }

  function getChannels() {
    const all = [];
    const ids = new Set();
    const urls = new Set();
    SOURCES.forEach((source) => {
      let arr = [];
      try { arr = JSON.parse(read(key(CHANNELS_KEY, source)) || '[]'); } catch { /* ignore */ }
      if (!Array.isArray(arr)) return;
      arr.forEach((s) => {
        if (!s || BLOCKED_STREAMS.has(String(s.stream || '')) || ids.has(String(s.id)) || urls.has(String(s.stream || ''))) return;
        ids.add(String(s.id));
        if (s.stream) urls.add(String(s.stream));
        all.push(s);
      });
    });
    return all;
  }

  function notify(message) {
    let el = document.getElementById('channel-source-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'channel-source-toast';
      el.setAttribute('role', 'status');
      el.style.cssText = 'position:fixed;bottom:18px;left:50%;transform:translateX(-50%);z-index:99999;' +
        'padding:.7rem 1rem;border:1px solid var(--line,rgba(255,255,255,.16));border-radius:var(--radius,16px);' +
        'background:var(--card,rgba(15,23,42,.96));color:var(--text,#f8fafc);box-shadow:var(--shadow,none);' +
        'font:600 .82rem system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';
      document.body.appendChild(el);
    }
    el.textContent = message;
    setTimeout(() => el.remove(), 3500);
  }

  function removeBanner(sourceId) {
    const item = pending.get(sourceId);
    if (!item) return;
    item.el.remove();
    pending.delete(sourceId);
    const wrap = document.getElementById('channel-update-wrap');
    if (wrap && !wrap.children.length) wrap.remove();
  }

  function showBanner(source, signature, count) {
    if (pending.has(source.id)) removeBanner(source.id);
    injectStyles();
    let wrap = document.getElementById('channel-update-wrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'channel-update-wrap';
      (document.body || document.documentElement).appendChild(wrap);
    }
    const el = document.createElement('div');
    el.className = 'channel-update-banner';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.innerHTML =
      '<span class="cub-icon" aria-hidden="true">🆕</span>' +
      '<div class="cub-text"><strong>Daftar kanal terbaru tersedia</strong>' +
      `<span>${source.name} memiliki pembaruan${count ? ' (' + count + ' kanal)' : ''}. ` +
      'Klik <b>Perbaharui</b> untuk menerapkannya.</span></div>' +
      '<button type="button" class="cub-btn">🔄 Perbaharui</button>' +
      '<button type="button" class="cub-close" aria-label="Tutup notifikasi">✕</button>';

    const button = el.querySelector('.cub-btn');
    button.addEventListener('click', async () => {
      button.disabled = true;
      button.textContent = 'Memproses…';
      try {
        await apply(source);
      } catch (err) {
        el.querySelector('.cub-text span').textContent = 'Gagal memperbarui: ' + err.message;
        button.disabled = false;
        button.textContent = '🔄 Coba lagi';
      }
    });
    el.querySelector('.cub-close').addEventListener('click', () => {
      write(key(DISMISS_KEY, source), signature);
      removeBanner(source.id);
    });
    wrap.appendChild(el);
    pending.set(source.id, { source, signature, count, el });
  }

  async function checkSource(source) {
    try {
      const text = await fetchPlaylist(source.url);
      const signature = await hashText(text);
      const saved = read(key(SIG_KEY, source));
      if (!saved) {
        // Kunjungan pertama: simpan sebagai baseline, jangan beri notifikasi.
        write(key(SIG_KEY, source), signature);
      } else if (signature !== saved && read(key(DISMISS_KEY, source)) !== signature) {
        const existing = pending.get(source.id);
        if (!existing || existing.signature !== signature) {
          showBanner(source, signature, parsePlaylist(text).length);
        }
      }
    } catch (err) {
      console.info(`TVRadioID: pemeriksaan ${source.name} gagal:`, err.message);
    }
  }

  async function check() {
    if (checking) return;
    checking = true;
    try {
      migrateLegacy();
      for (const source of SOURCES) await checkSource(source);
    } finally {
      checking = false;
    }
  }

  async function apply(source) {
    const text = await fetchPlaylist(source.url);
    const entries = parsePlaylist(text);
    if (!entries.length) throw new Error('playlist kosong');
    const channels = entries.filter((entry) => !BLOCKED_STREAMS.has(entry.url)).map((entry) => toChannel(entry, source));
    const signature = await hashText(text);
    write(key(CHANNELS_KEY, source), JSON.stringify(channels));
    write(key(SIG_KEY, source), signature);
    write(key(DISMISS_KEY, source), '');
    removeBanner(source.id);
    const event = new CustomEvent('tvradio:source-updated', {
      detail: { channels, signature, url: source.url, name: source.name, source },
      cancelable: true,
    });
    window.dispatchEvent(event);
    // Halaman TV/Radio menangani notifikasinya sendiri lewat event di atas.
    if (!event.defaultPrevented) notify(`${channels.length} kanal dari ${source.name} disimpan`);
    return channels;
  }

  window.TVRadioChannelSource = {
    SOURCES,
    check,
    apply,
    getChannels,
    parsePlaylist,
    toChannel,
  };

  const start = () => {
    injectStyles();
    check();
    setInterval(() => { if (document.visibilityState === 'visible') check(); }, CHECK_MS);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
    });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
