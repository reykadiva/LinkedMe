# LinkedMe

LinkedMe adalah aplikasi web personal link hub, pengelola bookmark proyek, dan shortlink router pribadi (`/go/[slug]`) yang dibangun menggunakan Next.js App Router, TypeScript, Tailwind CSS, dan Upstash Redis. Aplikasi ini dirancang khusus untuk pemakaian harian developer tunggal yang membutuhkan satu direktori terpusat dengan tampilan monokrom gelap permanen, pencarian keyboard instan, pemantau status HTTP, serta proteksi sesi privat tanpa registrasi publik.

---

## Daftar Isi

1. [Ringkasan Proyek dan Masalah yang Diselesaikan](#1-ringkasan-proyek-dan-masalah-yang-diselesaikan)
2. [Daftar Fitur Lengkap](#2-daftar-fitur-lengkap)
3. [Arsitektur Sistem dan Tech Stack](#3-arsitektur-sistem-dan-tech-stack)
4. [Desain Struktur Key Data pada Upstash Redis](#4-desain-struktur-key-data-pada-upstash-redis)
5. [Keamanan Autentikasi Cookie, Rate Limiter, dan SSRF Guard](#5-keamanan-autentikasi-cookie-rate-limiter-dan-ssrf-guard)
6. [Struktur Direktori](#6-struktur-direktori)
7. [Daftar Environment Variables](#7-daftar-environment-variables)
8. [Panduan Instalasi Lokal Langkah demi Langkah](#8-panduan-instalasi-lokal-langkah-demi-langkah)
9. [Panduan Menghubungkan Upstash Redis lewat Vercel Storage](#9-panduan-menghubungkan-upstash-redis-lewat-vercel-storage)
10. [Panduan Deploy ke Vercel](#10-panduan-deploy-ke-vercel)
11. [Roadmap Pengembangan](#11-roadmap-pengembangan)

---

## 1. Ringkasan Proyek dan Masalah yang Diselesaikan

Developer yang mengelola banyak repositori, layanan mikro, staging deployment, panel VPS, konsol database cloud, dan dokumentasi teknis sering menghadapi tiga masalah berulang:

1. **Fragmentasi bookmark lintas perangkat**: Bookmark browser tersimpan lokal per profil atau per perangkat, sulit diakses cepat saat berpindah workstation atau perangkat mobile.
2. **URL internal yang panjang dan sulit diingat**: Endpoint preview deployment, dashboard observabilitas, atau konsol database jarang memiliki path pendek yang konsisten seperti `/go/db-prod` atau `/go/panel-vps`.
3. **Ketidakpastian status layanan**: Sebelum membuka dashboard atau membagikan tautan proyek ke rekan tim, pemilik sering perlu memastikan apakah endpoint tujuan sedang aktif (`Online`), melambat (`Slow`), atau mengalami gangguan (`Down`).

LinkedMe menyatukan ketiga kebutuhan tersebut ke dalam satu aplikasi ringan berbasis serverless. Seluruh data disimpan di Upstash Redis melalui protokol HTTP REST sehingga kompatibel penuh dengan lingkungan serverless dan Edge di Vercel tanpa masalah koneksi TCP menggantung.

---

## 2. Daftar Fitur Lengkap

- **Autentikasi pemilik tunggal (single-owner gate)**: Tanpa halaman pendaftaran publik dan tanpa manajemen multi-user yang membebani aplikasi. Login hanya memvalidasi `ADMIN_PASSWORD` dan menandatangani cookie sesi HTTP-only menggunakan `AUTH_SECRET`.
- **Proteksi brute force berbasis Redis**: Membatasi percobaan login gagal berdasarkan alamat IP klien (maksimal 5 kegagalan dalam jendela 15 menit) lengkap dengan header `Retry-After`.
- **Manajemen CRUD link menyeluruh**: Menyimpan `id`, judul, URL tujuan, custom slug pendek unik, kategori (`Project`, `Hosting`, `Database`, `Panel`, `Docs`, `Lainnya`), multi-tag, catatan singkat, status pin favorit, total klik, waktu akses terakhir, dan hasil cek status HTTP terakhir.
- **Reservasi slug atomik**: Mencegah tabrakan shortlink menggunakan operasi `SET ... NX` di Upstash Redis saat pembuatan maupun perubahan slug.
- **Personal shortlink redirector (`/go/[slug]`)**: Mengalihkan pengunjung secara langsung menggunakan HTTP `307 Temporary Redirect` (`Cache-Control: no-store`), menambah total klik, serta memperbarui stempel waktu `lastAccessedAt`. Jika slug tidak terdaftar, server mengembalikan halaman `404` bermode gelap yang bersih.
- **Command Palette instan (`Ctrl+K` / `Cmd+K`)**: Pencarian cepat lintas judul, URL, slug, kategori, catatan, dan tag dengan dukungan navigasi keyboard penuh (`ArrowUp`, `ArrowDown`, `Enter`, `Escape`) serta perintah cepat pembuatan link (`Alt+N`) dan ping massal.
- **Salin satu klik dengan umpan balik halus**: Tombol salin terpisah untuk shortlink `/go/[slug]` maupun URL asli, dilengkapi indikator centang sesaat dan notifikasi toast aksesibel (`aria-live="polite"`).
- **Server-side HTTP Ping & Uptime Checker**: Pengecekan status URL secara satuan atau massal (konkurensi terkendali maksimal 6 koneksi paralel, fallback otomatis dari `HEAD` ke `GET` bila server mengembalikan `405`/`501`, batas waktu 8 detik, dan pelindung SSRF). Menampilkan status `Online` (< 800ms), `Slow` (>= 800ms), atau `Down` beserta kode status HTTP dan latensi milidetik.
- **Filter multi-dimensi dan pengurutan**: Filter berdasarkan kategori, status pin favorit, status uptime (`Online`, `Slow`, `Down`, `Belum Dicek`), multi-tag dinamis, dan kata kunci, ditambah pengurutan naik/turun (`ASC`/`DESC`) menurut waktu ubah, tanggal buat, total klik, waktu akses terakhir, atau abjad judul.
- **Backup & Restore JSON**: Ekspor seluruh koleksi beserta metadata telemetri ke file `linkedme-backup-YYYY-MM-DD.json`, serta pemulihan data melalui unggah file atau tempel JSON dalam mode **Merge** (gabungkan) maupun **Replace** (ganti penuh).
- **Permanent monochrome dark UI**: Antarmuka monokrom gelap permanen tanpa tombol light mode, telah diverifikasi memenuhi standar kontras WCAG AA (rasio teks 5.9:1 hingga 18.1:1, batas kontrol interaktif >= 3.18:1, serta area sentuh minimal 44x44px di layar mobile).

---

## 3. Arsitektur Sistem dan Tech Stack

### Tech Stack Utama

| Lapisan | Teknologi | Peran dalam Sistem |
| :--- | :--- | :--- |
| Framework | Next.js 15 (App Router) | Server Components, Route Handlers, dan Edge Middleware |
| Bahasa | TypeScript 5 (`strict: true`) | Keamanan tipe end-to-end antara skema Redis, API, dan UI |
| Styling | Tailwind CSS v4 + CSS Variables | Sistem desain monokrom gelap responsif tanpa runtime CSS-in-JS |
| Tipografi | `IBM Plex Sans` & `IBM Plex Mono` | Keterbacaan label UI padat dan keselarasan kolom URL/latensi |
| Database Cloud | Upstash Redis (`@upstash/redis`) | Penyimpanan utama berbasis HTTP REST untuk serverless & Edge |
| Kriptografi Sesi | Web Crypto API (`crypto.subtle`) | Tanda tangan HMAC-SHA256 dan komparasi password waktu konstan |
| Target Deployment | Vercel | Hosting serverless zero-config dengan integrasi Vercel Storage |

### Alur Arsitektur Permintaan

```mermaid
flowchart TD
    Client["Browser Pemilik / Pengunjung Shortlink"] --> MW["Next.js Edge Middleware (src/middleware.ts)"]
    MW -->|"/go/[slug] (Publik)"| GoRoute["GET /go/[slug] Route Handler"]
    MW -->|"/api/auth/* (Publik)"| AuthRoute["POST /api/auth/login & logout"]
    MW -->|"Cookie Valid"| AppShell["SSR HomePage (src/app/page.tsx) & Protected API"]
    MW -->|"Cookie Kosong / Tidak Valid"| Reject["Redirect /login atau HTTP 401 JSON"]

    GoRoute -->|"GET slug -> INCR klik -> 307 Redirect"| Redis[("Upstash Redis REST")]
    AuthRoute -->|"Cek & Catat Rate Limit IP"| Redis
    AppShell -->|"SMEMBERS + MGET / SET NX / DEL"| Redis
    AppShell -->|"POST /api/ping"| PingEngine["Server-Side Uptime Checker + SSRF Guard"]
    PingEngine -->|"HEAD/GET (Timeout 8s)"| ExternalTarget["Endpoint Proyek Eksternal"]
    PingEngine -->|"Simpan lastCheck"| Redis
```

---

## 4. Desain Struktur Key Data pada Upstash Redis

Seluruh data disimpan di bawah namespace `linkedme:` agar bersih, tidak berbenturan bila instance Redis digunakan bersama proyek lain, dan dapat diambil dalam jumlah round-trip minimal.

| Pola Key Redis | Tipe Data Redis | TTL | Fungsi & Isi Data |
| :--- | :--- | :--- | :--- |
| `linkedme:links:ids` | `SET` | Permanen | Himpunan seluruh UUID link aktif untuk pembacaan massal via `SMEMBERS` dilanjutkan satu panggilan `MGET`. |
| `linkedme:link:{id}` | `STRING` (JSON) | Permanen | Dokumen JSON utuh bertipe `LinkItem` untuk satu bookmark. |
| `linkedme:slug:{slug}` | `STRING` | Permanen | Indeks unik pemetaan `slug` huruf kecil menuju `{id}` berkecepatan `O(1)`. Dipesan secara atomik memakai flag `NX`. |
| `linkedme:ratelimit:login:{ip}` | `STRING` (Integer) | `900` detik | Penghitung kegagalan login per alamat IP klien. Otomatis kedaluwarsa setelah 15 menit atau dihapus segera saat login berhasil. |

### Contoh Dokumen `linkedme:link:{id}`

```json
{
  "id": "9f8c2b34-61f0-4a8e-9b3a-1e72c8b09d12",
  "title": "API Gateway Produksi",
  "url": "https://api.contohdomain.dev/health",
  "slug": "api-prod",
  "category": "Project",
  "tags": ["nextjs", "produksi", "utama"],
  "note": "Endpoint healthcheck utama cluster Asia Tenggara",
  "pinned": true,
  "clicks": 42,
  "lastAccessedAt": "2026-11-27T08:15:30.000Z",
  "lastCheck": {
    "state": "online",
    "statusCode": 200,
    "latencyMs": 118,
    "checkedAt": "2026-11-27T08:20:00.000Z"
  },
  "createdAt": "2026-11-20T04:00:00.000Z",
  "updatedAt": "2026-11-27T08:15:30.000Z"
}
```

### Konsistensi Indeks

- **Saat membuat link (`createLink`)**: Sistem menjalankan `SET linkedme:slug:{slug} {id} NX` terlebih dahulu. Apabila bernilai `null`, slug sudah terpakai dan server mengembalikan HTTP `409 Conflict` tanpa menimpa data lama.
- **Saat memperbarui slug (`updateLink`)**: Slug baru dikunci memakai `SET ... NX`, objek `linkedme:link:{id}` diperbarui, kemudian indeks `linkedme:slug:{oldSlug}` dihapus.
- **Saat menghapus link (`deleteLink`)**: Key `linkedme:link:{id}` dan `linkedme:slug:{slug}` dihapus bersamaan dengan `SREM linkedme:links:ids {id}`.

---

## 5. Keamanan Autentikasi Cookie, Rate Limiter, dan SSRF Guard

### 1. Verifikasi Password Waktu Konstan (Constant-Time Comparison)

Input password dari klien dan nilai `ADMIN_PASSWORD` di server masing-masing di-hash terlebih dahulu menggunakan `SHA-256` melalui Web Crypto API menghasilkan digest tetap sepanjang 32 byte, lalu dibandingkan byte demi byte memakai operasi bitwise XOR (`diff |= a[i] ^ b[i]`). Teknik ini menutup celah *timing attack* termasuk kebocoran panjang karakter password admin.

### 2. Signed HTTP-Only Session Cookie

Saat password terverifikasi, server menerbitkan token berformat:

```text
owner.<issuedAtUnix>.<expiresAtUnix>.<hmacSha256Hex>
```

Payload ditandatangani menggunakan `HMAC-SHA256` dengan kunci rahasia `AUTH_SECRET`. Cookie disimpan memakai atribut keamanan berikut:

- `HttpOnly`: Tidak dapat dibaca oleh JavaScript sisi klien (`document.cookie`), memitigasi pencurian sesi lewat XSS.
- `SameSite=Lax`: Melindungi navigasi lintas situs dari pengiriman cookie tanpa izin pada permintaan mutasi.
- `Secure`: Aktif otomatis pada `NODE_ENV=production` sehingga cookie hanya dikirim melalui HTTPS.
- `Path=/` & `Max-Age=604800` (7 hari): Masa berlaku diverifikasi ulang secara kriptografis baik di `src/middleware.ts` maupun di setiap Server Component dan Route Handler (`requireApiAuth`).

### 3. Rate Limiter Login Berbasis Redis

Setiap percobaan login memeriksa `linkedme:ratelimit:login:{ip}`. Jika percobaan gagal mencapai 5 kali dalam rentang 15 menit (`900` detik), endpoint `/api/auth/login` langsung menolak permintaan dengan status HTTP `429 Too Many Requests` beserta header standar `Retry-After` sebelum menyentuh proses verifikasi password. Ketika login berhasil sebelum batas terlampaui, penghitung pada IP tersebut langsung dibersihkan (`DEL`).

### 4. Perlindungan SSRF pada Uptime Checker

Karena endpoint `/api/ping` melakukan permintaan HTTP dari sisi server, fungsi `isSafePingTarget` di `src/lib/validation.ts` memvalidasi URL awal maupun setiap target pengalihan (`Location` header hingga 4 lompatan) untuk memblokir:

- Loopback dan host lokal (`localhost`, `127.0.0.0/8`, `::1`, `0.0.0.0`, akhiran `.local` dan `.internal`)
- Jaringan privat RFC 1918 (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`) dan Carrier-Grade NAT (`100.64.0.0/10`)
- Endpoint metadata cloud link-local (`169.254.0.0/16` dan `fe80::/10`)

---

## 6. Struktur Direktori

```text
LinkedMe/
├── AGENTS.md                        # Aturan kerja permanen repositori & disiplin kualitas
├── DESIGN.md                        # Spesifikasi sistem desain monokrom gelap & rasio kontras
├── .env.example                     # Template environment variables
├── next.config.ts                   # Konfigurasi Next.js
├── package.json                     # Dependensi & skrip proyek
├── postcss.config.mjs               # Konfigurasi PostCSS Tailwind CSS v4
├── tsconfig.json                    # Konfigurasi TypeScript strict
├── scripts/
│   └── self-check.mjs               # Pengujian otomatis kriptografi sesi, validasi, SSRF, & kualitas teks
└── src/
    ├── middleware.ts                # Gatekeeper sesi di Edge untuk halaman utama & API
    ├── app/
    │   ├── globals.css              # Variabel tema gelap, kursor interaktif, & aksesibilitas fokus
    │   ├── icon.svg                 # Ikon aplikasi vektor monokrom
    │   ├── layout.tsx               # Root layout HTML berbahasa Indonesia & pemuatan font IBM Plex
    │   ├── page.tsx                 # Halaman utama Server Component (proteksi sesi + SSR data awal)
    │   ├── login/
    │   │   └── page.tsx             # Halaman autentikasi pemilik tunggal
    │   ├── go/
    │   │   └── [slug]/
    │   │       └── route.ts         # Personal shortlink redirector (/go/[slug]) + pencatat klik
    │   └── api/
    │       ├── auth/
    │       │   ├── login/route.ts   # Verifikasi password, rate limit Redis, & penerbitan cookie
    │       │   └── logout/route.ts  # Penghapusan cookie sesi
    │       ├── links/
    │       │   ├── route.ts         # GET daftar link & POST pembuatan link baru
    │       │   └── [id]/route.ts    # PATCH pembaruan/pin & DELETE penghapusan link
    │       ├── ping/
    │       │   └── route.ts         # POST pengecekan status HTTP satuan maupun massal
    │       └── backup/
    │           └── route.ts         # GET ekspor JSON & POST impor/pemulihan JSON
    ├── components/
    │   ├── BackupModal.tsx          # Dialog ekspor dan impor JSON (Merge / Replace)
    │   ├── CommandPalette.tsx       # Pencarian instan Ctrl+K / Cmd+K dengan navigasi keyboard
    │   ├── DashboardClient.tsx      # Antarmuka utama direktori link, filter, sorting, & aksi cepat
    │   ├── Icons.tsx                # Kumpulan ikon SVG geometris 1.5px bebas pustaka eksternal
    │   ├── LinkFormModal.tsx        # Dialog pembuatan dan penyuntingan bookmark link
    │   └── ToastRegion.tsx          # Notifikasi toast halus yang ramah pembaca layar
    └── lib/
        ├── auth.ts                  # HMAC-SHA256 Web Crypto session & verifikasi password konstan
        ├── ping.ts                  # Mesin probe HTTP dengan batas konkurensi & pembatalan stream
        ├── ratelimit.ts             # Pembatas laju percobaan login berbasis Upstash Redis
        ├── redis.ts                 # Operasi CRUD atomik & abstraksi key Upstash Redis
        ├── types.ts                 # Definisi tipe data TypeScript terpusat
        └── validation.ts            # Validasi input API, normalisasi slug/tag, & pelindung SSRF
```

---

## 7. Daftar Environment Variables

Salin `.env.example` menjadi `.env.local` untuk pengembangan lokal, atau tambahkan variabel berikut pada pengaturan proyek Vercel:

| Nama Variabel | Wajib | Contoh Nilai | Penjelasan |
| :--- | :---: | :--- | :--- |
| `UPSTASH_REDIS_REST_URL` | Ya | `https://us1-merry-cat-12345.upstash.io` | Endpoint HTTPS REST dari database Upstash Redis. |
| `UPSTASH_REDIS_REST_TOKEN` | Ya | `AX05ASQg...` | Token autentikasi REST standar (bukan read-only) dari Upstash Redis. |
| `ADMIN_PASSWORD` | Ya | `KunciRahasiaAdmin2026!` | Password tunggal pemilik untuk masuk ke dashboard LinkedMe. |
| `AUTH_SECRET` | Ya | `9f4a8c1d7e2b6a0c5d8e3f1a4b7c9d2e6f0a1b3c5d7e9f1a` | Kunci rahasia minimal 16 karakter (disarankan >= 32 karakter acak) untuk menandatangani cookie sesi HMAC-SHA256. |
| `NEXT_PUBLIC_APP_URL` | Disarankan | `https://links.domainkamu.dev` | URL dasar kanonik aplikasi yang dipakai saat menyalin shortlink `/go/[slug]`. Pada lokal gunakan `http://localhost:3000`. |

Untuk menghasilkan nilai `AUTH_SECRET` acak yang kuat melalui terminal Node.js:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## 8. Panduan Instalasi Lokal Langkah demi Langkah

1. **Kloning repositori dan masuk ke direktori proyek**:

   ```bash
   git clone https://github.com/reykadiva/LinkedMe.git
   cd LinkedMe
   ```

2. **Instal seluruh dependensi menggunakan npm**:

   ```bash
   npm install
   ```

3. **Siapkan file environment lokal**:

   ```bash
   cp .env.example .env.local
   ```

   Di PowerShell Windows:

   ```powershell
   Copy-Item .env.example .env.local
   ```

4. **Isi variabel di `.env.local`**:
   Masukkan `UPSTASH_REDIS_REST_URL` dan `UPSTASH_REDIS_REST_TOKEN` dari konsol Upstash, tentukan `ADMIN_PASSWORD` pilihan kamu, isi `AUTH_SECRET` dengan string heksadesimal acak minimal 32 karakter, dan biarkan `NEXT_PUBLIC_APP_URL="http://localhost:3000"`.

5. **Jalankan verifikasi tipe dan self-check**:

   ```bash
   npm run typecheck
   npm test
   ```

6. **Jalankan server pengembangan**:

   ```bash
   npm run dev
   ```

   Buka `http://localhost:3000` di browser. Kamu akan diarahkan ke `/login`, lalu dapat masuk menggunakan `ADMIN_PASSWORD`.

---

## 9. Panduan Menghubungkan Upstash Redis lewat Vercel Storage

Vercel menyediakan integrasi langsung dengan Upstash sehingga kredensial Redis dapat disuntikkan otomatis ke environment proyek:

1. Buka dashboard [Vercel](https://vercel.com/dashboard) dan pilih proyek **LinkedMe** (atau buat proyek baru terlebih dahulu).
2. Buka tab **Storage** di navigasi atas proyek, lalu klik tombol **Create Database** (atau **Browse Marketplace**).
3. Pilih penyedia **Upstash** dan pilih produk **Upstash for Redis (Serverless Redis)**.
4. Pilih region terdekat dengan lokasi mayoritas akses kamu (misalnya `ap-southeast-1` Singapura untuk pengguna di Indonesia) agar latensi baca/tulis minimal, lalu selesaikan pembuatan database.
5. Klik **Connect Project**, pilih proyek **LinkedMe**, centang environment **Production**, **Preview**, dan **Development**, lalu simpan.
6. Periksa tab **Settings > Environment Variables** pada proyek Vercel. Pastikan variabel `UPSTASH_REDIS_REST_URL` dan `UPSTASH_REDIS_REST_TOKEN` sudah terpasang otomatis. Jika integrasi Marketplace membuat nama berawalan kustom (misalnya `KV_REST_API_URL` dan `KV_REST_API_TOKEN`), salin nilainya ke variabel `UPSTASH_REDIS_REST_URL` dan `UPSTASH_REDIS_REST_TOKEN`.
7. Untuk menarik variabel tersebut ke lingkungan lokal secara cepat menggunakan Vercel CLI:

   ```bash
   npx vercel env pull .env.local
   ```

---

## 10. Panduan Deploy ke Vercel

1. Pastikan seluruh kode sudah berada di branch `main` pada repositori GitHub `https://github.com/reykadiva/LinkedMe`.
2. Masuk ke dashboard Vercel, klik **Add New... > Project**, lalu impor repositori `reykadiva/LinkedMe`.
3. Biarkan pengaturan build default Next.js:
   - **Framework Preset**: `Next.js`
   - **Build Command**: `next build` (atau `npm run build`)
   - **Output Directory**: `.next` (otomatis)
4. Pada bagian **Environment Variables**, tambahkan kelima variabel berikut untuk **Production**, **Preview**, dan **Development**:
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`
   - `ADMIN_PASSWORD`
   - `AUTH_SECRET`
   - `NEXT_PUBLIC_APP_URL` (isi dengan domain produksi Vercel atau custom domain kamu, misalnya `https://linkedme.vercel.app` tanpa garis miring penutup)
5. Klik **Deploy** dan tunggu proses build selesai.
6. Setelah deployment aktif, buka domain aplikasi, uji login ke dashboard, buat satu link percobaan dengan slug `cek`, lalu akses `https://<domain-kamu>/go/cek` untuk memverifikasi pengalihan `307` dan penambahan penghitung klik di Redis.

---

## 11. Roadmap Pengembangan

- **Riwayat uptime berkala berbasis Vercel Cron**: Menambahkan jadwal pengecekan otomatis harian/jam-an untuk menyimpan ringkasan perubahan status layanan tanpa perlu memicu tombol ping manual.
- **Shortlink berbatas waktu dan proteksi PIN opsional**: Opsi tanggal kedaluwarsa (`expiresAt`) atau kode akses singkat untuk tautan staging sementara yang dibagikan ke klien eksternal.
- **Ekstensi browser pendamping (Bookmarklet / WebExtension)**: Menyimpan tab aktif langsung ke endpoint `/api/links` dalam satu klik dari toolbar browser.
- **Pengelompokan ruang kerja (Workspace Views)**: Menyimpan kombinasi filter kategori dan tag sebagai tampilan tersimpan di bagian atas direktori untuk proyek berskala besar.
- **Analitik klik ringan bebas pelacak**: Pencatatan agregat harian jumlah kunjungan per shortlink di Redis menggunakan struktur hash ringan tanpa menyimpan data pribadi pengunjung.
