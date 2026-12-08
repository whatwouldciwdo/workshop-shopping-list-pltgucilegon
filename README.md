# Workshop Shopping List - PLTGU Cilegon

Aplikasi web lokal (LAN) untuk pengelolaan permintaan tools, material, dan peminjaman tools di area workshop PLTGU Cilegon.

## Stack Teknologi
- **Frontend:** React 19 + Vite + TypeScript + Tailwind CSS v4
- **Backend & Real-time:** Node.js + Express + Socket.IO
- **Database:** PostgreSQL (`pg`)

## Tiga Layar Terintegrasi
1. **Layar Kiosk (Depan Pintu Workshop)** (`/#kiosk`)
   - Layar awal menampilkan 2 pilihan utama: **Shopping List** dan **Pengembalian**.
   - Di **Shopping List**, pemohon memilih daftar **Tools** dan **Material**, estimasi waktu kembali (jika ada Tools), lalu memilih **Ambil Sendiri** (cetak slip Thermal 80mm atau A4/A5) atau **Kirim Request** ke layar dalam workshop.
   - Di **Pengembalian**, pemohon dapat melakukan *self-return* tools untuk diverifikasi oleh penjaga workshop.
2. **Layar Penjaga Standby (Dalam Workshop)** (`/#standby`)
   - Menerima request masuk dan laporan pengembalian secara real-time melalui Socket.IO disertai notifikasi suara opsional.
   - Memiliki tab **Antrean Request** dan **Tools Dipinjam** (deteksi overdue + verifikasi kondisi fisik `BAIK` / `RUSAK` / `HILANG`).
3. **Admin & Riwayat** (`/#admin`)
   - Mengelola katalog Tools & Material (tambah, edit, hapus, ubah stok, URL foto barang, aktif/nonaktif).
   - Melihat riwayat transaksi Ambil Sendiri maupun Kirim Request, cetak ulang slip, dan ekspor ke CSV.
   - Menampilkan alamat IP LAN siap pakai dan pengaturan default ukuran kertas cetak.

## Konfigurasi Database PostgreSQL
Salin `.env.example` menjadi `.env` dan sesuaikan `DATABASE_URL`:
```env
DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@10.8.140.69:5432/workshop_shopping_list
PORT=3000
```
Saat server dijalankan, aplikasi otomatis membuat database `workshop_shopping_list` jika belum ada, membuat seluruh tabel (`items`, `requests`, `request_items`), serta mengisi 16 contoh data awal workshop apabila katalog masih kosong.

## Cara Menjalankan

### Mode Produksi (Disarankan untuk Kiosk & Standby LAN)
```powershell
npm install
npm run build
npm start
```
Lalu buka di browser:
- **Kiosk (Depan Pintu):** `http://<IP-SERVER>:3000/#kiosk`
- **Standby (Dalam Workshop):** `http://<IP-SERVER>:3000/#standby`
- **Admin:** `http://<IP-SERVER>:3000/#admin`

### Mode Pengembangan (Hot Reload Frontend)
Jalankan di dua terminal terpisah:
```powershell
npm run dev:server
npm run dev:client
```
Frontend Vite berjalan di `http://localhost:5173` dengan proxy otomatis ke `/api` dan `/socket.io` pada port `3000`.
