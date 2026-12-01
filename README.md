# NEXORA MARKET — Starter Marketplace

Single-store marketplace dengan aplikasi pelanggan, dashboard admin, dashboard kurir, backend REST API, JWT, Prisma, dan SQLite.

## Kebutuhan
- Node.js 20 atau lebih baru
- npm

## Menjalankan
1. Ekstrak folder proyek.
2. Buka terminal di folder `nexora-market`.
3. Jalankan `npm install`.
4. Salin `server/.env.example` menjadi `server/.env`.
5. Jalankan `npm run db:push`.
6. Jalankan `npm run db:seed`.
7. Jalankan `npm run dev`.

Alamat:
- Client: http://localhost:5173
- Admin + Kurir: http://localhost:5174
- API: http://localhost:3000

## Akun demo
- Admin: admin@nexora.test / Admin123!
- Kurir: courier@nexora.test / Courier123!
- Pelanggan: customer@nexora.test / Customer123!

Ganti seluruh password demo sebelum deployment. Jangan gunakan SQLite lokal untuk beban produksi besar.

## Catatan keamanan dan batasan starter
- JWT disimpan di localStorage untuk memudahkan demonstrasi. Untuk produksi, pertimbangkan cookie HttpOnly, CSRF protection, rate limiting, HTTPS, logging, backup, dan pengelolaan secret.
- Checkout versi ini menggunakan COD. Tidak ada pemrosesan kartu atau pembayaran online.
- Ongkir adalah biaya tetap yang ditentukan server pada konfigurasi.
- Admin dapat menetapkan kurir; kurir hanya dapat melihat dan memperbarui pengiriman yang ditugaskan kepadanya.
- Ini starter MVP untuk dikembangkan, bukan layanan produksi yang sudah diaudit.
