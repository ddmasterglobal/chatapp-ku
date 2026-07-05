# ChatApp — Chat Real-time Mirip WhatsApp

Aplikasi chat web sungguhan: dua orang atau lebih bisa mendaftar akun dan
mengobrol satu sama lain secara real-time (bukan sekadar tampilan/mockup).

Fitur:
- Registrasi & login dengan username + password (password di-hash, aman)
- Chat 1-on-1 real-time pakai Socket.io
- Status pesan: terkirim (centang abu) → diterima (dua centang abu) → dibaca (dua centang biru)
- Indikator online/offline dan "terakhir dilihat"
- Indikator "sedang mengetik..."
- Kirim gambar (drag file dari komputer)
- Emoji picker
- Mode gelap/terang
- Upload foto profil asli (bisa diganti kapan saja)
- Bisa "diinstal" sebagai aplikasi di HP (PWA) — muncul ikon di layar utama,
  tanpa perlu Play Store/App Store
- Riwayat chat tersimpan otomatis di server (file JSON di folder `data/`)

## Cara menjalankan di komputer sendiri

Butuh [Node.js](https://nodejs.org) versi 18 ke atas.

```bash
cd chat-app
npm install
npm start
```

Server akan jalan di `http://localhost:3000`. Buka alamat itu di browser,
lalu klik tab **Daftar** untuk membuat akun pertama.

## Cara chat dengan orang lain

Server ini butuh diakses oleh kedua orang yang mau chat. Ada tiga cara:

### 1. Satu jaringan WiFi yang sama (paling mudah, tanpa deploy)
Jalankan server di satu komputer, lalu cari alamat IP lokal komputer itu:
- Windows: buka Command Prompt, ketik `ipconfig`, cari "IPv4 Address"
- Mac/Linux: buka Terminal, ketik `ifconfig` atau `ip addr`, cari alamat seperti `192.168.x.x`

Orang lain yang terhubung ke WiFi yang sama membuka
`http://ALAMAT-IP-KAMU:3000` di browser mereka (ganti dengan IP asli, misalnya
`http://192.168.1.5:3000`). Lalu masing-masing daftar akun sendiri dan bisa
langsung saling chat.

### 2. Deploy ke hosting gratis supaya bisa diakses dari internet
Supaya bisa dipakai dari mana saja (tidak perlu satu WiFi), deploy folder ini
ke layanan seperti [Render](https://render.com), [Railway](https://railway.app),
atau VPS pribadi:
1. Push folder `chat-app` ini ke repository GitHub
2. Di Render/Railway: buat "Web Service" baru, hubungkan ke repo tersebut
3. Build command: `npm install`
4. Start command: `npm start`
5. Setelah selesai deploy, kamu akan dapat URL publik (misalnya
   `https://chatapp-kamu.onrender.com`) — bagikan URL ini ke siapa pun yang
   mau chat denganmu, mereka tinggal daftar akun di situ.

Catatan: hosting gratis biasanya punya penyimpanan yang direset ulang
(ephemeral), jadi riwayat chat bisa hilang saat server di-restart otomatis
oleh platform. Untuk penyimpanan permanen di skala lebih besar, sebaiknya
ganti `db.js` dengan database sungguhan (Postgres/MySQL) — struktur kodenya
sudah dipisah rapi di file `db.js` supaya mudah diganti nanti.

### 3. Ngrok / tunnel sementara (untuk demo cepat)
Kalau cuma butuh demo sebentar tanpa deploy permanen, jalankan server seperti
biasa (`npm start`) lalu gunakan tool seperti `ngrok http 3000` untuk
mendapatkan URL publik sementara yang bisa dibagikan.

## Struktur folder

```
chat-app/
  server.js       - server Express + Socket.io (API & real-time)
  db.js           - penyimpanan data (file JSON, bisa diganti database lain)
  public/
    index.html    - halaman login/register + tampilan chat
    style.css     - semua styling (termasuk mode gelap)
    app.js        - logika di sisi browser (kirim/terima pesan, dst)
  data/           - tempat users.json & messages.json disimpan (dibuat otomatis)
```

## Keamanan & batasan

- Password disimpan dalam bentuk hash (bcrypt), bukan teks polos.
- Ini proyek demo/pribadi, belum melalui audit keamanan penuh — jangan
  dipakai untuk data sensitif atau di produksi skala besar tanpa hardening
  tambahan (rate limiting, validasi lebih ketat, HTTPS, dll).
- Gambar dikirim sebagai data terenkode di dalam pesan (maks ~3MB per
  gambar) dan tersimpan di `data/messages.json` — untuk penggunaan lebih
  berat, sebaiknya simpan gambar sebagai file terpisah, bukan di dalam JSON.
- Ubah environment variable `JWT_SECRET` sebelum deploy publik supaya
  token sesi tidak memakai kunci bawaan.

## Environment variables (opsional)

- `PORT` — port server (default `3000`)
- `JWT_SECRET` — kunci rahasia untuk token login (default: dibuat otomatis
  dan disimpan di `data/.secret`)
