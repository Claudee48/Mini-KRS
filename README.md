# krs-compose2 (web Node.js + PostgreSQL + login)

Menjalankan:

    docker compose config -q
    docker compose up -d --build
    docker compose ps

Buka http://localhost:8080 lalu masuk dengan akun latihan:

| NIM     | Nama         | Kata sandi  |
|---------|--------------|-------------|
| 2201001 | Andi Pratama | latihan123  |
| 2201002 | Siti Rahma   | latihan123  |
| 2201003 | Budi Santoso | latihan123  |
| 2201004 | Dewi Lestari | latihan123  |

Catatan:

- db/init.sql hanya dijalankan saat volume krs_krs-db-data masih kosong.
  Bila sebelumnya Anda memakai krs-compose2 (tanpa tabel pengguna), hapus volume lama:
  `docker compose down -v` (MENGHAPUS semua data latihan).
- /sehat, /api/status, dan `curl.exe http://localhost:8080/` tetap terbuka tanpa login.
- /api/matkul, /api/krs, /cetak, dan /berkas wajib login. /cetak memakai metode POST.
