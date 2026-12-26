/* =========================================
   RadioTV Indonesia — Script (halaman radio / TV)
   ========================================= */
(() => {
  'use strict';

  const page = document.body.dataset.page === 'tv' ? 'tv' : 'radio';
  const isTv = page === 'tv';

  // Bersihkan sisa Cache Storage dari versi lama; fitur cache video sudah dihapus.
  try {
    if ('caches' in window) caches.delete('tvradio-video-v1').catch(() => {});
  } catch { /* ignore */ }

  // --- Data ---
  const dataEl = document.getElementById('stations-data');
  const DATA_URL = 'stations.json';
  const AUTO_REFRESH_MS = 24 * 60 * 60 * 1000;
  const LAST_REFRESH_KEY = 'tvradio_last_refresh';
  const OFFLINE_KEY = 'tvradio_offline_marks';
  const EXCLUDE_KEY = 'tvradio_exclude_geo';
  const HIDE_KEY = 'tvradio_hide_offline';
  const CHANNEL_SOURCE_URL = 'https://raw.githubusercontent.com/Free-TV/IPTV/refs/heads/master/playlist.m3u8';
  const ALT_SOURCES = [
    CHANNEL_SOURCE_URL,
    'https://iptv-org.github.io/iptv/countries/id.m3u',
    'https://raw.githubusercontent.com/indroze/IPTV-Indonesia/refs/heads/main/playlist.m3u',
    'https://raw.githubusercontent.com/yositapjani/iptv-indonesia/refs/heads/main/indonesia.m3u',
    'https://m3u8-player.net/id/free-indonesia-iptv-playlist/',
  ];
  const ALT_CACHE_KEY = 'tvradio_alt_streams_v1';
  const ALT_CACHE_TTL_MS = 24 * 60 * 60 * 1000;


  function dedupe(list) {
    const seen = new Set();
    return list.filter((s) => {
      if (!s || !s.id || seen.has(s.id)) return false;
      seen.add(s.id);
      return true;
    });
  }

  // Kanal dari sumber eksternal hanya dipakai setelah user menekan tombol
  // "Perbaharui". Nama yang sama menjadi satu kanal dengan stream cadangan.
  function normalizeChannelName(name) {
    return String(name || '')
      .toLowerCase()
      .replace(/\+/g, 'plus')
      .replace(/\((indonesia|geo-blocked|not 24\/7)\)/gi, '')
      .replace(/\(?\d{3,4}p\)?/gi, '')
      .replace(/\b(SD|HD|FHD|UHD|4K|720|1080)\b/gi, '')
      .replace(/\[[^\]]*\]/g, '')
      .replace(/[^\p{L}\p{N}]/gu, '');
  }

  // Kode negara lama "UK" dan kode resmi "GB" adalah negara yang sama;
  // tanpa normalisasi ini Inggris Raya muncul dua kali di daftar negara.
  function normalizeCountry(code) {
    const c = String(code || '').trim().toUpperCase();
    return c === 'UK' ? 'GB' : c;
  }

  function stationScore(s) {
    let score = 0;
    if (s.status === 'online') score += 8;
    if (/^https:\/\//i.test(String(s.stream || ''))) score += 4;
    if (s.logo) score += 2;
    if (s.verified) score += 1;
    // Nama bersih (tanpa embel-embel HD/(Indonesia)) lebih enak ditampilkan.
    if (!/\b(HD|SD|FHD|UHD|4K)\b|\(indonesia\)/i.test(String(s.name || ''))) score += 3;
    return score;
  }

  // Gabungkan kanal nyaris duplikat (mis. "Berita Satu"/"BeritaSatu",
  // "Metro TV"/"Metro TV (Indonesia)") per jenis+negara. Stream kanal yang
  // tergabung disimpan sebagai alternatif, bukan dibuang. Nama yang sangat
  // pendek tidak digabung karena rawan menabrak kanal lain.
  function dedupeChannels(list) {
    const groups = new Map();
    const order = [];
    (Array.isArray(list) ? list : []).forEach((s) => {
      if (!s || !s.id) return;
      s.country = normalizeCountry(s.country);
      const keyName = normalizeChannelName(s.name);
      const key = keyName.length >= 3
        ? `${s.type || ''}|${s.country}|${keyName}`
        : `id|${s.id}`;
      if (!groups.has(key)) {
        groups.set(key, []);
        order.push(key);
      }
      groups.get(key).push(s);
    });
    return order.map((key) => {
      const group = groups.get(key);
      if (group.length === 1) return group[0];
      const primary = group.slice().sort((a, b) => stationScore(b) - stationScore(a))[0];
      const alternatives = Array.isArray(primary.alternatives) ? primary.alternatives.slice() : [];
      group.forEach((s) => {
        if (s === primary) return;
        if (s.stream && s.stream !== primary.stream && !alternatives.includes(s.stream)) {
          alternatives.push(s.stream);
        }
        (Array.isArray(s.alternatives) ? s.alternatives : []).forEach((u) => {
          if (u && u !== primary.stream && !alternatives.includes(u)) alternatives.push(u);
        });
        if (!primary.logo && s.logo) primary.logo = s.logo;
      });
      primary.alternatives = alternatives;
      return primary;
    });
  }

  function mergeSourceChannels(list) {
    const source = window.TVRadioChannelSource;
    if (!source) return dedupeChannels(list);
    const incoming = source.getChannels();
    if (!incoming.length) return dedupeChannels(list);

    const result = list.slice();
    const byName = new Map();
    const byUrl = new Map();
    result.forEach((s, i) => {
      const nameKey = normalizeChannelName(s.name);
      if (nameKey && !byName.has(nameKey)) byName.set(nameKey, i);
      const url = String(s.stream || '');
      if (url && !byUrl.has(url)) byUrl.set(url, i);
    });

    incoming.forEach((s) => {
      if (!s || !s.stream) return;
      const url = String(s.stream);
      const nameKey = normalizeChannelName(s.name);
      let index = byUrl.get(url);
      if (index === undefined && nameKey) index = byName.get(nameKey);

      if (index === undefined) {
        index = result.length;
        result.push({ ...s, alternatives: Array.isArray(s.alternatives) ? s.alternatives.slice() : [] });
        byUrl.set(url, index);
        if (nameKey) byName.set(nameKey, index);
        return;
      }

      // URL/nama sudah ada: simpan stream ini sebagai sumber cadangan.
      const primary = result[index];
      if (!Array.isArray(primary.alternatives)) primary.alternatives = [];
      if (url !== primary.stream && !primary.alternatives.includes(url)) {
        primary.alternatives.push(url);
      }
      if (!byUrl.has(url)) byUrl.set(url, index);
    });

    return dedupeChannels(dedupe(result));
  }

  let stations = [];
  try {
    const raw = dataEl ? JSON.parse(dataEl.textContent || '[]') : window.STATIONS_DATA;
    stations = dedupeChannels(dedupe(Array.isArray(raw) ? raw : []));
  } catch (e) {
    console.error('Gagal memuat data stasiun:', e);
  }

  // --- DOM ---
  const listEl = document.getElementById('station-list');
  const emptyEl = document.getElementById('station-empty');
  const countEl = document.getElementById('station-count');
  const provinsiGrid = document.getElementById('provinsi-grid');
  const filterTabs = document.getElementById('filter-tabs');
  const searchInput = document.getElementById('search');
  const navToggle = document.querySelector('.nav-toggle');
  const navMenu = document.getElementById('nav-menu');
  const refreshBtn = document.getElementById('admin-refresh-btn');
  const updateText = document.getElementById('update-text');
  const hideOfflineInput = document.getElementById('hide-offline');
  const autoNextInput = document.getElementById('auto-next-buffer');
  const scanBtn = document.getElementById('scan-btn');
  const countryBtn = document.getElementById('country-clear');
  const countryPop = document.getElementById('country-pop');
  const countryPopSearch = document.getElementById('country-pop-search');
  const countryPopList = document.getElementById('country-pop-list');
  const countryPopAll = document.getElementById('country-pop-all');
  const countryPopNone = document.getElementById('country-pop-none');
  const countryPopClose = document.getElementById('country-pop-close');
  const settingsFab = document.getElementById('settings-fab');
  const settingsPanel = document.getElementById('settings-panel');
  const settingsBackdrop = document.getElementById('settings-backdrop');
  const settingsClose = document.getElementById('settings-close');

  // Panel admin
  const adminPinInput = document.getElementById('admin-pin');
  const adminLoginBtn = document.getElementById('admin-login-btn');
  const adminLoginMsg = document.getElementById('admin-login-msg');
  const adminLoginBox = document.getElementById('admin-login-box');
  const adminBody = document.getElementById('admin-body');
  const adminCountry = document.getElementById('admin-country');
  const adminScanBtn = document.getElementById('admin-scan-btn');
  const adminProgress = document.getElementById('admin-progress');
  const adminScanFill = document.getElementById('admin-scan-fill');
  const adminScanStatus = document.getElementById('admin-scan-status');
  const adminNotif = document.getElementById('admin-notif');
  const adminNotifPublish = document.getElementById('admin-notif-publish');
  const adminNotifClear = document.getElementById('admin-notif-clear');
  const adminLogout = document.getElementById('admin-logout');

  // Donation modal
  const donateBtn = document.getElementById('donate-btn');
  const donateModal = document.getElementById('donate-modal');
  const donateClose = document.getElementById('donate-close');
  const donateBackdrop = document.getElementById('donate-backdrop');
  const donateCopy = document.getElementById('donate-copy');
  const DONATE_NUMBER = '085323073037';

  // Audio player
  const fp = document.getElementById('floating-player');
  const fpType = document.getElementById('fp-type');
  const fpTitle = document.getElementById('fp-title');
  const fpSub = document.getElementById('fp-sub');
  const fpClose = document.getElementById('fp-close');
  const fpPlay = document.getElementById('fp-play');
  const fpStop = document.getElementById('fp-stop');
  const fpStatus = document.getElementById('fp-status');
  const fpActions = document.getElementById('fp-actions');
  const fpRetry = document.getElementById('fp-retry');
  const fpNext = document.getElementById('fp-next');

  // Video modal
  const videoModal = document.getElementById('video-modal');
  const videoPlayer = document.getElementById('video-player');
  const videoTitle = document.getElementById('video-title');
  const videoSub = document.getElementById('video-sub');
  const videoOverlay = document.getElementById('video-overlay');
  const videoOverlayText = document.getElementById('video-overlay-text');
  const videoClose = document.getElementById('video-close');
  const videoBackdrop = document.getElementById('video-backdrop');
  const videoPrev = document.getElementById('video-prev');
  const videoNext = document.getElementById('video-next');
  const videoActions = document.getElementById('video-actions');
  const videoRetry = document.getElementById('video-retry');
  const videoNextAlt = document.getElementById('video-next-alt');
  const videoCc = document.getElementById('video-cc');
  const videoCcTrack = document.getElementById('video-cc-track');
  const scanProgress = document.getElementById('scan-progress');
  const scanProgressFill = document.getElementById('scan-progress-fill');
  const scanProgressText = document.getElementById('scan-progress-text');
  const scanList = document.getElementById('scan-list');

  // --- State ---
  let currentStation = null;
  let audio = null;
  let hls = null;
  let videoHls = null;
  let videoStation = null;
  const CC_KEY = 'tvradio_cc';
  let ccEnabled = (localStorage.getItem(CC_KEY) || 'en') !== 'off';
  let ccTrackId = localStorage.getItem(CC_KEY) || 'en';
  let pageFilter = isTv ? 'nasional' : 'all';
  let searchQuery = '';
  let provinceFilter = '';
  const countryParam = new URLSearchParams(location.search).get('country');
  const storedCountry = localStorage.getItem('tvradio_country');
  const countryRaw = countryParam != null
    ? countryParam
    : (storedCountry == null ? 'ID' : storedCountry);
  let countryFilters = Array.from(new Set(
    countryRaw.split(',').map(s => normalizeCountry(s)).filter(Boolean)
  ));
  // Kanal yang gagal diputar pada sesi ini tetap ditampilkan (berlabel Off)
  // supaya tidak hilang diam-diam dari daftar/pencarian.
  const sessionFailedIds = new Set();
  // Potret daftar saat kanal mulai diputar; navigasi Berikutnya/Sebelumnya
  // memakai daftar ini, bukan daftar yang sudah kehilangan kanal gagal.
  let navSnapshot = [];
  let audioSession = 0;
  let audioFailed = false;
  let audioErrorHandler = null;
  let videoHasPlayed = false;
  // TV selalu grid, Radio selalu daftar.
  let gridView = isTv;
  let hideOffline = (localStorage.getItem(HIDE_KEY) || 'true') === 'true';
  const AUTO_NEXT_KEY = 'tvradio_autonext_buffer';
  let autoNextOnBuffer = (localStorage.getItem(AUTO_NEXT_KEY) || 'true') === 'true';
  let videoSession = 0;
  let bufferWatchdog = null;
  let bufferWatchdog2 = null;
  let bufferStartAt = 0;
  let bufferStartStationId = null;
  const BUFFER_STATS_KEY = 'tvradio_buffer_stats';
  let bufferStats = {};
  try { bufferStats = JSON.parse(localStorage.getItem(BUFFER_STATS_KEY) || '{}') || {}; } catch { bufferStats = {}; }
  function saveBufferStats() {
    try { localStorage.setItem(BUFFER_STATS_KEY, JSON.stringify(bufferStats)); } catch { /* ignore */ }
  }
  function setBufferStat(id, ms) {
    if (!id) return;
    bufferStats[id] = ms;
    saveBufferStats();
    refreshBufferLine(id);
    if (scanning) updateScanProgress();
  }
  let scanning = false;
  let scanQueue = [];
  let scanIndex = 0;
  let scanTimer = null;
  let scanInternalPlay = false;
  let scanAdvanceLock = 0;
  let scanModeTimer = null;
  function bufferLevel(ms) {
    if (!ms || ms <= 0) return '';
    if (ms < 3000) return 'green';
    if (ms < 5000) return 'yellow';
    return 'red';
  }
  function refreshBufferLine(id) {
    const row = listEl ? listEl.querySelector(`.row[data-id="${id}"]`) : null;
    if (!row) return;
    let line = row.querySelector('.row-buffer-line');
    const ms = bufferStats[id];
    const lvl = bufferLevel(ms);
    if (!lvl) { if (line) line.remove(); return; }
    if (!line) { line = document.createElement('span'); line.className = 'row-buffer-line'; row.appendChild(line); }
    line.className = 'row-buffer-line ' + lvl;
    line.title = `Buffer: ${(ms / 1000).toFixed(1)}s`;
  }
  let altStreamsReady = false;
  let altPromise = null;
  let altByName = new Map();

  function normalizeName(name) {
    return String(name || '').toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  }

  function parseM3u8(text) {
    const entries = [];
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length - 1; i++) {
      const line = lines[i].trim();
      if (line.startsWith('#EXTINF:')) {
        const comma = line.lastIndexOf(',');
        const name = comma >= 0 ? line.slice(comma + 1).trim() : '';
        const url = lines[i + 1].trim();
        if (name && url && /^https?:\/\//i.test(url)) {
          entries.push({ name, url });
        }
      }
    }
    return entries;
  }

  async function fetchPlaylistText(url) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.text();
    } finally {
      clearTimeout(timer);
    }
  }

  function loadAltFromStorage() {
    try {
      const raw = JSON.parse(localStorage.getItem(ALT_CACHE_KEY) || '{}');
      const now = Date.now();
      for (const [key, arr] of Object.entries(raw)) {
        if (!Array.isArray(arr)) continue;
        const valid = arr.filter(a => a.url && now - Number(a.at || 0) < ALT_CACHE_TTL_MS);
        if (valid.length) altByName.set(key, valid);
      }
    } catch { /* ignore */ }
  }
  function saveAltToStorage() {
    try {
      const raw = {};
      altByName.forEach((arr, key) => { raw[key] = arr; });
      localStorage.setItem(ALT_CACHE_KEY, JSON.stringify(raw));
    } catch { /* ignore */ }
  }

  function loadAlternatives() {
    if (altStreamsReady) return Promise.resolve(altByName);
    if (!altPromise) {
      altPromise = loadAlternativesOnce().finally(() => { altStreamsReady = true; });
    }
    return altPromise;
  }

  async function loadAlternativesOnce() {
    loadAltFromStorage();
    let fetched = 0;
    for (const src of ALT_SOURCES) {
      try {
        const text = await fetchPlaylistText(src);
        const entries = parseM3u8(text);
        for (const e of entries) {
          const key = normalizeName(e.name);
          if (!key) continue;
          if (!altByName.has(key)) altByName.set(key, []);
          const arr = altByName.get(key);
          if (!arr.some(a => a.url === e.url)) {
            arr.push({ url: e.url, source: src, at: Date.now() });
            fetched++;
          }
        }
      } catch (err) {
        console.warn('Gagal muat playlist alternatif ' + src + ':', err.message);
      }
    }
    // Attach alternatif ke kanal halaman ini, TV maupun radio (nama, kota, provinsi).
    pageStations().forEach((s) => {
      const alts = collectAlts(s);
      if (!alts.length) return;
      // Jangan timpa stream cadangan yang berasal dari sumber kanal tersimpan.
      const merged = Array.isArray(s.alternatives) ? s.alternatives.slice() : [];
      alts.forEach((url) => { if (!merged.includes(url)) merged.push(url); });
      s.alternatives = merged;
    });
    saveAltToStorage();
    return altByName;
  }

  function collectAlts(station) {
    const keys = [
      normalizeName(station.name),
      normalizeName(station.city || ''),
      normalizeName(station.province || ''),
      normalizeName((station.city || '') + ' ' + (station.province || '')),
    ];
    const seen = new Set();
    const out = [];
    for (const k of keys) {
      if (!k || seen.has(k)) continue;
      seen.add(k);
      const arr = altByName.get(k) || [];
      for (const a of arr) {
        if (!seen.has(a.url)) { seen.add(a.url); out.push(a.url); }
      }
    }
    return out;
  }

  let lastRefresh = Number(localStorage.getItem(LAST_REFRESH_KEY)) || 0;
  let offlineMarks = loadOfflineMarks();
  let refreshing = false;

  // --- Status & refresh ---
  function loadOfflineMarks() {
    try {
      const raw = JSON.parse(localStorage.getItem(OFFLINE_KEY) || '{}');
      const now = Date.now();
      const clean = {};
      Object.entries(raw).forEach(([id, mark]) => {
        if (mark && now - Number(mark.at || 0) < AUTO_REFRESH_MS) clean[id] = mark;
      });
      return clean;
    } catch { return {}; }
  }
  function saveOfflineMarks() {
    try { localStorage.setItem(OFFLINE_KEY, JSON.stringify(offlineMarks)); } catch { /* ignore */ }
  }
  function loadExcludeMarks() {
    try {
      const raw = JSON.parse(localStorage.getItem(EXCLUDE_KEY) || '{}') || {};
      const now = Date.now();
      const clean = {};
      // Tanda exclude lama tidak boleh menyembunyikan kanal selamanya:
      // kegagalan sesaat/versi lama kedaluwarsa dalam 24 jam, sama seperti
      // tanda offline. (CNN Indonesia pernah hilang dari pencarian karenanya.)
      Object.entries(raw).forEach(([id, mark]) => {
        if (mark && now - Number(mark.at || 0) < AUTO_REFRESH_MS) clean[id] = mark;
      });
      return clean;
    } catch { return {}; }
  }
  function saveExcludeMarks() {
    try { localStorage.setItem(EXCLUDE_KEY, JSON.stringify(excludeMarks)); } catch { /* ignore */ }
  }
  let excludeMarks = loadExcludeMarks();
  // Tanda gagal lokal dari sesi sebelumnya tidak boleh menghilangkan kanal
  // yang menurut data terbaru online (mis. stream diperbaiki/no-referrer):
  // bersihkan tandanya saat halaman dimuat supaya kanal muncul lagi dan bisa
  // dicoba tanpa menunggu kedaluwarsa 24 jam. Kegagalan di sesi berjalan
  // tetap ditandai dan tampil berlabel Off (sessionFailedIds).
  function pruneStaleLocalMarks(list) {
    let changedOffline = false;
    let changedExclude = false;
    (list || []).forEach((s) => {
      if (!s || s.status !== 'online') return;
      if ([400, 401, 403, 405, 406, 429, 451].includes(Number(s.httpCode || 0))) return;
      if (offlineMarks[s.id]) { delete offlineMarks[s.id]; changedOffline = true; }
      if (excludeMarks[s.id]) { delete excludeMarks[s.id]; changedExclude = true; }
    });
    if (changedOffline) saveOfflineMarks();
    if (changedExclude) saveExcludeMarks();
  }
  pruneStaleLocalMarks(stations);
  function isExcluded(station) {
    return Boolean(station && excludeMarks[station.id]);
  }
  function excludeStation(station, reason) {
    if (!station) return;
    excludeMarks[station.id] = { at: Date.now(), reason: reason || 'Geo-block/CORS' };
    saveExcludeMarks();
  }
  function unexcludeStation(station) {
    if (!station || !excludeMarks[station.id]) return;
    delete excludeMarks[station.id];
    saveExcludeMarks();
  }
  function statusOf(station) {
    if (offlineMarks[station.id]) return 'offline';
    return station.status || 'unknown';
  }
  function offlineReason(station) {
    const mark = offlineMarks[station.id];
    if (mark && mark.reason) return mark.reason;
    if (station.status === 'offline') {
      const code = station.httpCode ? ` (HTTP ${station.httpCode})` : '';
      return `Server stream tidak merespons saat pengecekan${code}.`;
    }
    return 'Kanal ditandai offline.';
  }
  const GEO_BLOCK_CODES = new Set([400, 401, 403, 405, 406, 429, 451]);
  function isGeoBlocked(station) {
    if (!station) return false;
    const code = Number(station.httpCode || 0);
    if (GEO_BLOCK_CODES.has(code)) return true;
    const mark = offlineMarks[station.id];
    const reason = String((mark && mark.reason) || '');
    return /geo-block|cors|alternatif gagal/i.test(reason);
  }
  function markOffline(station, reason) {
    if (!station) return;
    // Kegagalan sesaat di browser ini bukan bukti kanal harus disembunyikan
    // permanen: cukup tandai offline + label Off, jangan di-exclude.
    sessionFailedIds.add(station.id);
    offlineMarks[station.id] = { at: Date.now(), reason };
    saveOfflineMarks();
    refreshStatusUI();
  }
  function markOnline(station) {
    if (!station) return;
    sessionFailedIds.delete(station.id);
    let changed = false;
    if (offlineMarks[station.id]) { delete offlineMarks[station.id]; saveOfflineMarks(); changed = true; }
    if (excludeMarks[station.id]) { delete excludeMarks[station.id]; saveExcludeMarks(); changed = true; }
    if (changed) refreshStatusUI();
  }

  function updateStatusBadges() {
    const byId = new Map(stations.map((s) => [s.id, s]));
    listEl.querySelectorAll('.row').forEach((row) => {
      const station = byId.get(row.dataset.id);
      if (!station) return;
      const status = statusOf(station);
      row.dataset.status = status;
      let badge = row.querySelector('.row-status');
      if (status === 'offline') {
        if (!badge) {
          badge = document.createElement('span');
          const main = row.querySelector('.row-main');
          if (main) main.appendChild(badge);
        }
        badge.className = 'row-status offline';
        badge.textContent = 'Off';
        badge.title = offlineReason(station);
      } else if (badge) {
        // Badge online tidak ditampilkan; hanya tanda offline yang tetap ada.
        badge.remove();
      }
    });
  }

  function refreshStatusUI() {
    // Jangan render ulang saat status berubah: kanal yang baru gagal harus
    // tetap terlihat berlabel Off, bukan hilang dari daftar/pencarian.
    updateStatusBadges();
    updateInfoBar();
  }

  function formatWhen(ts) {
    if (!ts) return 'data bawaan halaman';
    try {
      return new Date(ts).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
    } catch { return new Date(ts).toLocaleString(); }
  }

  function pageStations() {
    return stations.filter((s) => s.type === page);
  }

  // Notifikasi singkat menggantikan bar status yang dihapus.
  let toastTimer = null;
  function toast(message) {
    let el = document.getElementById('app-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'app-toast';
      el.className = 'toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
  }

  function updateInfoBar(message) {
    if (message) {
      if (updateText) updateText.textContent = message;
      else toast(message);
      return;
    }
    if (!updateText) return;
    const own = pageStations();
    const offline = own.filter((s) => statusOf(s) === 'offline').length;
    const unknown = own.filter((s) => statusOf(s) === 'unknown').length;
    updateText.textContent =
      `${own.length} ${isTv ? 'kanal' : 'stasiun'} · ${formatWhen(lastRefresh)} · ${offline} offline` +
      (unknown ? ` · ${unknown} belum terverifikasi` : '');
  }

  async function refreshData(manual) {
    if (refreshing) return;
    refreshing = true;
    if (manual && updateText) updateInfoBar('Memuat daftar terbaru…');
    if (refreshBtn) refreshBtn.classList.add('busy');
    try {
      if (location.protocol === 'file:') {
        throw new Error('buka lewat server (http), bukan file://');
      }
      const res = await fetch(`${DATA_URL}?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const fresh = mergeSourceChannels(dedupe(await res.json()));
      if (!fresh.length) throw new Error('data kosong');
      const sameOrder =
        fresh.length === stations.length &&
        fresh.every((s, i) => s.id === stations[i].id);
      const scrollY = window.scrollY;
      if (sameOrder) {
        // Objek yang sama dipakai baris, jadi URL/status baru langsung terpakai.
        fresh.forEach((s, i) => Object.assign(stations[i], s));
      } else {
        stations = fresh;
        render();
        renderProvinsi();
      }
      lastRefresh = Date.now();
      try { localStorage.setItem(LAST_REFRESH_KEY, String(lastRefresh)); } catch { /* ignore */ }
      // Data segar yang menyatakan kanal online membatalkan tanda gagal
      // lokal lama (offline maupun exclude), sama seperti saat muat awal.
      pruneStaleLocalMarks(fresh);
      refreshStatusUI();
      if (window.scrollY !== scrollY) window.scrollTo(0, scrollY);
      if (manual) toast('Daftar diperbarui');
    } catch (err) {
      updateInfoBar(`Gagal memperbarui (${err.message}). Menampilkan data tersimpan.`);
    } finally {
      refreshing = false;
      if (refreshBtn) refreshBtn.classList.remove('busy');
    }
  }

  // --- Helpers ---
  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function regionOf(station) {
    if (station.province && station.province !== 'Indonesia') return station.province;
    return 'Indonesia';
  }

  function flagEmoji(cc) {
    const code = String(cc || '').toUpperCase();
    if (!/^[A-Z]{2}$/.test(code)) return '';
    return String.fromCodePoint(...[...code].map((c) => 127397 + c.charCodeAt(0)));
  }

  function matchesSearch(s, q) {
    if (!q) return true;
    const needle = q.toLowerCase();
    return [s.name, s.city, s.province, s.desc, s.category]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(needle));
  }

  function matchesFilter(s, filter) {
    if (filter === 'all') return true;
    // Kategori nasional/regional hanya berlaku untuk kanal Indonesia.
    if ((filter === 'nasional' || filter === 'regional') &&
        normalizeCountry(s.country) !== 'ID') return false;
    return s.category === filter;
  }

  // Urutan selalu berdasarkan nama.
  function sortItems(items) {
    return items.slice().sort((a, b) => String(a.name || '')
      .localeCompare(String(b.name || ''), 'id', { numeric: true, sensitivity: 'base' }));
  }

  function visibleStation(s, ignoreSearch) {
    const country = normalizeCountry(s.country);
    // Pencarian eksplisit selalu menemukan kanal, termasuk yang gagal/offline
    // (tampil berlabel Off dan bisa dicoba lagi); penyembunyian hideOffline
    // hanya berlaku untuk daftar jelajah dan navigasi Berikutnya/Sebelumnya.
    const keepVisible = sessionFailedIds.has(s.id) ||
      (!ignoreSearch && Boolean(searchQuery)) ||
      (currentStation && currentStation.id === s.id) ||
      (videoStation && videoStation.id === s.id);
    return s.type === page &&
      !(hideOffline && !keepVisible &&
        (statusOf(s) === 'offline' || isGeoBlocked(s) || isExcluded(s))) &&
      (!countryFilters.length || countryFilters.includes(country)) &&
      (!provinceFilter || (s.province || 'Indonesia') === provinceFilter) &&
      matchesFilter(s, pageFilter) &&
      (ignoreSearch || matchesSearch(s, searchQuery));
  }
  // Daftar navigasi Berikutnya/Sebelumnya: abaikan kata pencarian supaya
  // kanal berikutnya tetap ada walau pengguna membuka kanal dari hasil cari.
  function navList() {
    return sortItems(stations.filter((s) => visibleStation(s, true)));
  }

  function markPlayingRow() {
    listEl.querySelectorAll('.row.is-playing').forEach((el) => el.classList.remove('is-playing'));
    if (!currentStation) return;
    const row = listEl.querySelector(`.row[data-id="${currentStation.id}"]`);
    if (row) row.classList.add('is-playing');
  }

  // --- Render row ---
  function createRow(station) {
    const row = document.createElement('div');
    row.className = 'row';
    row.dataset.id = station.id;
    const status = statusOf(station);
    row.dataset.status = status;
    row.setAttribute('role', 'listitem');
    row.setAttribute('tabindex', '0');
    row.setAttribute('aria-label', `Putar ${station.name}`);

    const initials = String(station.name || '')
      .split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 2)
      .map((w) => w[0].toUpperCase()).join('') || '?';
    // Inisial tampil selama logo belum/gagal dimuat; img baru menutupinya
    // setelah benar-benar termuat (kelas loaded), bukan sejak awal.
    const logo = station.logo
      ? `<span class="row-logo-initials" aria-hidden="true">${escapeHtml(initials)}</span><img src="${escapeHtml(station.logo)}" alt="" loading="lazy" referrerpolicy="no-referrer"
          onload="this.classList.add('loaded')" onerror="this.remove()" />`
      : `<span class="row-logo-initials" aria-hidden="true">${escapeHtml(initials)}</span>`;
    const statusBadge = status === 'offline'
      ? `<span class="row-status offline" title="${escapeHtml(offlineReason(station))}">Off</span>`
      : '';
    const flag = flagEmoji(station.country);
    const flagHtml = flag ? `<span class="row-flag" title="${escapeHtml(station.country || '')}">${flag}</span>` : '';

    row.innerHTML = `
      <span class="row-index" aria-hidden="true"></span>
      <div class="row-logo">${logo}</div>
      <div class="row-main">
        <span class="row-name">${flagHtml}${escapeHtml(station.name)}</span>
        <span class="row-region">${escapeHtml(regionOf(station))}</span>
        ${statusBadge}
      </div>
    `;

    const play = (e) => {
      if (e) e.stopPropagation();
      playStation(station);
    };
    row.addEventListener('click', () => play());
    row.addEventListener('keydown', (e) => {
      const key = e.key;
      if (key === 'Enter' || key === ' ') { e.preventDefault(); play(); }
    });
    row.addEventListener('focus', () => {
      row.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });

    const msBuf = bufferStats[station.id];
    const lvlBuf = bufferLevel(msBuf);
    if (lvlBuf) {
      const line = document.createElement('span');
      line.className = 'row-buffer-line ' + lvlBuf;
      line.title = `Buffer: ${(msBuf / 1000).toFixed(1)}s`;
      row.appendChild(line);
    }
    if (currentStation && currentStation.id === station.id) row.classList.add('is-playing');
    return row;
  }

  function render() {
    const items = sortItems(stations.filter((s) => visibleStation(s)));
    const frag = document.createDocumentFragment();
    const groupByAlpha = !gridView && isTv;

    let lastLetter = '';
    items.forEach((s) => {
      if (groupByAlpha) {
        const raw = String(s.name || '').trim();
        const ch = raw ? raw[0].toUpperCase() : '#';
        const letter = /[A-Z0-9]/.test(ch) ? (/[0-9]/.test(ch) ? '0-9' : ch) : '#';
        if (letter !== lastLetter) {
          lastLetter = letter;
          const sep = document.createElement('div');
          sep.className = 'list-group';
          sep.setAttribute('role', 'separator');
          sep.textContent = letter;
          frag.appendChild(sep);
        }
      }
      frag.appendChild(createRow(s));
    });
    listEl.replaceChildren(frag);

    emptyEl.hidden = items.length !== 0;
    if (countryBtn) {
      countryBtn.hidden = false;
      if (countryFilters.length) {
        const flags = countryFilters.map((c) => flagEmoji(c) || '🌐');
        countryBtn.textContent = countryFilters.length > 1
          ? `${flags[0]} +${countryFilters.length - 1}`
          : flags[0];
        let names = countryFilters.join(', ');
        try {
          const display = new Intl.DisplayNames(['id'], { type: 'region' });
          names = countryFilters.map((c) => display.of(c) || c).join(', ');
        } catch { /* ignore */ }
        const label = `Negara: ${names}. Klik untuk pilih negara.`;
        countryBtn.title = label;
        countryBtn.setAttribute('aria-label', label);
      } else {
        countryBtn.textContent = '🌐';
        countryBtn.title = 'Semua negara. Klik untuk pilih negara.';
        countryBtn.setAttribute('aria-label', 'Semua negara. Klik untuk pilih negara.');
      }
    }
    if (countEl) countEl.textContent = `${items.length} ${isTv ? 'kanal' : 'stasiun'}`;
  }

  // --- Province chips ---
  function renderProvinsi() {
    if (!provinsiGrid) return;
    const map = new Map();
    pageStations().forEach((s) => {
      const prov = s.province || 'Indonesia';
      map.set(prov, (map.get(prov) || 0) + 1);
    });

    const sorted = Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0], 'id'));
    const frag = document.createDocumentFragment();
    sorted.forEach(([name, count]) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip' + (provinceFilter === name ? ' active' : '');
      chip.setAttribute('aria-pressed', String(provinceFilter === name));
      chip.title = 'Klik lagi untuk menghapus filter';
      chip.innerHTML = `📍 ${escapeHtml(name)} <span class="n">${count}</span>`;
      chip.addEventListener('click', () => {
        provinceFilter = provinceFilter === name ? '' : name;
        provinsiGrid.querySelectorAll('.chip').forEach((c) => {
          const active = c === chip && provinceFilter === name;
          c.classList.toggle('active', active);
          c.setAttribute('aria-pressed', String(active));
        });
        render();
        document.getElementById('utama').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      frag.appendChild(chip);
    });
    provinsiGrid.replaceChildren(frag);
  }

  function applyView() {
    // TV = grid, Radio = daftar; pengguna tidak bisa mengganti mode tampilan.
    listEl.classList.toggle('view-grid', gridView);
  }

  // --- Audio player ---
  function ensureAudio() {
    if (audio) return audio;
    audio = new Audio();
    audio.volume = 1;
    audio.preload = 'none';
    audio.addEventListener('playing', () => {
      audioFailed = false;
      if (fpActions) fpActions.hidden = true;
      if (fpPlay) fpPlay.textContent = '⏸';
      setStatus('Sedang diputar');
      markOnline(currentStation);
      if (scanning && currentStation && bufferStartAt && bufferStartStationId === currentStation.id) {
        setBufferStat(currentStation.id, Date.now() - bufferStartAt);
        bufferStartAt = 0; bufferStartStationId = null;
        clearBufferWatchdog();
        setTimeout(() => { if (scanning) advanceScan(); }, 400);
      }
    });
    audio.addEventListener('pause', () => {
      if (fpPlay && !audioFailed) fpPlay.textContent = '▶';
      if (currentStation && !audioFailed) setStatus('Dijeda');
    });
    audio.addEventListener('waiting', () => { if (!audioFailed) setStatus('Memuat…'); });
    audio.addEventListener('error', () => {
      if (!currentStation || !audio.getAttribute('src')) return;
      // Serahkan ke rantai kandidat: masih mungkin ada stream alternatif.
      if (audioErrorHandler) { audioErrorHandler(); return; }
      failAudio(currentStation, 0);
    });
    audio.addEventListener('ended', () => setStatus('Stream berakhir'));
    return audio;
  }
  function setStatus(msg) { if (fpStatus) { fpStatus.textContent = msg; fpStatus.title = msg; } }
  function setOverlayLevel(level) {
    if (!videoOverlay) return;
    videoOverlay.classList.remove('level-green', 'level-yellow', 'level-red');
    if (level) videoOverlay.classList.add('level-' + level);
  }
  function showVideoOverlay(msg, level) {
    if (videoOverlayText) videoOverlayText.textContent = msg || 'Memuat…';
    if (level !== undefined) setOverlayLevel(level || '');
    if (videoOverlay) videoOverlay.hidden = false;
  }
  function hideVideoOverlay() {
    if (videoOverlay) {
      videoOverlay.hidden = true;
      videoOverlay.classList.remove('failed');
      setOverlayLevel('');
    }
    if (videoActions) videoActions.hidden = true;
  }
  function showVideoFailure(message) {
    clearBufferWatchdog();
    showVideoOverlay(message, 'red');
    if (videoOverlay) videoOverlay.classList.add('failed');
    if (videoActions) videoActions.hidden = false;
  }
  function setVideoStatus(msg) {
    const m = String(msg || '');
    const watchdogActive = !!(bufferWatchdog || bufferWatchdog2);
    if (/memuat|buffer|mencoba alternatif|menghubungkan/i.test(m)) {
      if (!watchdogActive) showVideoOverlay(m);
      else if (videoOverlayText) videoOverlayText.textContent = m;
    } else if (/sedang ditonton|klik tombol putar|dijeda|stream berakhir/i.test(m)) {
      hideVideoOverlay();
      if (/sedang ditonton/i.test(m)) clearBufferWatchdog();
    } else if (/gagal|tidak tersedia|offline|geo-block/i.test(m)) {
      showVideoFailure(m);
    }
    if (/memuat stream|buffer|mencoba alternatif/i.test(m)) armBufferWatchdog();
  }

  function stopAudio() {
    audioSession++;
    audioErrorHandler = null;
    audioFailed = false;
    if (fpActions) fpActions.hidden = true;
    if (hls) { try { hls.destroy(); } catch { /* ignore */ } hls = null; }
    if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
    if (fpPlay) fpPlay.textContent = '▶';
  }

  function glowNavBtn(btn) {
    if (!btn) return;
    btn.classList.add('glow');
    clearTimeout(btn._glowTimer);
    btn._glowTimer = setTimeout(() => btn.classList.remove('glow'), 350);
  }
  function clearBufferWatchdog() {
    if (bufferWatchdog) { clearTimeout(bufferWatchdog); bufferWatchdog = null; }
    if (bufferWatchdog2) { clearTimeout(bufferWatchdog2); bufferWatchdog2 = null; }
    if (scanTimer) { clearTimeout(scanTimer); scanTimer = null; }
  }
  function armBufferWatchdog() {
    if (bufferWatchdog || bufferWatchdog2 || scanTimer) return;
    if (!videoStation || videoModal.hidden) return;
    const station = videoStation;
    const session = videoSession;
    bufferStartAt = Date.now();
    bufferStartStationId = station.id;
    showVideoOverlay(scanning ? 'Scanning…' : 'Memuat video…', 'green');

    if (scanning) {
      bufferWatchdog = setTimeout(() => {
        bufferWatchdog = null;
        if (session !== videoSession || videoStation !== station) return;
        setBufferStat(station.id, 4000);
        showVideoOverlay('Scan: 3-5s (kuning)…', 'yellow');
      }, 3000);
      bufferWatchdog2 = setTimeout(() => {
        bufferWatchdog2 = null;
        if (session !== videoSession || videoStation !== station) return;
        setBufferStat(station.id, 7000);
        showVideoOverlay('Scan: 6-10s (merah)…', 'red');
      }, 6000);
      scanTimer = setTimeout(() => {
        scanTimer = null;
        if (session !== videoSession || videoStation !== station) return;
        setBufferStat(station.id, 10000);
        showVideoOverlay('Scan: timeout 10s', 'red');
        setTimeout(() => { if (scanning) advanceScan(); }, 250);
      }, 10000);
      return;
    }

    bufferWatchdog = setTimeout(() => {
      bufferWatchdog = null;
      if (session !== videoSession || videoStation !== station || videoModal.hidden) return;
      if (videoPlayer && videoPlayer.paused) return;
      setBufferStat(station.id, 3000);
      showVideoOverlay('Memuat lambat… (3s)', 'yellow');
    }, 3000);

    bufferWatchdog2 = setTimeout(() => {
      bufferWatchdog2 = null;
      if (session !== videoSession || videoStation !== station || videoModal.hidden) return;
      if (videoPlayer && videoPlayer.paused) return;
      setBufferStat(station.id, 6000);
      showVideoOverlay('Buffering lama… (6s)', 'red');
    }, 6000);

    scanTimer = setTimeout(() => {
      scanTimer = null;
      if (session !== videoSession || videoStation !== station || videoModal.hidden) return;
      if (videoPlayer && videoPlayer.paused) return;
      setBufferStat(station.id, 10000);
      showVideoOverlay('Buffering > 10 detik', 'red');
      // Tanpa dialog native: confirm() membekukan JS halaman sehingga
      // perintah QR Remote dari HP tidak bisa masuk selama dialog tampil.
      // Auto-next menyala = langsung pindah; mati = tetap menunggu.
      if (!autoNextOnBuffer) {
        clearBufferWatchdog();
        armBufferWatchdog();
        showVideoOverlay('Menunggu buffering… (auto-next off)', 'yellow');
        return;
      }
      markOffline(station, 'Buffering > 10 detik');
      toast('Buffering lama, pindah ke kanal berikutnya');
      switchVideoBy(1, true);
    }, 10000);
  }
  function navItemsFor(station) {
    const visible = navList();
    if (station && visible.some((s) => s.id === station.id)) {
      navSnapshot = visible;
      return visible;
    }
    // Kanal aktif mungkin sudah ditandai Off: pakai potret daftar terakhir
    // supaya Berikutnya/Sebelumnya tetap bergerak dari posisi yang benar.
    if (navSnapshot.length) return navSnapshot;
    return visible;
  }
  function switchVideoBy(delta, skipFailed) {
    if (!isTv) return;
    const items = navItemsFor(videoStation);
    if (!items.length) return;
    const idx = videoStation ? items.findIndex((s) => s.id === videoStation.id) : -1;
    let next = idx < 0 ? 0 : (idx + delta + items.length) % items.length;
    if (skipFailed) {
      for (let step = 0; step < items.length; step++) {
        const cand = items[next];
        if (!sessionFailedIds.has(cand.id) && statusOf(cand) !== 'offline') break;
        next = (next + delta + items.length) % items.length;
      }
    }
    glowNavBtn(delta < 0 ? videoPrev : videoNext);
    playVideo(items[next]);
  }
  function switchAudioBy(delta, skipFailed) {
    const items = navSnapshot.length ? navSnapshot : navList();
    if (!items.length) return;
    const idx = currentStation ? items.findIndex((s) => s.id === currentStation.id) : -1;
    let next = idx < 0 ? 0 : (idx + delta + items.length) % items.length;
    if (skipFailed) {
      for (let step = 0; step < items.length; step++) {
        const cand = items[next];
        if (!sessionFailedIds.has(cand.id) && statusOf(cand) !== 'offline') break;
        next = (next + delta + items.length) % items.length;
      }
    }
    playAudio(items[next]);
  }

  function setScanMode(on) {
    if (scanModeTimer) { clearTimeout(scanModeTimer); scanModeTimer = null; }
    if (videoModal) videoModal.classList.toggle('scan-mode', !!on);
    if (scanProgress) scanProgress.hidden = !on;
    if (scanList) { scanList.hidden = !on; if (!on) scanList.innerHTML = ''; }
  }
  function renderScanList() {
    if (!scanList) return;
    scanList.innerHTML = '';
    const frag = document.createDocumentFragment();
    scanQueue.forEach((st, i) => {
      const item = document.createElement('div');
      const lvl = bufferLevel(bufferStats[st.id]);
      item.className = 'scan-item' + (i === scanIndex ? ' active' : '') + (lvl ? ' ' + lvl : '');
      item.dataset.id = st.id;
      item.innerHTML = `<span class="dot"></span><span class="name">${escapeHtml(st.name || '')}</span>`;
      item.addEventListener('click', () => { if (scanning) { scanIndex = i - 1; scanAdvanceLock = 0; advanceScan(); } });
      frag.appendChild(item);
    });
    scanList.appendChild(frag);
  }
  function updateScanProgress() {
    const total = scanQueue.length || 1;
    const done = Math.min(scanIndex + 1, total);
    const pct = Math.round((done / total) * 100);
    if (scanProgressFill) scanProgressFill.style.width = pct + '%';
    if (scanProgressText) scanProgressText.textContent = scanning ? `Scanning ${done}/${total}` : `Selesai ${total}/${total}`;
    if (scanList) {
      scanList.querySelectorAll('.scan-item').forEach((el, i) => {
        el.classList.toggle('active', i === scanIndex);
        const id = el.dataset.id;
        const lvl = bufferLevel(bufferStats[id]);
        el.classList.remove('green','yellow','red');
        if (lvl) el.classList.add(lvl);
      });
      const active = scanList.querySelector('.scan-item.active');
      if (active) active.scrollIntoView({ block: 'nearest' });
    }
  }
  function stopScan(msg) {
    scanning = false;
    if (scanProgressFill) scanProgressFill.style.width = '100%';
    if (scanProgressText) scanProgressText.textContent = 'Scan selesai';
    scanModeTimer = setTimeout(() => { scanModeTimer = null; setScanMode(false); }, 800);
    scanQueue = [];
    scanIndex = 0;
    scanAdvanceLock = 0;
    if (scanBtn) { scanBtn.classList.remove('busy'); scanBtn.textContent = '🔍 Scan Kanal'; }
    if (msg) toast(msg);
  }
  function advanceScan() {
    if (!scanning) return;
    const now = Date.now();
    if (now - scanAdvanceLock < 800) return;
    scanAdvanceLock = now;
    scanIndex++;
    if (scanIndex >= scanQueue.length) {
      stopScan(`Scan selesai: ${scanQueue.length} kanal`);
      return;
    }
    const st = scanQueue[scanIndex];
    if (scanBtn) scanBtn.textContent = `⏳ Scan ${scanIndex + 1}/${scanQueue.length}`;
    updateScanProgress();
    scanInternalPlay = true;
    playStation(st);
    scanInternalPlay = false;
  }
  function startScan() {
    if (scanning) { stopScan('Scan dihentikan'); return; }
    const items = stations.filter((s) => visibleStation(s));
    if (!items.length) { toast('Tidak ada kanal untuk discan'); return; }
    scanning = true;
    scanQueue = items.slice();
    scanIndex = 0;
    if (scanBtn) { scanBtn.classList.add('busy'); scanBtn.textContent = `⏳ Scan 1/${scanQueue.length}`; }
    toast(`Mulai scan ${scanQueue.length} kanal…`);
    setScanMode(isTv);
    if (isTv) { renderScanList(); updateScanProgress(); }
    scanInternalPlay = true;
    playStation(scanQueue[0]);
    scanInternalPlay = false;
  }

  function closeVideo() {
    videoSession++;
    clearBufferWatchdog();
    hideVideoOverlay();
    videoStation = null;
    videoHasPlayed = false;
    if (videoHls) { try { videoHls.destroy(); } catch { /* ignore */ } videoHls = null; }
    if (videoPlayer) { videoPlayer.pause(); videoPlayer.removeAttribute('src'); videoPlayer.load(); }
    syncCcUi();
    videoModal.hidden = true;
    document.body.classList.remove('video-open');
  }

  // Susun daftar candidate stream: utama dulu, baru alternatif dari playlist eksternal.
  // URL http:// dicoba versi HTTPS-nya dulu; di halaman HTTPS versi http-nya
  // sendiri pasti diblokir browser (mixed content), jadi dilewati dan dihitung
  // supaya pesan gagalnya bisa menjelaskan hal itu.
  function streamCandidates(station) {
    const raw = [];
    if (station.stream) raw.push(station.stream);
    if (Array.isArray(station.alternatives)) {
      for (const u of station.alternatives) if (u && !raw.includes(u)) raw.push(u);
    }
    const list = [];
    let skippedHttp = 0;
    const onHttps = location.protocol === 'https:';
    raw.forEach((u) => {
      const url = String(u);
      if (/^http:\/\//i.test(url)) {
        const upgraded = url.replace(/^http:\/\//i, 'https://');
        if (!list.includes(upgraded)) list.push(upgraded);
        if (onHttps) skippedHttp++;
        else if (!list.includes(url)) list.push(url);
      } else if (!list.includes(url)) {
        list.push(url);
      }
    });
    return { list, skippedHttp };
  }
  function failureMessage(kind, skippedHttp) {
    let msg = kind === 'radio'
      ? 'Gagal memuat stream. Stasiun ditandai Off di daftar.'
      : 'Semua stream gagal diputar. Kanal ditandai Off di daftar, mungkin offline atau geo-blocked.';
    if (skippedHttp) {
      msg += ' Sebagian stream hanya tersedia lewat HTTP dan diblokir browser di halaman HTTPS.';
    }
    return msg;
  }

  function playVideo(station) {
    videoSession++;
    clearBufferWatchdog();
    if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
    if (hls) { try { hls.destroy(); } catch { /* ignore */ } hls = null; }
    if (videoHls) { try { videoHls.destroy(); } catch { /* ignore */ } videoHls = null; }
    currentStation = null;
    markPlayingRow();
    fp.hidden = true;
    videoStation = station;
    document.body.classList.remove('player-open');
    document.body.classList.add('video-open');

    videoHasPlayed = false;
    navItemsFor(station);
    videoTitle.textContent = station.name || 'Channel TV';
    videoSub.textContent = regionOf(station);
    videoModal.hidden = false;
    hideVideoOverlay();
    setVideoStatus('Memuat stream…');
    syncCcUi();

    loadAlternatives();
    tryNextStream(station, 0);
  }

  async function tryNextStream(station, index) {
    const session = videoSession;
    if (videoStation !== station) return;
    if (videoHls) { try { videoHls.destroy(); } catch { /* ignore */ } videoHls = null; }
    const { list: candidates, skippedHttp } = streamCandidates(station);
    if (index >= candidates.length) {
      // Belum menyerah sebelum playlist alternatif eksternal selesai dimuat.
      if (!altStreamsReady) {
        setVideoStatus('Mencoba alternatif dari playlist lain…');
        await loadAlternatives();
        if (session !== videoSession || videoStation !== station) return;
        if (streamCandidates(station).list.length > candidates.length) {
          tryNextStream(station, index);
          return;
        }
      }
      showVideoFailure(failureMessage('tv', skippedHttp));
      markOffline(station, 'Semua alternatif gagal (geo-blocked/CORS).');
      if (scanning) {
        setBufferStat(station.id, 10000);
        clearBufferWatchdog();
        setTimeout(() => { if (scanning) advanceScan(); }, 350);
      }
      return;
    }
    const url = candidates[index];
    const isHls = /\.m3u8(\?|$)/i.test(url) || /playlist\.m3u8/i.test(url);
    setVideoStatus(index === 0 ? 'Memuat stream…' : `Mencoba alternatif ${index + 1}/${candidates.length}…`);

    if (!isHls || !window.Hls || !window.Hls.isSupported()) {
      let settled = false;
      const fail = () => {
        if (settled || session !== videoSession || videoStation !== station) return;
        settled = true;
        tryNextStream(station, index + 1);
      };
      videoPlayer.onerror = fail;
      videoPlayer.src = url;
      videoPlayer.onloadedmetadata = () => { syncCcUi(); applyCc(); };
      videoPlayer.play().then(() => {
        if (session !== videoSession || videoStation !== station) return;
        settled = true;
        videoHasPlayed = true;
        setVideoStatus('Sedang ditonton');
        markOnline(station);
        syncCcUi(); applyCc();
      }).catch(() => {
        if (session !== videoSession || videoStation !== station) return;
        // Autoplay ditolak bukan berarti stream mati; error jaringan
        // ditangani videoPlayer.onerror di atas.
        setVideoStatus('Klik tombol putar pada video.');
      });
      return;
    }

    startHlsVideo(station, url, videoSession, index, candidates.length);
  }

  // --- Subtitle / CC (tahap 1: bawaan stream) ---
  function ccTracks() {
    if (videoHls && Array.isArray(videoHls.subtitleTracks) && videoHls.subtitleTracks.length) {
      return videoHls.subtitleTracks.map((t, i) => ({ id: String(i), lang: (t.lang || '').toLowerCase(), label: t.name || t.lang || `Sub ${i + 1}`, hls: true, idx: i }));
    }
    const tt = videoPlayer ? Array.from(videoPlayer.textTracks || []) : [];
    return tt.map((t, i) => ({ id: `tt:${i}`, lang: (t.language || '').toLowerCase(), label: t.label || t.language || `Sub ${i + 1}`, hls: false, idx: i, track: t }))
      .filter(t => ['subtitles','captions'].includes((t.track && t.track.kind) || 'subtitles'));
  }
  function pickEnglishTrack(tracks) {
    return tracks.find(t => t.lang === 'en' || t.lang.startsWith('en-') || /english/i.test(t.label))
      || tracks.find(t => t.lang === 'eng')
      || null;
  }
  function syncCcUi() {
    const tracks = ccTracks();
    const has = tracks.length > 0;
    if (videoCc) {
      videoCc.disabled = !has;
      videoCc.setAttribute('aria-pressed', String(ccEnabled && has));
      videoCc.classList.toggle('active', ccEnabled && has);
      videoCc.title = has ? (ccEnabled ? 'Matikan subtitle' : 'Aktifkan subtitle') : 'Subtitle tidak tersedia';
    }
    if (videoCcTrack) {
      videoCcTrack.hidden = !has;
      videoCcTrack.innerHTML = '';
      if (has) {
        const off = document.createElement('option');
        off.value = 'off'; off.textContent = 'CC: Off';
        videoCcTrack.appendChild(off);
        tracks.forEach(t => {
          const opt = document.createElement('option');
          opt.value = t.id; opt.textContent = t.label || t.lang || t.id;
          videoCcTrack.appendChild(opt);
        });
        const current = currentCcTrackId(tracks);
        videoCcTrack.value = (!ccEnabled || !current) ? 'off' : current;
      }
    }
  }
  function currentCcTrackId(tracks) {
    if (videoHls && Array.isArray(videoHls.subtitleTracks) && videoHls.subtitleTracks.length) {
      const idx = videoHls.subtitleTrack;
      return (idx >= 0 && tracks[idx]) ? tracks[idx].id : null;
    }
    const showing = tracks.find(t => t.track && t.track.mode === 'showing');
    return showing ? showing.id : null;
  }
  function applyCc(tracks) {
    tracks = tracks || ccTracks();
    if (!tracks.length) {
      if (videoHls) { try { videoHls.subtitleTrack = -1; videoHls.subtitleDisplay = false; } catch {} }
      syncCcUi();
      return;
    }
    let target = null;
    if (ccEnabled) {
      target = tracks.find(t => t.id === ccTrackId) || pickEnglishTrack(tracks) || tracks[0];
    }
    if (videoHls && Array.isArray(videoHls.subtitleTracks) && videoHls.subtitleTracks.length) {
      try {
        videoHls.subtitleDisplay = !!target;
        videoHls.subtitleTrack = target ? target.idx : -1;
      } catch {}
    } else if (videoPlayer) {
      Array.from(videoPlayer.textTracks || []).forEach((t, i) => {
        if (['subtitles','captions'].includes(t.kind)) t.mode = (target && target.idx === i) ? 'showing' : 'disabled';
      });
    }
    if (target) { ccTrackId = target.id; }
    try { localStorage.setItem(CC_KEY, ccEnabled ? (target ? target.lang || target.id : 'en') : 'off'); } catch {}
    syncCcUi();
  }
  function setupCcListeners() {
    if (videoCc) {
      videoCc.addEventListener('click', () => {
        const tracks = ccTracks();
        if (!tracks.length) return;
        ccEnabled = !ccEnabled;
        if (ccEnabled && !pickEnglishTrack(tracks) && !tracks.find(t=>t.id===ccTrackId)) ccTrackId = tracks[0].id;
        if (ccEnabled && ccTrackId === 'off') { const en = pickEnglishTrack(tracks); ccTrackId = en ? en.id : tracks[0].id; }
        applyCc(tracks);
      });
    }
    if (videoCcTrack) {
      videoCcTrack.addEventListener('change', () => {
        const val = videoCcTrack.value;
        if (val === 'off') { ccEnabled = false; }
        else { ccEnabled = true; ccTrackId = val; }
        applyCc();
      });
    }
    if (videoPlayer) {
      videoPlayer.textTracks && videoPlayer.textTracks.addEventListener && videoPlayer.textTracks.addEventListener('addtrack', () => { syncCcUi(); applyCc(); });
    }
  }
  setupCcListeners();

  // Beban encoder/decoder dibatasi maks 480p: ABR hls.js tidak boleh naik
  // melebihi tinggi ini (varian 480p ≈ 410 ribu piksel vs 720p ≈ 920 ribu piksel).
  const MAX_HLS_HEIGHT = 480;
  function capHlsHeight(hls) {
    try {
      const levels = (hls.levels || []).map((l, i) => ({ i, h: l.height || 0 }));
      let cap = null;
      for (const l of levels) {
        if (l.h > 0 && l.h <= MAX_HLS_HEIGHT && (!cap || l.h > cap.h || (l.h === cap.h && l.i > cap.i))) cap = l;
      }
      if (cap) hls.autoLevelCapping = cap.i;
      // Semua varian di atas 480p: pakai varian terendah yang tersedia.
      else if (levels.length) hls.autoLevelCapping = 0;
    } catch { /* ignore */ }
  }

  // Konfigurasi hls.js: cepat mulai, stabil saat jaringan jelek, max 480p.
  function stableHlsConfig() {
    const cfg = {
      enableWorker: true,
      lowLatencyMode: false,
      startLevel: 0,
      capLevelToPlayerSize: false,
      autoStartLoad: true,
      // Mulai dari varian terendah, lalu naik pelan-pelan mengikuti bandwidth.
      abrEwmaDefaultEstimate: 250000,
      abrEwmaFastLive: 4,
      abrEwmaSlowLive: 12,
      abrEwmaFastVoD: 4,
      abrEwmaSlowVoD: 12,
      abrBandWidthFactor: 0.9,
      abrBandWidthUpFactor: 0.55,
      // Buffer tetap hemat bandwidth tanpa menyimpan video ke Cache Storage.
      maxBufferLength: 30,
      maxMaxBufferLength: 60,
      maxBufferSize: 30 * 1000 * 1000,
      backBufferLength: 30,
      maxBufferHole: 1.5,
      highBufferWatchdogPeriod: 2,
      fragLoadingTimeOut: 20000,
      manifestLoadingTimeOut: 15000,
      levelLoadingTimeOut: 15000,
      fragLoadingMaxRetry: 6,
      fragLoadingMaxRetryTimeout: 15000,
      manifestLoadingMaxRetry: 4,
      manifestLoadingMaxRetryTimeout: 12000,
      levelLoadingMaxRetry: 4,
      levelLoadingMaxRetryTimeout: 12000,
      startFragPrefetch: true,
      testBandwidth: true,
      progressive: true,
      enableWebVTT: true,
      appendErrorMaxRetry: 3,
      nudgeOffset: 0.1,
      nudgeMaxRetry: 5,
    };
    return cfg;
  }

  async function startHlsVideo(station, url, session, index, total) {
    if (session !== videoSession || videoStation !== station) return;
    setVideoStatus('Memuat stream…');

    const cfg = stableHlsConfig();
    cfg.startLevel = 0;

    videoHls = new window.Hls(cfg);
    videoHls.loadSource(url);
    videoHls.attachMedia(videoPlayer);
    let resolved = false;
    let playingMarked = false;
    let startTimer = null;

    // Deadline khusus saat membuka stream: host mati tidak boleh menggantung
    // sampai timeout hls.js habis. Setelah video pernah berputar, watchdog biasa yang bekerja.
    startTimer = setTimeout(() => {
      startTimer = null;
      if (playingMarked || resolved || session !== videoSession || videoStation !== station) return;
      setVideoStatus('Stream lambat, mencoba alternatif…');
      tryNextStream(station, index + 1);
    }, 7000);

    const markPlaying = () => {
      if (playingMarked || session !== videoSession || videoStation !== station) return;
      playingMarked = true;
      resolved = true;
      videoHasPlayed = true;
      clearTimeout(startTimer); startTimer = null;
      // Setelah kualitas terendah berputar, lepas kunci manual agar ABR bekerja.
      try { if (videoHls) videoHls.currentLevel = -1; } catch { /* ignore */ }
      setVideoStatus('Sedang ditonton');
      markOnline(station);
      clearBufferWatchdog();
      syncCcUi();
      applyCc();
    };
    videoPlayer.addEventListener('playing', markPlaying, { once: true });

    videoHls.on(window.Hls.Events.SUBTITLE_TRACKS_UPDATED, () => { syncCcUi(); applyCc(); });
    videoHls.on(window.Hls.Events.SUBTITLE_TRACK_LOADED, () => { syncCcUi(); });
    videoHls.on(window.Hls.Events.MANIFEST_PARSED, () => {
      if (session !== videoSession || videoStation !== station) return;
      try {
        capHlsHeight(videoHls);
        // startLevel 0 + nextLoadLevel 0 memaksa segmen pertama dari varian terendah.
        // ABR dilepas di event 'playing' lewat currentLevel = -1.
        videoHls.nextLoadLevel = 0;
        videoHls.startLoad(0);
      } catch { /* ignore */ }
      syncCcUi();
      applyCc();
      setVideoStatus('Memuat video…');
      videoPlayer.play().catch(() => setVideoStatus('Klik tombol putar pada video.'));
    });
    videoHls.on(window.Hls.Events.ERROR, (_, data) => {
      if (resolved || session !== videoSession || videoStation !== station) return;
      if (data && data.fatal) {
        resolved = true;
        clearTimeout(startTimer); startTimer = null;
        tryNextStream(station, index + 1);
      }
    });
    const onStalled = () => {
      if (resolved || !videoStation || videoStation !== station) return;
      showVideoOverlay('Buffering… mencoba memulihkan');
      try { videoHls.startLoad(); } catch {}
      armBufferWatchdog();
    };
    videoPlayer.addEventListener('stalled', onStalled);
    videoPlayer.addEventListener('error', () => {
      if (resolved || session !== videoSession || videoStation !== station) return;
      resolved = true;
      clearTimeout(startTimer); startTimer = null;
      tryNextStream(station, index + 1);
    }, { once: true });
  }

  function armAudioScan(station) {
    clearBufferWatchdog();
    bufferStartAt = Date.now();
    bufferStartStationId = station.id;
    
    bufferWatchdog = setTimeout(() => {
      bufferWatchdog = null;
      if (!scanning || !currentStation || currentStation.id !== station.id) return;
      setBufferStat(station.id, 4000);
      setStatus('Scan: 3-5s (kuning)…');
    }, 3000);
    bufferWatchdog2 = setTimeout(() => {
      bufferWatchdog2 = null;
      if (!scanning || !currentStation || currentStation.id !== station.id) return;
      setBufferStat(station.id, 7000);
      setStatus('Scan: 6-10s (merah)…');
    }, 6000);
    scanTimer = setTimeout(() => {
      scanTimer = null;
      if (!scanning || !currentStation || currentStation.id !== station.id) return;
      setBufferStat(station.id, 10000);
      setStatus('Scan: timeout 10s');
      setTimeout(() => { if (scanning) advanceScan(); }, 250);
    }, 10000);
  }

  function failAudio(station, skippedHttp) {
    audioFailed = true;
    audioErrorHandler = null;
    if (fpPlay) fpPlay.textContent = '▶';
    if (fpActions) fpActions.hidden = false;
    setStatus(failureMessage('radio', skippedHttp));
    markOffline(station, 'Gagal diputar di browser ini (bisa geo-blocked/CORS).');
    if (scanning) { clearBufferWatchdog(); setTimeout(() => { if (scanning) advanceScan(); }, 300); }
  }

  async function tryAudioStream(station, index, session) {
    if (session !== audioSession || currentStation !== station) return;
    if (hls) { try { hls.destroy(); } catch { /* ignore */ } hls = null; }
    const a = ensureAudio();
    const { list: candidates, skippedHttp } = streamCandidates(station);
    if (index >= candidates.length) {
      if (!altStreamsReady) {
        setStatus('Mencoba alternatif dari playlist lain…');
        await loadAlternatives();
        if (session !== audioSession || currentStation !== station) return;
        if (streamCandidates(station).list.length > candidates.length) {
          tryAudioStream(station, index, session);
          return;
        }
      }
      failAudio(station, skippedHttp);
      return;
    }
    const url = candidates[index];
    setStatus(index === 0 ? 'Memuat…' : `Mencoba alternatif ${index + 1}/${candidates.length}…`);
    let settled = false;
    const fail = () => {
      if (settled || session !== audioSession || currentStation !== station) return;
      settled = true;
      clearTimeout(timer);
      tryAudioStream(station, index + 1, session);
    };
    // Stream yang menggantung tanpa error tidak boleh mengunci player.
    const timer = setTimeout(() => {
      if (!a.paused && a.readyState >= 2) return;
      fail();
    }, 12000);
    a.addEventListener('playing', () => { settled = true; clearTimeout(timer); }, { once: true });
    audioErrorHandler = fail;

    const isHls = /\.m3u8(\?|$)/i.test(url) || /chunklist|\.mpd/i.test(url);
    if (isHls && window.Hls && window.Hls.isSupported()) {
      hls = new window.Hls(stableHlsConfig());
      hls.loadSource(url);
      hls.attachMedia(a);
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
        if (session !== audioSession || currentStation !== station) return;
        capHlsHeight(hls);
        a.play().catch(() => setStatus('Tekan tombol putar untuk memulai.'));
      });
      hls.on(window.Hls.Events.ERROR, (_, data) => {
        if (data && data.fatal) fail();
      });
    } else {
      a.src = url;
      a.play().catch(() => {
        if (session !== audioSession || currentStation !== station) return;
        // Autoplay ditolak / codec tidak didukung: bila media memang error,
        // event error yang meneruskan ke kandidat berikutnya.
        if (a.error) fail();
        else setStatus('Tekan tombol putar untuk memulai.');
      });
    }
  }

  function playAudio(station) {
    closeVideo();
    const visible = navList();
    if (visible.some((s) => s.id === station.id)) navSnapshot = visible;
    currentStation = station;
    markPlayingRow();
    fp.hidden = false;
    document.body.classList.add('player-open');
    fpType.textContent = '📻';
    fpTitle.textContent = station.name || 'Stasiun';
    fpSub.textContent = regionOf(station);

    ensureAudio();
    stopAudio();
    const session = audioSession;
    audioFailed = false;
    if (fpActions) fpActions.hidden = true;
    if (fpPlay) fpPlay.textContent = '⏸';
    setStatus('Memuat…');
    loadAlternatives();
    tryAudioStream(station, 0, session);
    if (scanning) armAudioScan(station);
  }

  function playStation(station) {
    if (scanning && !scanInternalPlay) stopScan('Scan dihentikan');
    if (isTv) playVideo(station);
    else playAudio(station);
  }

  // --- Player controls ---
  if (fpPlay) {
    fpPlay.addEventListener('click', () => {
      const a = ensureAudio();
      if (!currentStation) return;
      if (audioFailed) { playAudio(currentStation); return; }
      if (a.paused) {
        a.play().then(() => { fpPlay.textContent = '⏸'; }).catch(() => setStatus('Tidak bisa memutar. Coba lagi.'));
      } else { a.pause(); fpPlay.textContent = '▶'; }
    });
  }
  if (fpRetry) fpRetry.addEventListener('click', () => { if (currentStation) playAudio(currentStation); });
  if (fpNext) fpNext.addEventListener('click', () => switchAudioBy(1, true));
  if (videoRetry) videoRetry.addEventListener('click', () => { if (videoStation) playVideo(videoStation); });
  if (videoNextAlt) videoNextAlt.addEventListener('click', () => switchVideoBy(1, true));
  if (fpStop) fpStop.addEventListener('click', () => { stopAudio(); currentStation = null; markPlayingRow(); });
  if (fpClose) {
    fpClose.addEventListener('click', () => {
      stopAudio();
      currentStation = null;
      markPlayingRow();
      fp.hidden = true;
      document.body.classList.remove('player-open');
    });
  }
  if (videoClose) videoClose.addEventListener('click', () => { if (scanning) stopScan('Scan dihentikan'); closeVideo(); });
  if (videoBackdrop) videoBackdrop.addEventListener('click', () => { if (scanning) stopScan('Scan dihentikan'); closeVideo(); });
  if (videoPrev) videoPrev.addEventListener('click', (e) => { e.stopPropagation(); switchVideoBy(-1); });
  if (videoNext) videoNext.addEventListener('click', (e) => { e.stopPropagation(); switchVideoBy(1); });
  document.addEventListener('keydown', (e) => {
    if (videoModal && !videoModal.hidden) {
      const k = e.key;
      if (k === 'Escape' || k === 'Backspace' || e.keyCode === 4) { e.preventDefault(); if (scanning) stopScan('Scan dihentikan'); closeVideo(); return; }
      if (k === 'ArrowLeft' || k === 'MediaTrackPrevious' || k === 'ChannelDown') { e.preventDefault(); switchVideoBy(-1); return; }
      if (k === 'ArrowRight' || k === 'MediaTrackNext' || k === 'ChannelUp') { e.preventDefault(); switchVideoBy(1); return; }
    }
  }, true);
  if (videoPlayer) {
    videoPlayer.addEventListener('playing', () => {
      if (videoStation) {
        videoHasPlayed = true;
        markOnline(videoStation);
        if (bufferStartAt && bufferStartStationId === videoStation.id) {
          setBufferStat(videoStation.id, Date.now() - bufferStartAt);
          bufferStartAt = 0; bufferStartStationId = null;
        }
      }
      clearBufferWatchdog();
      setVideoStatus('Sedang ditonton');
      if (scanning && videoStation) {
        setTimeout(() => { if (scanning) advanceScan(); }, 500);
      }
    });
    videoPlayer.addEventListener('waiting', () => {
      if (videoStation && !videoModal.hidden) {
        armBufferWatchdog();
        if (!(bufferWatchdog || bufferWatchdog2)) return;
        if (videoOverlay && videoOverlay.classList.contains('level-yellow')) return;
        if (videoOverlay && videoOverlay.classList.contains('level-red')) return;
        showVideoOverlay('Buffering…');
      }
    });
    videoPlayer.addEventListener('canplay', () => {
      if (videoStation && videoPlayer.paused) showVideoOverlay('Klik tombol putar pada video.');
    });
    videoPlayer.addEventListener('error', () => {
      // Error sebelum pernah berputar ditangani rantai kandidat
      // (tryNextStream/startHlsVideo); di sini hanya error di tengah putaran.
      if (!videoStation || !videoHasPlayed || !videoPlayer.getAttribute('src')) return;
      showVideoFailure(failureMessage('tv', 0));
      markOffline(videoStation, 'Gagal diputar di browser ini (bisa geo-blocked/CORS).');
      if (scanning) {
        setBufferStat(videoStation.id, 10000);
        clearBufferWatchdog();
        setTimeout(() => { if (scanning) advanceScan(); }, 350);
      }
    });
  }

  // --- Filter kategori ---
  if (filterTabs) {
    if (filterTabs.tagName === 'SELECT') {
      filterTabs.value = pageFilter;
      filterTabs.addEventListener('change', () => {
        pageFilter = filterTabs.value || 'all';
        if (scanning) stopScan('Scan dihentikan');
        render();
      });
    } else {
      filterTabs.querySelectorAll('.tab').forEach((tab) => {
        tab.addEventListener('click', () => {
          filterTabs.querySelectorAll('.tab').forEach((t) => {
            t.classList.remove('active');
            t.setAttribute('aria-selected', 'false');
          });
          tab.classList.add('active');
          tab.setAttribute('aria-selected', 'true');
          pageFilter = tab.dataset.filter || 'all';
          if (scanning) stopScan('Scan dihentikan');
          render();
        });
      });
    }
  }

  // --- Search (opsional: hanya aktif bila kotak pencarian ada) ---
  let searchTimer = null;
  function applySearch(scroll) {
    if (!searchInput) return;
    searchQuery = searchInput.value.trim();
    render();
    if (scroll) document.getElementById('utama').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => applySearch(false), 150);
    });
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); applySearch(true); }
    });
  }

  // --- Refresh manual & otomatis 6 jam ---
  if (refreshBtn) {
    refreshBtn.addEventListener('click', (e) => {
      e.preventDefault(); // jangan pernah reload halaman
      refreshData(true);
      if (window.TVRadioChannelSource) window.TVRadioChannelSource.check();
    });
  }
  // Mode terang/gelap: class `dark` di <html>, tersimpan di localStorage.
  // Script kecil di <head> sudah menerapkannya sebelum render pertama.
  const COLOR_MODE_KEY = 'tvradio_color_mode';
  function applyColorMode(mode, save) {
    const dark = mode === 'dark';
    document.documentElement.classList.toggle('dark', dark);
    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(dark));
      btn.setAttribute('aria-label', dark ? 'Mode gelap aktif — ketuk untuk mode terang' : 'Mode terang aktif — ketuk untuk mode gelap');
      btn.title = dark ? 'Mode gelap' : 'Mode terang';
    });
    if (save) try { localStorage.setItem(COLOR_MODE_KEY, dark ? 'dark' : 'light'); } catch {}
  }
  applyColorMode(document.documentElement.classList.contains('dark') ? 'dark' : 'light', false);
  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyColorMode(document.documentElement.classList.contains('dark') ? 'light' : 'dark', true);
    });
  });
  // ===== Panel Admin (PIN) =====
  const ADMIN_PIN = '170884';
  const ADMIN_SESSION_KEY = 'tvradio_admin';
  let adminScanRunning = false;
  let adminScanStop = false;

  function isAdminUnlocked() {
    try { return sessionStorage.getItem(ADMIN_SESSION_KEY) === '1'; } catch { return false; }
  }
  function setAdminUnlocked(on) {
    try {
      if (on) sessionStorage.setItem(ADMIN_SESSION_KEY, '1');
      else sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch { /* ignore */ }
  }
  function showAdminBody(on) {
    if (adminLoginBox) adminLoginBox.hidden = !!on;
    if (adminBody) adminBody.hidden = !on;
  }
  function populateAdminCountries() {
    if (!adminCountry || adminCountry.options.length) return;
    const codes = Array.from(new Set(stations
      .map((s) => String(s.country || '').toUpperCase())
      .filter((c) => /^[A-Z]{2}$/.test(c)))).sort();
    const names = new Intl.DisplayNames(['id'], { type: 'region' });
    const options = ['<option value="">Semua Negara</option>'];
    codes.forEach((code) => {
      let label = code;
      try { label = names.of(code) || code; } catch { /* ignore */ }
      options.push(`<option value="${code}"${code === 'ID' ? ' selected' : ''}>${escapeHtml(label)}</option>`);
    });
    adminCountry.innerHTML = options.join('');
  }
  function adminLogin() {
    if (!adminPinInput) return;
    if (adminPinInput.value.trim() !== ADMIN_PIN) {
      if (adminLoginMsg) adminLoginMsg.textContent = 'PIN salah. Coba lagi.';
      adminPinInput.select();
      return;
    }
    setAdminUnlocked(true);
    showAdminBody(true);
    populateAdminCountries();
    if (adminLoginMsg) adminLoginMsg.textContent = 'Panel admin terbuka.';
  }
  function adminLogoutUser() {
    adminScanStop = true;
    setAdminUnlocked(false);
    showAdminBody(false);
    if (adminPinInput) adminPinInput.value = '';
    if (adminLoginMsg) adminLoginMsg.textContent = 'Masukkan PIN untuk membuka panel admin.';
  }

  function probeAdminStream(station, type) {
    return new Promise((resolve) => {
      const url = station && station.stream;
      if (!url) { resolve(false); return; }
      const media = document.createElement(type === 'tv' ? 'video' : 'audio');
      media.muted = true;
      media.preload = 'metadata';
      media.playsInline = true;
      media.style.cssText = 'position:fixed;left:-9999px;width:1px;height:1px;opacity:0;pointer-events:none';
      document.body.appendChild(media);
      let done = false;
      let inst = null;
      const finish = (ok) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try { if (inst) inst.destroy(); } catch { /* ignore */ }
        try { media.pause(); media.removeAttribute('src'); media.load(); } catch { /* ignore */ }
        try { media.remove(); } catch { /* ignore */ }
        resolve(!!ok);
      };
      const timer = setTimeout(() => finish(false), 7000);
      media.addEventListener('loadedmetadata', () => finish(true), { once: true });
      media.addEventListener('canplay', () => finish(true), { once: true });
      const isHls = /\.m3u8(\?|$)/i.test(url) || /chunklist/i.test(url);
      if (isHls && window.Hls && window.Hls.isSupported()) {
        inst = new window.Hls({
          startLevel: 0,
          enableWorker: true,
          maxBufferLength: 5,
          maxMaxBufferLength: 10,
          fragLoadingTimeOut: 6000,
          manifestLoadingTimeOut: 6000,
          levelLoadingTimeOut: 6000,
        });
        inst.on(window.Hls.Events.MANIFEST_PARSED, () => { capHlsHeight(inst); media.play().catch(() => {}); });
        inst.on(window.Hls.Events.ERROR, (_, data) => { if (data && data.fatal) finish(false); });
        inst.loadSource(url);
        inst.attachMedia(media);
      } else {
        media.src = url;
        media.play().catch(() => {});
      }
    });
  }

  async function startAdminScan() {
    if (adminScanRunning) {
      adminScanStop = true;
      if (adminScanBtn) adminScanBtn.textContent = '⏹ Menghentikan…';
      return;
    }
    const country = adminCountry ? adminCountry.value : '';
    const checked = document.querySelector('input[name="admin-mode"]:checked');
    const mode = checked ? checked.value : 'tv';
    const items = stations.filter((s) =>
      s.type === mode && (!country || String(s.country || '').toUpperCase() === country));
    if (!items.length) {
      if (adminScanStatus) adminScanStatus.textContent = 'Tidak ada kanal untuk negara/jenis ini.';
      return;
    }
    adminScanRunning = true;
    adminScanStop = false;
    if (adminScanBtn) { adminScanBtn.classList.add('busy'); adminScanBtn.textContent = '⏹ Hentikan Scan'; }
    if (adminProgress) adminProgress.hidden = false;

    const total = items.length;
    let cursor = 0;
    let done = 0;
    let online = 0;
    function updateProgress() {
      if (adminScanFill) adminScanFill.style.width = Math.round((done / total) * 100) + '%';
      if (adminScanStatus) {
        adminScanStatus.textContent = `Scanning ${done}/${total} · ${online} aktif · ${done - online} offline`;
      }
    }
    async function worker() {
      while (!adminScanStop && cursor < total) {
        const st = items[cursor++];
        const ok = await probeAdminStream(st, mode);
        if (ok) {
          online++;
          delete offlineMarks[st.id];
          delete excludeMarks[st.id];
        } else {
          offlineMarks[st.id] = { at: Date.now(), reason: 'Scan admin: stream tidak merespons' };
        }
        done++;
        updateProgress();
        await new Promise((r) => setTimeout(r, 120));
      }
    }
    await Promise.all([worker(), worker(), worker()]);
    saveOfflineMarks();
    saveExcludeMarks();
    adminScanRunning = false;
    if (adminScanBtn) { adminScanBtn.classList.remove('busy'); adminScanBtn.textContent = '🔍 Mulai Scan Background'; }
    if (adminScanStatus) {
      adminScanStatus.textContent = adminScanStop
        ? `Scan dihentikan: ${done}/${total} kanal`
        : `Selesai: ${total} kanal · ${online} aktif · ${total - online} offline`;
    }
    refreshStatusUI();
  }

  function openSettings(open) {
    if (!settingsPanel) return;
    const on = !!open;
    settingsPanel.classList.toggle('open', on);
    if (settingsBackdrop) settingsBackdrop.hidden = !on;
    if (settingsFab) settingsFab.setAttribute('aria-expanded', String(on));
    if (on) {
      if (isAdminUnlocked()) { showAdminBody(true); populateAdminCountries(); }
      else if (adminPinInput) adminPinInput.focus();
    }
  }
  if (settingsFab) settingsFab.addEventListener('click', () => openSettings(!settingsPanel || !settingsPanel.classList.contains('open')));
  if (settingsClose) settingsClose.addEventListener('click', () => openSettings(false));
  if (settingsBackdrop) settingsBackdrop.addEventListener('click', () => openSettings(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') openSettings(false); });
  openSettings(false);
  if (adminLoginBtn) adminLoginBtn.addEventListener('click', adminLogin);
  if (adminPinInput) adminPinInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); adminLogin(); } });
  if (adminScanBtn) adminScanBtn.addEventListener('click', (e) => { e.preventDefault(); startAdminScan(); });
  if (adminLogout) adminLogout.addEventListener('click', adminLogoutUser);
  if (adminNotifPublish) {
    adminNotifPublish.addEventListener('click', () => {
      const text = adminNotif ? adminNotif.value.trim() : '';
      if (!text) { toast('Isi teks notifikasi terlebih dahulu'); return; }
      if (window.TVRadioExtras) window.TVRadioExtras.publishNotice(text);
      if (adminNotif) adminNotif.value = '';
      toast('Notifikasi diterbitkan');
    });
  }
  if (adminNotifClear) {
    adminNotifClear.addEventListener('click', () => {
      if (window.TVRadioExtras) window.TVRadioExtras.clearNotice();
      toast('Notifikasi dihapus');
    });
  }
  if (isAdminUnlocked()) showAdminBody(true);
  function syncCategoryFilter() {
    if (!filterTabs) return;
    const hasId = !countryFilters.length || countryFilters.includes('ID');
    const entries = filterTabs.tagName === 'SELECT'
      ? Array.from(filterTabs.options)
      : Array.from(filterTabs.querySelectorAll('[data-filter]'));
    entries.forEach((entry) => {
      const value = entry.value || entry.dataset.filter;
      if ((value === 'nasional' || value === 'regional') && 'disabled' in entry) {
        entry.disabled = !hasId;
      }
    });
    if (!hasId && (pageFilter === 'nasional' || pageFilter === 'regional')) {
      pageFilter = 'all';
      if (filterTabs.tagName === 'SELECT') filterTabs.value = pageFilter;
    }
  }

  function syncModeLinks() {
    document.querySelectorAll('.mode-btn').forEach((link) => {
      const u = new URL(link.getAttribute('href'), location.href);
      if (countryFilters.length) u.searchParams.set('country', countryFilters.join(','));
      else u.searchParams.delete('country');
      link.href = u.pathname + u.search;
    });
    syncCategoryFilter();
  }
  syncModeLinks();

  // --- Pilih negara lewat pop-up bendera ---
  const countryEntries = (() => {
    const counts = new Map();
    stations.forEach((s) => {
      const code = String(s.country || '').toUpperCase();
      if (/^[A-Z]{2}$/.test(code)) counts.set(code, (counts.get(code) || 0) + 1);
    });
    const names = new Intl.DisplayNames(['id'], { type: 'region' });
    return Array.from(counts.entries()).map(([code, n]) => {
      let name = code;
      try { name = names.of(code) || code; } catch { /* ignore */ }
      return { code, name, n };
    }).sort((a, b) => a.name.localeCompare(b.name, 'id'));
  })();

  function applyCountryFilters(next) {
    countryFilters = Array.from(new Set(next.map((c) => normalizeCountry(c)).filter(Boolean)));
    try { localStorage.setItem('tvradio_country', countryFilters.join(',')); } catch { /* ignore */ }
    const url = new URL(location.href);
    if (countryFilters.length) url.searchParams.set('country', countryFilters.join(','));
    else url.searchParams.delete('country');
    history.replaceState({}, '', url);
    syncModeLinks();
    render(); renderProvinsi();
    renderCountryPicker();
  }
  function renderCountryPicker() {
    if (!countryPopList) return;
    const q = (countryPopSearch?.value || '').toLowerCase().trim();
    const frag = document.createDocumentFragment();
    countryEntries.filter((e) => !q || e.name.toLowerCase().includes(q) || e.code.toLowerCase().includes(q))
      .forEach((e) => {
        const lab = document.createElement('label');
        lab.className = 'country-pop-item';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = e.code;
        cb.checked = countryFilters.includes(e.code);
        cb.addEventListener('change', () => {
          const next = cb.checked
            ? [...countryFilters, e.code]
            : countryFilters.filter((c) => c !== e.code);
          applyCountryFilters(next);
        });
        const span = document.createElement('span');
        span.textContent = `${flagEmoji(e.code)} ${e.name} (${e.n})`;
        lab.append(cb, span);
        frag.appendChild(lab);
      });
    countryPopList.replaceChildren(frag);
  }
  function openCountryPicker() {
    if (!countryPop) return;
    countryPop.hidden = false;
    countryBtn?.setAttribute('aria-expanded', 'true');
    if (countryPopSearch) countryPopSearch.value = '';
    renderCountryPicker();
    countryPopSearch?.focus();
  }
  function closeCountryPicker() {
    if (!countryPop) return;
    countryPop.hidden = true;
    countryBtn?.setAttribute('aria-expanded', 'false');
  }
  countryBtn?.addEventListener('click', () => {
    if (countryPop?.hidden) openCountryPicker();
    else closeCountryPicker();
  });
  countryPopSearch?.addEventListener('input', renderCountryPicker);
  countryPopAll?.addEventListener('click', () => {
    const q = (countryPopSearch?.value || '').toLowerCase().trim();
    const visible = countryEntries
      .filter((e) => !q || e.name.toLowerCase().includes(q) || e.code.toLowerCase().includes(q))
      .map((e) => e.code);
    applyCountryFilters([...countryFilters, ...visible]);
  });
  countryPopNone?.addEventListener('click', () => applyCountryFilters([]));
  countryPopClose?.addEventListener('click', closeCountryPicker);
  document.addEventListener('click', (e) => {
    if (countryPop && !countryPop.hidden && !e.target.closest('.country-group')) closeCountryPicker();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && countryPop && !countryPop.hidden) closeCountryPicker();
  });
  if (hideOfflineInput) {
    hideOfflineInput.checked = hideOffline;
    hideOfflineInput.addEventListener('change', () => {
      hideOffline = hideOfflineInput.checked;
      try { localStorage.setItem(HIDE_KEY, hideOffline ? 'true' : 'false'); } catch { /* ignore */ }
      render();
    });
  }
  if (autoNextInput) {
    autoNextInput.checked = autoNextOnBuffer;
    autoNextInput.addEventListener('change', () => {
      autoNextOnBuffer = autoNextInput.checked;
      try { localStorage.setItem(AUTO_NEXT_KEY, autoNextOnBuffer ? 'true' : 'false'); } catch { /* ignore */ }
    });
  }

  // --- Donasi DANA ---
  function openDonate() {
    if (!donateModal) return;
    donateModal.hidden = false;
    document.body.classList.add('donate-open');
    if (donateClose) donateClose.focus();
  }
  function closeDonate() {
    if (!donateModal || donateModal.hidden) return;
    donateModal.hidden = true;
    document.body.classList.remove('donate-open');
    if (donateBtn) donateBtn.focus();
  }
  async function copyDonateNumber() {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(DONATE_NUMBER);
        toast(`Nomor DANA disalin: ${DONATE_NUMBER}`);
        return;
      }
      throw new Error('clipboard tidak tersedia');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = DONATE_NUMBER;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch { /* ignore */ }
      ta.remove();
      toast(ok ? `Nomor DANA disalin: ${DONATE_NUMBER}` : `Nomor DANA: ${DONATE_NUMBER}`);
    }
  }
  if (donateBtn) donateBtn.addEventListener('click', openDonate);
  if (donateClose) donateClose.addEventListener('click', closeDonate);
  if (donateBackdrop) donateBackdrop.addEventListener('click', closeDonate);
  if (donateCopy) donateCopy.addEventListener('click', copyDonateNumber);
  if (donateModal) {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !donateModal.hidden) closeDonate();
    });
  }
  if (location.protocol !== 'file:') {
    if (!lastRefresh || Date.now() - lastRefresh >= AUTO_REFRESH_MS) refreshData(false);
    setInterval(() => {
      if (document.visibilityState === 'visible') refreshData(false);
    }, AUTO_REFRESH_MS);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - lastRefresh >= AUTO_REFRESH_MS) {
        refreshData(false);
      }
    });
  }

  // --- Mobile nav ---
  if (navToggle && navMenu) {
    const closeNav = () => {
      navMenu.classList.remove('open');
      navToggle.setAttribute('aria-expanded', 'false');
    };
    navToggle.addEventListener('click', () => {
      const open = navMenu.classList.toggle('open');
      navToggle.setAttribute('aria-expanded', String(open));
    });
    navMenu.querySelectorAll('a').forEach((a) => a.addEventListener('click', closeNav));
    const navClose = navMenu.querySelector('.nav-close');
    if (navClose) navClose.addEventListener('click', closeNav);
    navMenu.addEventListener('click', (e) => {
      if (e.target === navMenu || e.target.tagName === 'UL') closeNav();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && navMenu.classList.contains('open')) closeNav();
    });
  }

  // --- Sumber kanal eksternal (diterapkan hanya setelah persetujuan user) ---
  window.addEventListener('tvradio:source-updated', (event) => {
    event.preventDefault(); // notifikasi ditangani di sini, bukan oleh channel-source.js
    const before = stations.length;
    stations = mergeSourceChannels(stations);
    render();
    renderProvinsi();
    updateInfoBar();
    toast(`${stations.length - before} kanal dari ${event.detail.name} ditambahkan`);
  });
  stations = mergeSourceChannels(stations);

  // --- QR Remote: HP jadi remote lewat relay Worker /api/remote/ws ---
  // Protokol JSON (lihat src/worker.js): TV mengirim {type:'state',...}
  // termasuk page (mode tv/radio), country (array kode negara aktif) dan
  // category (filter kategori aktif); HP mengirim {type:'command',action,...}
  // dengan aksi toggle/play/pause/next/prev/stop/volume/mute/fullscreen/
  // playStation/setCountry/setCategory/setMode. Perintah divalidasi di sini:
  // hanya aksi yang dikenal, id stasiun yang ada di data halaman ini, dan
  // nilai negara/kategori/mode yang dikenal. Sesi room/token disimpan di
  // sessionStorage supaya pindah mode tv.html ⇄ radio.html tetap nyambung
  // tanpa scan QR ulang. Tidak ada jalur ke panel admin/PIN lewat remote.
  const remoteBtn = document.getElementById('remote-btn');
  const remoteModal = document.getElementById('remote-modal');
  const remoteClose = document.getElementById('remote-close');
  const remoteBackdrop = document.getElementById('remote-backdrop');
  const remoteQr = document.getElementById('remote-qr');
  const remoteCode = document.getElementById('remote-code');
  const remoteStatus = document.getElementById('remote-status');
  const REMOTE_PUBLIC_ORIGIN = 'https://tv.stb.biz.id';
  let remoteWs = null;
  let remoteRoom = '';
  let remoteToken = '';
  let remotePhoneConnected = false;
  let remotePhoneEverConnected = false;
  let remoteReconnectTimer = null;
  let remoteStateTimer = null;
  let remoteLastState = '';

  function remoteRandom(bytes) {
    const buf = new Uint8Array(bytes);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(buf);
    else for (let i = 0; i < bytes; i++) buf[i] = Math.floor(Math.random() * 256);
    return buf;
  }
  const REMOTE_SESSION_KEY = 'tvradio_remote_session';
  function remoteSaveSession() {
    try {
      sessionStorage.setItem(REMOTE_SESSION_KEY,
        JSON.stringify({ room: remoteRoom, token: remoteToken }));
    } catch { /* sessionStorage tidak tersedia: sesi hanya di halaman ini */ }
  }
  function remoteRestoreSession() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(REMOTE_SESSION_KEY) || 'null');
      if (saved && /^[A-Za-z0-9-]{4,32}$/.test(saved.room || '')
          && typeof saved.token === 'string' && saved.token.length >= 16) {
        remoteRoom = saved.room;
        remoteToken = saved.token;
        return true;
      }
    } catch { /* abaikan */ }
    return false;
  }
  function remoteEnsureRoom() {
    if (remoteRoom && remoteToken) return;
    if (remoteRestoreSession()) return;
    const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    remoteRoom = Array.from(remoteRandom(6), (b) => alphabet[b % alphabet.length]).join('');
    remoteToken = Array.from(remoteRandom(18), (b) => b.toString(16).padStart(2, '0')).join('');
    remoteSaveSession();
  }
  function remotePublicOrigin() {
    // Di APK (appassets.local) dan domain publik QR selalu menunjuk domain
    // publik; di localhost (uji lokal) pakai origin sendiri.
    if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') return location.origin;
    return REMOTE_PUBLIC_ORIGIN;
  }
  function remoteWsUrl() {
    const origin = remotePublicOrigin();
    const wsOrigin = origin.replace(/^http/, 'ws');
    return `${wsOrigin}/api/remote/ws?room=${encodeURIComponent(remoteRoom)}&role=tv&token=${encodeURIComponent(remoteToken)}`;
  }
  function remoteSetStatus(text) {
    if (remoteStatus) remoteStatus.textContent = text;
    if (remoteBtn) {
      remoteBtn.classList.toggle('remote-connected', remotePhoneConnected);
      remoteBtn.title = remotePhoneConnected ? 'QR Remote — HP terhubung' : 'QR Remote — HP jadi remote';
    }
  }
  function remoteActiveStation() {
    return isTv ? videoStation : currentStation;
  }
  function remoteStatePayload() {
    const station = remoteActiveStation();
    let playing = false;
    if (isTv) playing = Boolean(videoStation && videoPlayer && !videoPlayer.paused);
    else playing = Boolean(currentStation && audio && !audio.paused);
    return {
      type: 'state',
      page,
      country: countryFilters.slice(),
      category: pageFilter,
      station: station ? {
        id: station.id,
        name: station.name || '',
        type: station.type || page,
        logo: station.logo || '',
        region: regionOf(station),
      } : null,
      playing,
      volume: isTv && videoPlayer ? videoPlayer.volume : null,
      muted: isTv && videoPlayer ? videoPlayer.muted : null,
    };
  }
  function remoteSendState(force) {
    if (!remoteWs || remoteWs.readyState !== WebSocket.OPEN) return;
    const payload = remoteStatePayload();
    const key = JSON.stringify(payload);
    if (!force && key === remoteLastState) return;
    remoteLastState = key;
    try { remoteWs.send(key); } catch { /* relay akan reconnect */ }
  }
  function remoteHandleCommand(data) {
    const action = data && data.action;
    const station = remoteActiveStation();
    switch (action) {
      case 'toggle':
      case 'play':
      case 'pause': {
        if (isTv) {
          if (!videoStation || !videoPlayer) return;
          if (action === 'pause' || (action === 'toggle' && !videoPlayer.paused)) videoPlayer.pause();
          else videoPlayer.play().catch(() => {});
        } else {
          if (!currentStation) return;
          const a = ensureAudio();
          if (audioFailed && action !== 'pause') { playAudio(currentStation); return; }
          if (action === 'pause' || (action === 'toggle' && !a.paused)) {
            a.pause();
            if (fpPlay) fpPlay.textContent = '▶';
          } else {
            a.play().then(() => { if (fpPlay) fpPlay.textContent = '⏸'; }).catch(() => {});
          }
        }
        break;
      }
      case 'next':
        if (isTv) switchVideoBy(1); else switchAudioBy(1);
        break;
      case 'prev':
        if (isTv) switchVideoBy(-1); else switchAudioBy(-1);
        break;
      case 'stop':
        if (isTv) closeVideo();
        else {
          stopAudio();
          currentStation = null;
          markPlayingRow();
          fp.hidden = true;
          document.body.classList.remove('player-open');
        }
        break;
      case 'volume':
        // Volume hanya untuk player TV; radio memang tanpa volume.
        if (isTv && videoPlayer && Number.isFinite(Number(data.value))) {
          videoPlayer.volume = Math.min(1, Math.max(0, Number(data.value)));
          if (videoPlayer.volume > 0) videoPlayer.muted = false;
        }
        break;
      case 'mute':
        if (isTv && videoPlayer) videoPlayer.muted = Boolean(data.value);
        break;
      case 'fullscreen': {
        if (!isTv || !videoStation) return;
        const target = videoPlayer || videoModal;
        try {
          if (document.fullscreenElement) document.exitFullscreen();
          else if (target && target.requestFullscreen) target.requestFullscreen().catch(() => {});
        } catch { /* WebView tanpa fullscreen: abaikan */ }
        break;
      }
      case 'playStation': {
        const found = stations.find((s) => s.id === data.id && (s.type || page) === page);
        if (found) playStation(found);
        break;
      }
      case 'setCountry': {
        // value: kode negara 2 huruf yang ada di data halaman ini, atau
        // 'all' untuk semua negara.
        const value = String(data.value || '').toUpperCase();
        if (value === 'ALL') {
          applyCountryFilters([]);
        } else if (/^[A-Z]{2}$/.test(value)
            && stations.some((s) => s.type === page
              && normalizeCountry(s.country) === value)) {
          applyCountryFilters([value]);
        } else return;
        toast(value === 'ALL' ? 'Semua negara' : `Negara: ${value}`);
        break;
      }
      case 'setCategory': {
        // value harus salah satu opsi kategori halaman ini dan tidak
        // nonaktif (nasional/regional hanya untuk Indonesia).
        const value = String(data.value || '');
        const options = filterTabs
          ? (filterTabs.tagName === 'SELECT'
            ? Array.from(filterTabs.options)
            : Array.from(filterTabs.querySelectorAll('[data-filter]')))
          : [];
        const entry = options.find((o) => (o.value || o.dataset.filter) === value);
        if (!entry || entry.disabled) return;
        pageFilter = value;
        if (filterTabs.tagName === 'SELECT') filterTabs.value = value;
        else options.forEach((o) => {
          const active = o === entry;
          o.classList.toggle('active', active);
          o.setAttribute('aria-selected', String(active));
        });
        if (scanning) stopScan('Scan dihentikan');
        render();
        break;
      }
      case 'setMode': {
        // Pindah halaman TV ⇄ Radio; sesi remote disimpan supaya halaman
        // tujuan menyambung ulang ke room yang sama tanpa scan QR ulang.
        const value = String(data.value || '');
        if ((value !== 'tv' && value !== 'radio') || value === page) return;
        remoteEnsureRoom();
        remoteSaveSession();
        if (isTv) closeVideo();
        else {
          stopAudio();
          currentStation = null;
          markPlayingRow();
          if (fp) fp.hidden = true;
          document.body.classList.remove('player-open');
        }
        const target = new URL(value === 'tv' ? 'tv.html' : 'radio.html', location.href);
        if (countryFilters.length) {
          target.searchParams.set('country', countryFilters.join(','));
        }
        location.href = target.pathname + target.search;
        return; // halaman berganti; state baru dikirim halaman tujuan
      }
      default:
        return; // aksi tidak dikenal: abaikan
    }
    setTimeout(() => remoteSendState(true), 350);
  }
  function remoteConnect() {
    remoteEnsureRoom();
    if (remoteWs && (remoteWs.readyState === WebSocket.OPEN || remoteWs.readyState === WebSocket.CONNECTING)) return;
    let ws;
    try { ws = new WebSocket(remoteWsUrl()); } catch { return; }
    remoteWs = ws;
    ws.addEventListener('open', () => {
      try { ws.send(JSON.stringify({ type: 'hello', role: 'tv' })); } catch { /* abaikan */ }
      remoteSetStatus(remotePhoneConnected
        ? 'HP terhubung — remote aktif.'
        : 'Menunggu HP memindai QR…');
      remoteSendState(true);
    });
    ws.addEventListener('message', (event) => {
      let data;
      try { data = JSON.parse(event.data); } catch { return; }
      if (!data) return;
      if (data.type === 'presence' && data.role === 'phone') {
        remotePhoneConnected = Boolean(data.connected);
        if (remotePhoneConnected) remotePhoneEverConnected = true;
        remoteSetStatus(remotePhoneConnected
          ? 'HP terhubung — remote aktif. Modal ini boleh ditutup.'
          : (remotePhoneEverConnected
            ? 'HP terputus. Menunggu HP memindai QR…'
            : 'Menunggu HP memindai QR…'));
        if (remotePhoneConnected) {
          toast('HP terhubung sebagai remote 📱');
          remoteSendState(true);
        }
      } else if (data.type === 'hello' && data.from === 'phone') {
        remotePhoneConnected = true;
        remotePhoneEverConnected = true;
        remoteSetStatus('HP terhubung — remote aktif. Modal ini boleh ditutup.');
        remoteSendState(true);
      } else if (data.type === 'command') {
        remoteHandleCommand(data);
      }
    });
    ws.addEventListener('close', () => {
      if (remoteWs === ws) remoteWs = null;
      remotePhoneConnected = false;
      remoteSetStatus('Sambungan remote terputus, menyambung lagi…');
      if (remoteReconnectTimer) clearTimeout(remoteReconnectTimer);
      remoteReconnectTimer = setTimeout(remoteConnect, 3000);
    });
    ws.addEventListener('error', () => { try { ws.close(); } catch { /* abaikan */ } });
  }
  function remoteRenderQr() {
    remoteEnsureRoom();
    const url = `${remotePublicOrigin()}/remote.html?room=${encodeURIComponent(remoteRoom)}&token=${encodeURIComponent(remoteToken)}`;
    if (remoteCode) remoteCode.textContent = remoteRoom;
    if (!remoteQr) return;
    remoteQr.innerHTML = '';
    if (typeof window.qrcode === 'function') {
      try {
        const qr = window.qrcode(0, 'M');
        qr.addData(url);
        qr.make();
        remoteQr.innerHTML = qr.createSvgTag({ cellSize: 6, margin: 12, scalable: true });
        return;
      } catch { /* jatuh ke tautan teks di bawah */ }
    }
    const link = document.createElement('a');
    link.href = url;
    link.textContent = url;
    remoteQr.appendChild(link);
  }
  function openRemote() {
    if (!remoteModal) return;
    remoteRenderQr();
    remoteModal.hidden = false;
    document.body.classList.add('remote-open');
    remoteConnect();
    remoteSetStatus(remotePhoneConnected
      ? 'HP terhubung — remote aktif. Modal ini boleh ditutup.'
      : 'Menunggu HP memindai QR…');
    if (remoteClose) remoteClose.focus();
  }
  function closeRemote() {
    if (!remoteModal || remoteModal.hidden) return;
    remoteModal.hidden = true;
    document.body.classList.remove('remote-open');
    if (remoteBtn) remoteBtn.focus();
  }
  if (remoteBtn) remoteBtn.addEventListener('click', openRemote);
  if (remoteClose) remoteClose.addEventListener('click', closeRemote);
  if (remoteBackdrop) remoteBackdrop.addEventListener('click', closeRemote);
  if (remoteModal) {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !remoteModal.hidden) closeRemote();
    });
  }
  // Keadaan player berubah dari banyak jalur (klik, gagal, ganti kanal):
  // potret berkala yang murah lebih andal daripada mengait semua jalur.
  remoteStateTimer = setInterval(() => {
    if (remoteWs && remoteWs.readyState === WebSocket.OPEN) remoteSendState(false);
  }, 1000);
  if (new URLSearchParams(location.search).get('remote') === '1') {
    setTimeout(openRemote, 400);
  } else if (remoteBtn && remoteRestoreSession()) {
    // Sesi dari halaman sebelumnya (mis. habis pindah mode dari HP):
    // sambung ulang diam-diam, indikator tombol menunjukkan HP terhubung.
    remoteConnect();
  }

  // --- Init ---
  render();
  renderProvinsi();
  loadAlternatives();
  applyView();
  updateInfoBar();
  window.TVRadio = {
    page,
    refresh: () => refreshData(true),
    getStations: () => stations,
    statusOf,
    setHideOffline: (value) => {
      hideOffline = Boolean(value);
      if (hideOfflineInput) hideOfflineInput.checked = hideOffline;
      render();
    },
    openDonate,
  };
})();
