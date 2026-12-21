# TVRadioID

**dari apahudi untuk negeri**

Aplikasi/website streaming **Radio & TV live** Indonesia dan internasional. Dibangun dengan HTML/CSS/JS murni (tanpa build step), bisa dijalankan sebagai web statis atau APK Android WebView.

## Halaman

| Halaman | Fungsi |
| --- | --- |
| `index.html` | Beranda/home: tombol glassy **TV** & **RADIO**, pilih **multi-negara**, ringkasan versi & ukuran aplikasi terbaru dengan tautan ke halaman unduh |
| `radio.html` | Daftar stasiun radio |
| `tv.html` | Daftar channel TV |
| `download.html` | Halaman unduh Android (`.apk`), Linux (`.deb`/`.appimage`), macOS (`.dmg`) + riwayat versi, ukuran, dan checksum |

Navigasi utama: tombol **TV ⇄ Radio** di header; halaman beranda tetap tersedia lewat logo. Footer: `By ApahUdi © 2026`.

## Fitur utama

- **Beranda**: tipografi besar dengan aksen oranye (#ea580c). Pilih TV/Radio dan filter negara sebelum masuk daftar. Default negara adalah **Indonesia**; pilihan lain tetap tersedia.
- **Tampilan simple modern mobile-first** (semua halaman): container maks 1120px (padding 16px mobile, 24px desktop ≥720px), header sticky blur, **bottom navbar** (Beranda/TV/Radio/Unduh) di mobile <720px, kartu radius 18–20px, satu aksen oranye `#ea580c`, font system-ui tanpa webfont (ringan & bisa offline), modal donasi & panel admin menjadi **bottom sheet** di mobile, tombol utama full-width di mobile, target sentuh min. 44px, input 16px di mobile (14px di desktop), tanpa horizontal overflow di 320–390px. Grid TV 2 kolom di mobile dan lebih banyak di desktop; daftar radio 1 kolom di mobile, 2 kolom di ≥960px.
- **Tampilan**: **TV = grid**, **Radio = daftar**; tombol ganti **TV ⇄ Radio** ada di header sebelum tombol donasi. Kolom **cari kanal TV/Radio** tersedia di tengah header (tanpa tombol cari; ketik langsung untuk memfilter).
- **TV fullscreen**: klik kanal langsung putar fullscreen; Back/Esc/remote menutup player.
- **Pemutar radio**: ringkas satu baris (judul, wilayah, status, kontrol); volume selalu **100%** dan slider volume dihapus sesuai permintaan.
- **Kontrol remote TV**: Prev/Next channel, D-pad/Enter/OK, glow pada tombol saat pindah kanal via remote.
- **Panel Admin**: tombol pengaturan di header membuka panel dengan PIN yang disimpan terpisah (tanya pemilik). Hanya admin yang bisa **perbarui data**, **scan kanal di background** (pilih negara + TV/Radio), menerbitkan/menghapus **notifikasi pop-up**, dan keluar sesi admin. Tombol perbarui/scan untuk pengguna umum dihapus. Notifikasi memakai `localStorage`, jadi tampil di browser/profile yang sama (web statis tanpa backend).
- **Buffering & loading**: video selalu dimulai dari resolusi terendah, lalu ABR hls.js menaikkan kualitas secara bertahap mengikuti bandwidth (estimasi awal 250 kbps, upswitch pelan, downswitch cepat), **maksimal 480p** agar beban encoder/decoder rendah; stream yang hanya punya varian di atas 480p memakai varian terendahnya. Overlay progress tengah video; saat buffering >10 detik saat menonton, aplikasi menanyakan user untuk pindah kanal atau tetap menunggu.
- **Urutan kanal**: semua kanal diurutkan berdasarkan **nama**; drop-down/pilihan urutan dihapus. Fitur favorit juga dihapus.
- **Filter**: kategori, provinsi, negara (multi). Penanda negara ditampilkan ringkas sebagai **bendera**, dengan **jumlah kanal/stasiun tepat di sebelahnya**; klik bendera untuk membuka **pop-up pilih negara** (cari, pilih semua tampil, semua negara). Kategori **Nasional/Regional hanya berlaku untuk kanal Indonesia**.
- **HLS tanpa cache video**: pemilih Cache dan penyimpanan segmen ke Cache Storage dihapus total; tidak ada prefetch/Cache Storage loader. Buffer tetap dijaga hemat bandwidth (30 detik awal, maksimal 60 detik) dan ABR mulai dari resolusi terendah dengan kenaikan konservatif. Jika stream belum mulai dalam 7 detik, pemutar otomatis mencoba sumber cadangan.
- **Donatur berjalan**: teks scroll pelan di atas footer berisi 12 donatur dummy; scroll berhenti saat dikursori.
- **Alternatif stream otomatis**: coba URL alternatif saat gagal/stall/geo-block/CORS.
- **Status/exclude**: deteksi offline lokal, geo-block/CORS masuk EXCLUDE; saat refresh 24 jam/manual, kanal online yang valid bisa kembali.
- **Tema UI**: hanya terang/gelap via class `dark` di `<html>` — token `--bg:#f6f6f4` (terang) / `--bg:#121110` (gelap), aksen `#ea580c` di kedua mode. Tersimpan di `localStorage` (`tvradio_color_mode`), mengikuti `prefers-color-scheme` saat pertama kali, dan diterapkan script kecil di `<head>` sebelum render pertama agar tidak berkedip. Tombol matahari/bulan ada di header semua halaman. Tema lama (Editorial, Gelap klasik, Windows 11, Mac, Ubuntu, Minimalis) sudah dihapus total; pilihan lama `tvradio_theme` yang bernilai gelap (`dark`/`ubuntu`) dimigrasikan ke mode gelap.
- **Donasi**: modal QRIS (scan semua mobile banking & e-wallet), DANA atas nama Moh Agus Budiman / 085323073037.
- **Unduh aplikasi**: halaman `download.html` menampilkan versi terbaru, ukuran file, tautan unduh, dan checksum SHA256 untuk Android/Linux/macOS. Beranda menampilkan ringkasan versi + ukuran dan pemberitahuan bahwa aplikasi **belum rilis resmi di Play Store / App Store**. **Windows tidak akan pernah dirilis** (tidak ada `.exe`/`.msi`/`.appx`); di Windows buka situs lewat browser.
- **Data unduh live**: versi & ukuran diambil dari [GitHub `Unduh`](https://github.com/budijoi/TVRadio/tree/main/Unduh) saat halaman dibuka, dengan fallback statis `downloads.js` bila GitHub tidak dapat dijangkau. Artefak build lokal (`android/*.apk`, `linux/*.deb`, `macos/*.dmg`) ikut dimasukkan sebagai sumber unduhan oleh `update_downloads.py`.
- **Sumber kanal eksternal**: semua halaman memantau empat playlist (Free-TV/IPTV, IPTV Indonesia, Indroze, Yosita). Jika ada perubahan, muncul notifikasi **"Daftar kanal terbaru tersedia"** per sumber segera setelah terdeteksi; kanal baru **hanya diterapkan setelah user menekan tombol `Perbaharui`**. Kanal dengan **nama yang sama digabung menjadi satu kanal**, dan stream dari sumber lain dipakai sebagai **sumber cadangan** saat stream utama gagal. Hasilnya tersimpan di `localStorage` dan tampil di filter TV **Sumber Eksternal**.

## Isi katalog

| Jenis | Jumlah |
| --- | ---: |
| TV | 4.218 |
| Radio | 2.703 |
| **Total** | **6.921** |

### Sumber data

- TV: TVRI/RRI resmi, iptv-org, IPTV Cat, publik, CODECS.COM.
- Radio Indonesia: RRI, IPTV Cat.
- Radio internasional: [Radio-Browser](https://www.radio-browser.info/) (top voted, hidebroken, per negara).
- Alternatif runtime: Free-TV/IPTV playlist publik.

### Kategori

- **TV**: Nasional, Regional, Religi, Olahraga, Film, Komedi, Hiburan, Anak, Musik, Dokumenter, Berita, Sumber Eksternal.
- **Radio**: Indonesia, Internasional, Jabodetabek, Jawa, Sumatera, Kalimantan, Sulawesi, Bali & Nusa, Maluku, Papua.

## Jalankan lokal

```bash
cd /path/ke/tvradio
python3 -m http.server 8123
# buka http://localhost:8123/index.html
```

## Update data & halaman

```bash
# cek status stream
python3 update_streams.py

# regenerasi radio.html/tv.html dari make_pages.py
python3 make_pages.py

# perbarui versi & ukuran file unduhan dari GitHub
python3 update_downloads.py
```

## Android APK (TVRadioID)

- Package: `com.apahudi.tvradio`
- Versi: `1.9` (`versionCode 11`, `versionName 1.9`)
- Output: `android/TVRadioID-1.9.apk`
- Start page: `https://appassets.local/index.html`

### Build

```bash
bash android/build.sh             # hasil: android/TVRadioID-1.9.apk
```

Persyaratan: Android SDK platform 35, build-tools 35.0.0, platform-tools, dan JDK 17. Skrip otomatis memakai `/home/apahudi/Android/jdk-17` bila `java` belum ada di `PATH`. Keystore disimpan terpisah oleh pemilik (alias dan password tidak dicantumkan di repo).

SDK terpasang di `/home/apahudi/Android/Sdk`. Untuk memasang komponen yang dibutuhkan:

```bash
export JAVA_HOME=/home/apahudi/Android/jdk-17
SDK=/home/apahudi/Android/Sdk
yes | "$SDK/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$SDK" --licenses >/dev/null
"$SDK/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$SDK" \
  platform-tools "platforms;android-35" "build-tools;35.0.0"
```

### Install ADB

```bash
adb connect <IP-TV>:5555
adb install -r android/TVRadioID-1.9.apk
```

## Linux (.deb)

Paket `.deb` membungkus situs TVRadioID dan menjalankannya lewat server `localhost` di browser bawaan.

```bash
bash linux/build.sh 1.9          # hasil: linux/TVRadioID-1.9.deb
sudo apt install ./linux/TVRadioID-1.9.deb
tvradioid                        # atau cari "TVRadioID" di menu aplikasi
```

Detail lengkap ada di [`linux/README.md`](linux/README.md). Skrip build otomatis memperbarui `downloads.js` supaya versi dan ukuran `.deb` tampil di beranda dan halaman unduh. Format `.appimage` juga dikenali bila file sejenis diunggah ke folder GitHub `Unduh`.

## macOS (.dmg)

Bundel `TVRadioID.app` membuka aset web statis yang ikut terpasang di dalam aplikasi.

```bash
bash macos/build.sh 1.9          # hasil: macos/TVRadioID-1.9.dmg
```

Detail lengkap, termasuk kebutuhan `mkfs.hfsplus` dan `libdmg-hfsplus`, ada di [`macos/README.md`](macos/README.md). Skrip build juga memperbarui `downloads.js`.

## Windows

Tidak akan pernah ada rilis Windows. Tidak ada paket `.exe`, `.msi`, maupun `.appx`. Di Windows, TVRadioID hanya bisa dibuka lewat browser. Tema UI kini hanya terang/gelap (tema Windows 11 lama sudah dihapus).

## Pembaruan daftar kanal

Sumber yang dipantau (masing-masing punya notifikasi dan tombol Perbaharui sendiri):

| Sumber | URL |
| --- | --- |
| Free-TV/IPTV | `https://raw.githubusercontent.com/Free-TV/IPTV/refs/heads/master/playlist.m3u8` |
| IPTV Indonesia | `https://raw.githubusercontent.com/akuncadangans1tu-beep/iptv-indonesia/refs/heads/main/index.m3u` |
| IPTV Indonesia (Indroze) | `https://raw.githubusercontent.com/indroze/IPTV-Indonesia/refs/heads/main/playlist.m3u` |
| IPTV Indonesia (Yosita) | `https://raw.githubusercontent.com/yositapjani/iptv-indonesia/refs/heads/main/indonesia.m3u` |

1. Saat halaman dibuka, saat tab kembali aktif, dan setiap 10 menit, `channel-source.js` mengunduh tiap playlist dan menghitung tanda tangan SHA-256.
2. Begitu tanda tangan berbeda dari yang tersimpan, banner notifikasi untuk sumber itu langsung muncul — **pembaruan tidak diterapkan otomatis**.
3. User menekan tombol **Perbaharui** pada banner (atau tombol **🔄 Perbarui** di panel Pengaturan halaman TV/Radio).
4. Kanal dari playlist digabung ke daftar TV. Nama kanal yang sama (diabaikan huruf besar/kecil, resolusi, dan catatan seperti `[Not 24/7]`) **tidak dibuat duplikat**: stream dari sumber lain disimpan di `alternatives` kanal tersebut dan dipakai otomatis jika stream utama gagal.
5. Tombol `✕` pada banner menunda notifikasi untuk tanda tangan yang sama sampai playlist itu berubah lagi.

Kunci `localStorage` (akhiran `free-tv`, `iptv-indonesia`, `indroze`, `yosita`): `tvradio_channel_source_sig_<id>`, `tvradio_channel_source_dismissed_<id>`, `tvradio_source_channels_<id>`. Kunci lama tanpa akhiran otomatis dimigrasikan ke sumber `free-tv`.

## Format data stasiun

`stations.json` adalah array objek:

```json
{
  "id": "unik",
  "type": "tv|radio",
  "name": "Nama Kanal",
  "city": "Kota",
  "province": "Provinsi/Internasional",
  "country": "ID",
  "category": "nasional|regional|internasional|...",
  "stream": "https://contoh.com/stream.m3u8",
  "desc": "Deskripsi",
  "logo": "https://...png",
  "source": "Sumber",
  "status": "online|offline|unknown",
  "checkedAt": "ISO-8601",
  "httpCode": 200
}
```

## Catatan

- Banyak stream publik bisa geo-blocked, berubah, atau offline sewaktu-waktu. Status `unknown` tidak selalu berarti tidak bisa diputar di browser/device target.
- Gunakan hanya stream yang Anda miliki hak akses/distribusinya.
- `stations-data.js` harus sinkron dengan `stations.json` untuk mode bawaan/offline-first.

Lisensi: kode dapat dikembangkan sesuai kebutuhan pemilik repo; hak siar/stream tetap milik masing-masing penyedia.
