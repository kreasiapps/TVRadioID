from pathlib import Path

ROOT = Path(__file__).resolve().parent

RADIO_FILTERS = [
    ("all", "Semua"), ("nasional", "Indonesia"), ("internasional", "Internasional"),
    ("jabodetabek", "Jabodetabek"), ("jawa", "Jawa"),
    ("sumatera", "Sumatera"), ("kalimantan", "Kalimantan"),
    ("sulawesi", "Sulawesi"), ("bali-nusa", "Bali & Nusa"),
    ("maluku", "Maluku"), ("papua", "Papua"),
]
TV_FILTERS = [
    ("all", "Semua"), ("sumber", "Sumber Eksternal"),
    ("nasional", "Nasional"), ("regional", "Regional"),
    ("religi", "Religi"), ("olahraga", "Olahraga"), ("film", "Film"),
    ("komedi", "Komedi"), ("hiburan", "Hiburan"), ("anak", "Anak"),
    ("musik", "Musik"), ("dokumenter", "Dokumenter"), ("berita", "Berita"),
]

TEMPLATE = '''<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <!-- Beberapa stream (mis. Kompas TV, CNN Indonesia) menolak Referer asing (403); tanpa Referer stream yang sama hidup. -->
  <meta name="referrer" content="no-referrer" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>{title} | TVRadioID</title>
  <meta name="description" content="{description}" />
  <meta name="theme-color" media="(prefers-color-scheme: light)" content="#f6f6f4" />
  <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#121110" />
  <script>try{{var m=localStorage.getItem('tvradio_color_mode');if(m!=='dark'&&m!=='light'){{var o=localStorage.getItem('tvradio_theme');m=(o==='dark'||o==='ubuntu')?'dark':(window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');}}if(m==='dark')document.documentElement.classList.add('dark');}}catch(e){{}}</script>
  <link rel="stylesheet" href="style.css?v=46" />
  <link rel="stylesheet" href="compact.css?v=2" />
</head>
<body data-page="{page}">
  <header class="header">
    <div class="container nav">
      <a href="index.html" class="brand" aria-label="TVRadio — 100% Gratis">
        <span class="logo">TV<span>Radio</span></span>
        <span class="tagline">100% Gratis</span>
      </a>
      <form class="header-search" role="search" aria-label="Cari kanal">
        <input type="search" id="search" placeholder="Cari kanal TV / radio…" aria-label="Cari kanal TV / radio" autocomplete="off" />
      </form>
      <div class="nav-right">
        <div class="mode-switch" role="group" aria-label="Ganti mode TV / Radio">
          <a class="mode-btn{tv_active}" data-mode="tv" href="tv.html">TV</a>
          <a class="mode-btn{radio_active}" data-mode="radio" href="radio.html">Radio</a>
        </div>
        <button type="button" class="theme-toggle-btn" data-theme-toggle aria-label="Mode terang — ketuk untuk mode gelap" aria-pressed="false" title="Mode terang">
          <svg class="icon-moon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
          <svg class="icon-sun" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>
        </button>
        <button type="button" class="remote-btn" id="remote-btn" aria-label="QR Remote — HP jadi remote" title="QR Remote — HP jadi remote">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM21 14v.01M14 21v.01M18 18h3v3h-3z"/></svg>
          <span class="remote-dot" aria-hidden="true"></span>
        </button>
        <button type="button" class="donate-btn" id="donate-btn" aria-label="Donasi via DANA" title="Donasi via DANA">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M12 21s-7.6-4.8-9.5-9.1A5.7 5.7 0 0 1 12 5.5a5.7 5.7 0 0 1 9.5 6.4C19.6 16.2 12 21 12 21z"/></svg>
        </button>
        <button type="button" class="settings-btn" id="settings-fab" aria-label="Panel Admin" aria-expanded="false" aria-controls="settings-panel" title="Panel Admin">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M19.14 12.94a7.43 7.43 0 0 0 .05-.94 7.43 7.43 0 0 0-.05-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.61-.22l-2.39.96a7.28 7.28 0 0 0-1.63-.94l-.36-2.54A.5.5 0 0 0 13.88 2h-3.76a.5.5 0 0 0-.5.42l-.36 2.54c-.59.23-1.14.54-1.63.94l-2.39-.96a.5.5 0 0 0-.61.22L2.71 8.48a.5.5 0 0 0 .12.64l2.03 1.58a7.43 7.43 0 0 0-.05.94 7.43 7.43 0 0 0 .05.94l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32a.5.5 0 0 0 .61.22l2.39-.96c.49.4 1.04.71 1.63.94l.36 2.54a.5.5 0 0 0 .5.42h3.76a.5.5 0 0 0 .5-.42l.36-2.54c.59-.23 1.14-.54 1.63-.94l2.39.96a.5.5 0 0 0 .61-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58ZM12 15.5A3.5 3.5 0 1 1 12 8a3.5 3.5 0 0 1 0 7.5Z"/></svg>
        </button>
        <!-- navigasi dihapus sesuai permintaan -->
      </div>
    </div>
  </header>

  <div class="settings-backdrop" id="settings-backdrop" hidden></div>
  <section id="utama" class="section section-cards">
    <div class="container">
      <div class="editorial-masthead" aria-hidden="true">
        <div class="em-kicker">Direktori kanal · edisi 2026</div>
        <div class="em-title">{page_label}<em>.</em></div>
        <p class="em-note">Cari kanal, pilih negara, tekan. Daftar diperbarui dari sumber terbuka.</p>
        <div class="em-index">{page_index} / 02 · tvradioid</div>
      </div>
      <aside class="settings-panel" id="settings-panel" aria-label="Panel Admin">
        <div class="settings-panel-head">
          <strong>Panel Admin</strong>
          <button type="button" class="settings-close" id="settings-close" aria-label="Tutup panel admin">✕</button>
        </div>
        <div class="admin-login" id="admin-login-box">
          <label for="admin-pin">PIN Admin</label>
          <div class="admin-pin-row">
            <input type="password" id="admin-pin" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="••••••" />
            <button type="button" class="admin-btn" id="admin-login-btn">Masuk</button>
          </div>
          <p class="admin-hint" id="admin-login-msg">Masukkan PIN untuk membuka panel admin.</p>
        </div>
        <div class="admin-body" id="admin-body" hidden>
          <button type="button" class="admin-btn" id="admin-refresh-btn" title="Muat ulang daftar dari stations.json">🔄 Perbarui Data</button>
          <label class="admin-field" for="admin-country">
            <span>Negara</span>
            <select id="admin-country"></select>
          </label>
          <div class="admin-field">
            <span>Jenis kanal</span>
            <div class="admin-mode" role="group" aria-label="Jenis kanal">
              <label><input type="radio" name="admin-mode" value="tv" checked /> TV</label>
              <label><input type="radio" name="admin-mode" value="radio" /> Radio</label>
            </div>
          </div>
          <button type="button" class="admin-btn" id="admin-scan-btn">🔍 Mulai Scan Background</button>
          <div class="admin-progress" id="admin-progress" hidden>
            <div class="admin-progress-bar"><div id="admin-scan-fill"></div></div>
            <p id="admin-scan-status">Siap.</p>
          </div>
          <hr />
          <label class="admin-field" for="admin-notif">
            <span>Notifikasi untuk pengguna</span>
            <textarea id="admin-notif" rows="3" placeholder="Tulis kabar terbaru…"></textarea>
          </label>
          <button type="button" class="admin-btn" id="admin-notif-publish">📢 Terbitkan Notifikasi</button>
          <button type="button" class="admin-btn ghost" id="admin-notif-clear">Hapus Notifikasi</button>
          <button type="button" class="admin-btn ghost" id="admin-logout">Keluar Admin</button>
        </div>
      </aside>
      <div class="toolbar public-toolbar">
        <label class="category-filter toolbar-category" for="filter-tabs">
          <span class="category-filter-label">Kategori</span>
          <select class="category-select" id="filter-tabs" aria-label="Filter kategori">
{tabs}
          </select>
        </label>
        <span class="country-group">
          <button type="button" class="country-clear" id="country-clear" aria-label="Klik untuk pilih negara" aria-expanded="false" aria-controls="country-pop">🌐</button>
          <span class="count" id="station-count" aria-live="polite"></span>
          <span class="country-pop" id="country-pop" hidden>
            <input type="search" id="country-pop-search" class="country-pop-search" placeholder="Cari negara…" aria-label="Cari negara" autocomplete="off" />
            <span class="country-pop-actions">
              <button type="button" id="country-pop-all">Pilih semua tampil</button>
              <button type="button" id="country-pop-none">Semua negara</button>
              <button type="button" id="country-pop-close" aria-label="Tutup pilihan negara">✕</button>
            </span>
            <span class="country-pop-list" id="country-pop-list" role="list"></span>
          </span>
        </span>
      </div>
      <div class="station-list view-grid" id="station-list" role="list">
        <!-- diisi oleh script.js -->
      </div>
      <p id="station-empty" class="empty-msg" hidden>Tidak ada yang cocok.</p>
    </div>
  </section>

  <footer class="footer">
    <div class="container">
      <div class="footer-inner">
        <p class="footer-copy">By ApahUdi © 2026</p>
      </div>
    </div>
  </footer>

  <!-- Donasi -->
  <div class="donate-modal" id="donate-modal" hidden>
    <div class="donate-backdrop" id="donate-backdrop"></div>
    <div class="donate-card" role="dialog" aria-modal="true" aria-labelledby="donate-title">
      <button type="button" class="fp-close donate-close" id="donate-close" aria-label="Tutup">✕</button>
      <div class="donate-heart">❤️</div>
      <h2 id="donate-title">Dukung TVRadioID</h2>
      <p class="donate-sub">Scan QRIS dengan semua mobile banking & e-wallet</p>
      <img src="QRIS.png" alt="QRIS Donasi TVRadioID" class="donate-qris" loading="lazy" />
      <dl class="donate-details">
        <div><dt>Nama</dt><dd>Moh Agus Budiman</dd></div>
        <div><dt>Nomor DANA</dt><dd class="donate-number">085323073037</dd></div>
      </dl>
      <button type="button" class="donate-copy" id="donate-copy">Salin nomor DANA</button>
      <p class="donate-note">Terima kasih atas dukungan Anda.</p>
    </div>
  </div>

<!-- QR Remote: HP jadi remote -->
  <div class="remote-modal" id="remote-modal" hidden>
    <div class="remote-backdrop" id="remote-backdrop"></div>
    <div class="remote-card" role="dialog" aria-modal="true" aria-labelledby="remote-title">
      <button type="button" class="fp-close remote-close" id="remote-close" aria-label="Tutup QR Remote">✕</button>
      <h2 id="remote-title">QR Remote</h2>
      <p class="remote-sub">Pindai dengan kamera HP untuk menjadikannya remote TVRadioID.</p>
      <div class="remote-qr" id="remote-qr" aria-label="Kode QR remote"></div>
      <p class="remote-code-line">Kode room <strong id="remote-code">------</strong></p>
      <p class="remote-status" id="remote-status" aria-live="polite">Menunggu HP memindai QR…</p>
    </div>
  </div>

  <!-- Pemutar TV fullscreen -->
  <div class="video-modal" id="video-modal" hidden>
    <div class="video-modal-backdrop" id="video-backdrop"></div>
    <div class="video-modal-box" role="dialog" aria-modal="true" aria-labelledby="video-title">
      <div class="video-modal-header">
        <div class="video-modal-info">
          <span class="fp-type">📺</span>
          <div>
            <div class="fp-title" id="video-title">Channel TV</div>
            <div class="fp-sub" id="video-sub">Indonesia</div>
          </div>
        </div>
        <div class="video-nav">
          <button type="button" class="video-nav-btn" id="video-prev" aria-label="Kanal sebelumnya">‹ Sebelumnya</button>
          <button type="button" class="video-nav-btn" id="video-next" aria-label="Kanal berikutnya">Berikutnya ›</button>
          <button type="button" class="video-nav-btn" id="video-cc" aria-label="Subtitle" aria-pressed="false">CC</button>
          <select id="video-cc-track" class="video-cc-select" aria-label="Pilih subtitle" hidden></select>
          <button class="fp-close" id="video-close" aria-label="Tutup pemutar video">✕</button>
        </div>
      </div>
      <div class="scan-body" id="scan-body">
        <div class="scan-video-wrap">
          <video id="video-player" controls playsinline autoplay></video>
          <div class="video-overlay" id="video-overlay" hidden>
            <div class="video-overlay-inner">
              <div class="video-spinner" aria-hidden="true"></div>
              <div class="video-overlay-text" id="video-overlay-text">Memuat…</div>
              <div class="video-actions" id="video-actions" hidden>
                <button type="button" class="video-action-btn" id="video-retry">Coba Lagi</button>
                <button type="button" class="video-action-btn" id="video-next-alt">Kanal Berikutnya ›</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <div class="floating-player" id="floating-player" hidden>
    <div class="fp-header">
      <span class="fp-type" id="fp-type">📻</span>
      <div class="fp-info">
        <div class="fp-title" id="fp-title">Judul Stasiun</div>
        <div class="fp-meta">
          <span class="fp-sub" id="fp-sub">Kota, Provinsi</span>
          <span class="fp-dot" aria-hidden="true">•</span>
          <span class="fp-status" id="fp-status">Siap</span>
        </div>
      </div>
      <div class="fp-controls">
        <button class="fp-play" id="fp-play" aria-label="Putar / Jeda">▶</button>
        <button class="fp-stop" id="fp-stop" aria-label="Berhenti">⏹</button>
      </div>
      <button class="fp-close" id="fp-close" aria-label="Tutup pemutar">✕</button>
    </div>
    <div class="fp-actions" id="fp-actions" hidden>
      <button type="button" class="fp-action-btn" id="fp-retry">Coba Lagi</button>
      <button type="button" class="fp-action-btn" id="fp-next">Stasiun Berikutnya ›</button>
    </div>
  </div>

  <nav class="bottom-nav" aria-label="Navigasi utama">
    <a class="bottom-nav-item{nav_home}" href="index.html"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg><span>Beranda</span></a>
    <a class="bottom-nav-item{nav_tv}" href="tv.html"{nav_tv_current}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="7" width="20" height="14" rx="2"/><polyline points="17 2 12 7 7 2"/></svg><span>TV</span></a>
    <a class="bottom-nav-item{nav_radio}" href="radio.html"{nav_radio_current}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="2"/><path d="M4.93 19.07a10 10 0 0 1 0-14.14"/><path d="M7.76 16.24a6 6 0 0 1 0-8.49"/><path d="M16.24 7.76a6 6 0 0 1 0 8.49"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg><span>Radio</span></a>
    <a class="bottom-nav-item{nav_download}" href="download.html"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg><span>Unduh</span></a>
  </nav>

  <script src="hls.min.js?v=1"></script>
  <script src="qrcode.js?v=1"></script>
  <script src="stations-data.js?v=11"></script>
  <script src="channel-source.js?v=7"></script>
  <script src="extras.js?v=3"></script>
  <script src="script.js?v=62"></script>
</body>
</html>
'''


def tabs_html(items, active_value='all'):
    lines = []
    for value, label in items:
        sel = ' selected' if value == active_value else ''
        lines.append(f'        <option value="{value}"{sel}>{label}</option>')
    return "\n".join(lines)


def build(page):
    if page == "radio":
        data = dict(
            page="radio", title="Radio Indonesia", page_label="RADIO", page_index="02",
            description="Dengarkan stasiun radio streaming dari seluruh Indonesia di TVRadioID.",
            self="radio.html",
            radio_active=' active', tv_active='',
            nav_home='', nav_tv='', nav_radio=' active', nav_download='',
            nav_tv_current='', nav_radio_current=' aria-current="page"',
            tabs=tabs_html(RADIO_FILTERS, 'all'),
        )
    else:
        data = dict(
            page="tv", title="TV Indonesia", page_label="TV", page_index="01",
            description="Nonton channel televisi live streaming dari seluruh Indonesia di TVRadioID.",
            self="tv.html",
            radio_active='', tv_active=' active',
            nav_home='', nav_tv=' active', nav_radio='', nav_download='',
            nav_tv_current=' aria-current="page"', nav_radio_current='',
            tabs=tabs_html(TV_FILTERS, 'nasional'),
        )
    (ROOT / f"{page}.html").write_text(TEMPLATE.format(**data), encoding="utf-8")
    print(f"written {page}.html")


build("radio")
build("tv")
