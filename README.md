# DriveClone

**DriveClone** adalah aplikasi web (React + Vite) beserta ekstensi pendamping untuk Chrome & Brave yang memungkinkan Anda menyalin seluruh isi folder Google Drive bersama—termasuk semua subdirektori di dalamnya tanpa terkecuali—ke akun Google Drive Anda sendiri dalam satu perintah.

Contoh: menyalin folder bersama **`Day-1 Foto`** beserta seluruh subfolder di dalamnya (`Hotel`, `Gili Trawangan`, `Lunch`, `Oleh-Oleh`, `Dinner`, `Sunset point`) ke jalur tujuan pilihan Anda di My Drive secara utuh.

## Fitur Utama

- **Pemindaian & Penyalinan Rekursif Penuh**: Membaca seluruh subdirektori bertingkat (termasuk *shortcut* Google Drive), menampilkan jumlah file, ukuran tiap direktori, serta total keseluruhan sebelum proses dimulai.
- **Pengaturan Folder Tujuan Fleksibel**:
  - **Folder Tujuan Default**: Simpan folder tujuan awal agar otomatis terpakai setiap kali membuka aplikasi.
  - **Jalur Tujuan dipilih (Popup)**: Jelajahi struktur folder My Drive Anda, cari folder, tempel URL folder tujuan, atau buat folder baru langsung dari popup.
  - **Jalur Kustom & Preset**: Ketik jalur bertingkat dengan variabel dinamis (`{SourceName}`, `{YYYY-MM-DD}`, `{YYYY}`) dan simpan sebagai preset.
- **Kontrol Penyalinan Andal**: Dukungan salin paralel (`1x / 3x / 5x`), penanganan duplikat (`Lewati`, `Salin Baru`, `Timpa`), *Pause/Resume*, *retry* otomatis untuk *rate limit*, dan ulangi khusus file yang gagal.
- **Notifikasi Sukses & Verifikasi `SUMBER — TUJUAN`**: Setelah selesai, tampilkan ringkasan hasil dalam 2 kartu pembanding dan tabel per direktori untuk memastikan jumlah file serta ukuran data sesuai 100%.
- **Ekstensi Chrome/Brave & Bookmarklet**: Unduh paket ekstensi Manifest V3 langsung dari menu **Ekstensi Browser** untuk menyalin folder Google Drive yang sedang dibuka di tab aktif dengan satu klik atau pintasan `Alt+Shift+C`.

---

## Cara Menggunakan (Web App)

1. Buka aplikasi lalu klik **Masuk dengan Google** untuk menghubungkan akun Google Drive Anda.
2. *(Opsional)* Atur **Folder Tujuan Default** melalui tombol **Ubah Folder Default (Popup)**.
3. Tempel tautan folder Google Drive bersama (atau pilih dari tab **Folder Bersama**), lalu klik **Pindai Folder & Subdirektori**.
4. Periksa rincian jumlah file dan ukuran per direktori, tentukan folder tujuan (**Jalur Tujuan dipilih** atau **Ketik Jalur Kustom**), lalu klik **Salin Seluruh Folder**.
5. Setelah selesai, tinjau notifikasi sukses dan tabel perbandingan **SUMBER — TUJUAN**, lalu klik **Buka Hasil di Google Drive**.

---

## Cara Memasang Ekstensi Chrome / Brave

1. Buka tab **Ekstensi Browser** di dalam aplikasi web DriveClone.
2. Tentukan folder tujuan default (dan pastikan URL aplikasi sudah sesuai dengan domain hosting Anda), lalu klik **Unduh Ekstensi Terbaru (.zip)**.
3. Ekstrak file ZIP ke folder permanen di komputer Anda.
4. Buka `chrome://extensions` (Chrome) atau `brave://extensions` (Brave) dan aktifkan **Developer mode**.
5. Klik **Load unpacked**, lalu pilih folder hasil ekstrak.
6. Saat membuka folder bersama di Google Drive, klik ikon ekstensi **DriveClone**, klik tombol mengambang di kanan bawah halaman Drive, atau tekan `Alt+Shift+C`.

---

## Menjalankan Lokal & Self-Host

### Prasyarat
- Node.js 18+
- Proyek **Google Cloud** dengan **Google Drive API** aktif dan **Firebase Authentication** (Google Sign-In provider) yang dikonfigurasi.

### Langkah Instalasi

```bash
# 1. Clone repositori
git clone https://github.com/USERNAME/driveclone.git
cd driveclone

# 2. Pasang dependensi
npm install

# 3. Jalankan mode pengembangan (port 3000)
npm run dev

# 4. Build untuk produksi (self-host di Vercel, Netlify, Cloudflare Pages, dll.)
npm run build
