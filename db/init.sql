-- Skema dan data awal basis data KRS.
-- Dijalankan otomatis oleh image postgres HANYA saat volume masih kosong
-- (pertama kali container db dibuat).

-- Akun contoh untuk latihan. Kata sandi disimpan sebagai hash scrypt, bukan teks asli.
-- Format: scrypt$<garam heksadesimal>$<hash heksadesimal>
CREATE TABLE pengguna (
  nim        VARCHAR(12)  PRIMARY KEY,
  nama       VARCHAR(100) NOT NULL,
  sandi_hash TEXT         NOT NULL
);

CREATE TABLE matkul (
  kode    VARCHAR(10)  PRIMARY KEY,
  nama    VARCHAR(100) NOT NULL,
  sks     SMALLINT     NOT NULL CHECK (sks > 0),
  hari    VARCHAR(10)  NOT NULL,
  mulai   VARCHAR(5)   NOT NULL,
  selesai VARCHAR(5)   NOT NULL,
  kuota   INTEGER      NOT NULL CHECK (kuota > 0),
  terisi  INTEGER      NOT NULL DEFAULT 0,
  CHECK (terisi >= 0 AND terisi <= kuota)
);

CREATE TABLE krs (
  nim          VARCHAR(12)  NOT NULL REFERENCES pengguna (nim),
  kode_mk      VARCHAR(10)  NOT NULL REFERENCES matkul (kode),
  dicetak_pada TIMESTAMPTZ  NOT NULL DEFAULT now(),
  PRIMARY KEY (nim, kode_mk)
);

INSERT INTO matkul (kode, nama, sks, hari, mulai, selesai, kuota, terisi) VALUES
  ('IF201', 'Pemrograman Web',          3, 'Senin',  '08:00', '10:30', 40, 32),
  ('IF202', 'Basis Data',               3, 'Selasa', '08:00', '10:30', 40, 40),
  ('IF203', 'Jaringan Komputer',        3, 'Senin',  '09:00', '11:30', 35, 28),
  ('IF204', 'Sistem Operasi',           3, 'Rabu',   '10:00', '12:30', 40, 37),
  ('IF205', 'Cloud Computing',          3, 'Kamis',  '08:00', '10:30', 30, 24),
  ('IF206', 'Rekayasa Perangkat Lunak', 3, 'Jumat',  '13:00', '15:30', 40, 19),
  ('IF207', 'Statistika',               2, 'Selasa', '13:00', '14:40', 50, 41),
  ('UM101', 'Bahasa Inggris',           2, 'Rabu',   '08:00', '09:40', 50, 30);

-- Kata sandi semua akun contoh: latihan123 (hanya untuk latihan, jangan dipakai di server asli)
INSERT INTO pengguna (nim, nama, sandi_hash) VALUES
  ('2201001', 'Andi Pratama', 'scrypt$051da9dfbdf3e0aca1477cc79708f0c4$fe4577890776ed3762ca9d77e1cb29911136b35fbcc719ff6e6ffee162bf88021d417b54fdbb60969ad31d6365b99d09f4fd4d6b64790ad873da97c6367e1942'),
  ('2201002', 'Siti Rahma', 'scrypt$05a5de76b4b7c652b5c5e7cf5a1b33e7$734fd6651362443553a99ba3ca90a1fa7704f81174b3aaab98b2a858485268747c13f46c7d8b66c593fa3a71403fba6f4e223edfc3cc213d88d059ef682924fb'),
  ('2201003', 'Budi Santoso', 'scrypt$4aefb302eaab529251cfa64c5ee573ad$161fb31bb8be121db53af80c47daa605322c6b8bbc6ebd68dea5edb0c2f9d29d05cf2fd8a87d609f313958185a89f67bc475f3abe309bfeb8a7d3448aefbcfb5'),
  ('2201004', 'Dewi Lestari', 'scrypt$e0d2eeffcc632cdd7737c7f5a28c8145$b71e7913c37747f7d86702f8210256934d8980191d43babcdb5f1fd8e957697cf378551bd41f6a254c1ccb961e9b30a350217e2df6c8657bfd7bccb20f28af8f');
