// Aplikasi web KRS contoh untuk modul Cloud Computing dengan Docker.
// Data mata kuliah, akun, dan KRS disimpan di PostgreSQL (paket "pg").
// Mahasiswa harus masuk (login) sebelum mengisi KRS. Sesi memakai cookie
// bertanda tangan (HMAC), sehingga tidak bergantung pada memori satu container.

const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { promisify } = require("util");
const { Pool } = require("pg");

const scrypt = promisify(crypto.scrypt);

// Ubah nilai ini menjadi "1.1" saat praktik pembaruan versi (Bab 4).
const VERSI = "1.0";

const PORT = process.env.PORT || 3000;
const DB_HOST = process.env.DB_HOST || "db";
const DB_PORT = process.env.DB_PORT || 5432;
const BERKAS = process.env.BERKAS_DIR || "/app/berkas";
const PUBLIK = path.join(__dirname, "public");
const WAKTU_MULAI = Date.now();

// Rahasia untuk menandatangani cookie sesi. Diisi dari .env lewat docker-compose.yml.
// Bila kosong, dibuat acak: aman, tetapi semua sesi putus setiap container dimulai ulang.
let SESSION_SECRET = process.env.SESSION_SECRET || "";
if (!SESSION_SECRET) {
  SESSION_SECRET = crypto.randomBytes(32).toString("hex");
  console.warn("PERINGATAN: SESSION_SECRET kosong, memakai rahasia acak sementara.");
}
const MASA_SESI_MS = 2 * 60 * 60 * 1000; // 2 jam

// Koneksi ke basis data. Alamatnya memakai NAMA layanan (db), bukan IP.
const pool = new Pool({
  host: DB_HOST,
  port: Number(DB_PORT),
  user: process.env.DB_USER || "krs",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "krs",
  max: 10,
  connectionTimeoutMillis: 2000,
});
pool.on("error", (err) => console.error("Galat koneksi basis data:", err.message));

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
};

// Galat yang pesannya boleh ditampilkan ke pengguna.
class GalatPermintaan extends Error {
  constructor(kode, pesan) {
    super(pesan);
    this.kode = kode;
  }
}

// ---------------------------------------------------------------------------
// Utilitas respons
// ---------------------------------------------------------------------------

function kirimJson(res, data, kode = 200) {
  res.statusCode = kode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(data));
}

function kirimTeks(res, teks, kode = 200) {
  res.statusCode = kode;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(teks);
}

function kirimStatik(res, nama) {
  const f = path.resolve(PUBLIK, nama);
  if (!f.startsWith(PUBLIK + path.sep) || !fs.existsSync(f)) {
    return kirimTeks(res, "Tidak ditemukan\n", 404);
  }
  res.setHeader("Content-Type", MIME[path.extname(f)] || "application/octet-stream");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(fs.readFileSync(f));
}

// Membaca isi permintaan berformat JSON (maksimal 10 KB).
function bacaJson(req) {
  return new Promise((selesai, gagal) => {
    if (!(req.headers["content-type"] || "").startsWith("application/json")) {
      req.resume();
      return gagal(new GalatPermintaan(415, "Content-Type harus application/json\n"));
    }
    const potongan = [];
    let ukuran = 0;
    let terlalu = false;
    req.on("data", (c) => {
      ukuran += c.length;
      if (ukuran > 10000) terlalu = true;
      else potongan.push(c);
    });
    req.on("end", () => {
      if (terlalu) return gagal(new GalatPermintaan(413, "Permintaan terlalu besar\n"));
      try {
        selesai(JSON.parse(Buffer.concat(potongan).toString() || "{}"));
      } catch {
        gagal(new GalatPermintaan(400, "JSON tidak valid\n"));
      }
    });
    req.on("error", gagal);
  });
}

// ---------------------------------------------------------------------------
// Basis data
// ---------------------------------------------------------------------------

// Memeriksa apakah basis data dapat dihubungi dan dapat menjawab query.
async function cekDb() {
  try {
    await pool.query("SELECT 1");
    return "terhubung";
  } catch {
    return "tidak terhubung";
  }
}

function daftarBerkas(nim) {
  if (!fs.existsSync(BERKAS)) return [];
  const milik = `KRS-${nim}.txt`;
  return fs.readdirSync(BERKAS).filter((n) => n === milik).sort();
}

// ---------------------------------------------------------------------------
// Autentikasi: hash sandi (scrypt) dan sesi (cookie bertanda tangan)
// ---------------------------------------------------------------------------

// Format hash tersimpan: scrypt$<garam heksadesimal>$<hash heksadesimal>
async function cocokSandi(sandi, tersimpan) {
  const [skema, garam, hash] = String(tersimpan || "").split("$");
  if (skema !== "scrypt" || !garam || !hash) return false;
  const harapan = Buffer.from(hash, "hex");
  const hasil = await scrypt(sandi, Buffer.from(garam, "hex"), harapan.length);
  return hasil.length === harapan.length && crypto.timingSafeEqual(hasil, harapan);
}

// Dipakai bila NIM tidak ada, agar waktu respons tidak membocorkan NIM yang terdaftar.
const HASH_PALSU = "scrypt$" + "00".repeat(16) + "$" + "00".repeat(64);

function tandatangan(data) {
  return crypto.createHmac("sha256", SESSION_SECRET).update(data).digest("base64url");
}

function buatToken(nim) {
  const isi = Buffer.from(JSON.stringify({ nim, exp: Date.now() + MASA_SESI_MS })).toString("base64url");
  return `${isi}.${tandatangan(isi)}`;
}

// Mengembalikan NIM bila token sah dan belum kedaluwarsa; selain itu null.
function bacaToken(token) {
  const [isi, ttd] = String(token || "").split(".");
  if (!isi || !ttd) return null;
  const a = Buffer.from(ttd);
  const b = Buffer.from(tandatangan(isi));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const d = JSON.parse(Buffer.from(isi, "base64url").toString());
    if (typeof d.nim === "string" && d.exp > Date.now()) return d.nim;
  } catch {
    /* token rusak */
  }
  return null;
}

function bacaCookie(req) {
  const hasil = {};
  for (const bagian of (req.headers.cookie || "").split(";")) {
    const i = bagian.indexOf("=");
    if (i > 0) hasil[bagian.slice(0, i).trim()] = bagian.slice(i + 1).trim();
  }
  return hasil;
}

function aturCookie(res, token, umurDetik) {
  res.setHeader("Set-Cookie", `sesi=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${umurDetik}`);
}

// Mengembalikan { nim, nama } pengguna yang sedang masuk, atau null.
async function penggunaSaatIni(req) {
  const nim = bacaToken(bacaCookie(req).sesi);
  if (!nim) return null;
  // Periksa ke basis data: akun yang sudah dihapus tidak boleh tetap dianggap masuk.
  const r = await pool.query("SELECT nim, nama FROM pengguna WHERE nim = $1", [nim]);
  return r.rows[0] || null;
}

// Membatasi tebakan sandi: maksimal 5 kegagalan per NIM dalam 1 menit (per container).
const GAGAL = new Map();
function terkunci(nim) {
  const g = GAGAL.get(nim);
  if (!g) return false;
  if (g.sampai < Date.now()) {
    GAGAL.delete(nim);
    return false;
  }
  return g.n >= 5;
}
function catatGagal(nim) {
  if (GAGAL.size > 5000) GAGAL.clear();
  const g = GAGAL.get(nim);
  if (!g || g.sampai < Date.now()) GAGAL.set(nim, { n: 1, sampai: Date.now() + 60000 });
  else g.n++;
}

// ---------------------------------------------------------------------------
// KRS
// ---------------------------------------------------------------------------

// Mengambil KRS seorang mahasiswa dari basis data.
async function ambilKrs(db, nim) {
  const r = await db.query(
    `SELECT m.kode, m.nama, m.sks, m.hari, m.mulai, m.selesai
       FROM krs k JOIN matkul m ON m.kode = k.kode_mk
      WHERE k.nim = $1
      ORDER BY m.kode`,
    [nim]
  );
  return r.rows;
}

// Menyimpan KRS: KRS lama mahasiswa diganti dengan pilihan baru.
// Semua langkah berada dalam satu transaksi: bila ada yang gagal, semuanya dibatalkan.
async function simpanKrs(nim, kodeList) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // 1) Hapus KRS lama dan kembalikan kuotanya.
    const lama = await client.query("DELETE FROM krs WHERE nim = $1 RETURNING kode_mk", [nim]);
    if (lama.rows.length > 0) {
      await client.query(
        "UPDATE matkul SET terisi = terisi - 1 WHERE kode = ANY($1)",
        [lama.rows.map((r) => r.kode_mk)]
      );
    }

    // 2) Tambahkan pilihan baru. Kuota diperiksa dan ditambah dalam satu perintah
    //    sehingga dua mahasiswa tidak dapat mengambil kursi terakhir bersamaan.
    for (const kode of [...new Set(kodeList)].sort()) {
      const naik = await client.query(
        "UPDATE matkul SET terisi = terisi + 1 WHERE kode = $1 AND terisi < kuota RETURNING nama",
        [kode]
      );
      if (naik.rowCount === 0) {
        const ada = await client.query("SELECT nama FROM matkul WHERE kode = $1", [kode]);
        if (ada.rowCount === 0) {
          throw new GalatPermintaan(400, "Kode mata kuliah tidak dikenal\n");
        }
        throw new GalatPermintaan(409, `Kuota ${kode} ${ada.rows[0].nama} sudah penuh\n`);
      }
      await client.query("INSERT INTO krs (nim, kode_mk) VALUES ($1, $2)", [nim, kode]);
    }

    const isi = await ambilKrs(client, nim);
    await client.query("COMMIT");
    return isi;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// ---------------------------------------------------------------------------
// Penanganan permintaan
// ---------------------------------------------------------------------------

async function layani(req, res) {
  const url = new URL(req.url, "http://x");
  const p = url.pathname;

  // --- Alamat publik (tanpa login) ---

  if (p === "/sehat") {
    return kirimTeks(res, "ok\n");
  }

  if (p === "/api/status") {
    return kirimJson(res, {
      versi: VERSI,
      hostname: os.hostname(),
      node: process.version,
      port: Number(PORT),
      aktifDetik: Math.round((Date.now() - WAKTU_MULAI) / 1000),
      db: { host: DB_HOST, port: Number(DB_PORT), status: await cekDb() },
    });
  }

  if (p === "/api/login") {
    if (req.method !== "POST") return kirimTeks(res, "Gunakan metode POST\n", 405);
    const b = await bacaJson(req);
    const nim = String(b.nim || "").trim();
    const sandi = typeof b.sandi === "string" ? b.sandi : "";
    const SALAH = "NIM atau kata sandi salah\n";

    if (!/^\d{7,12}$/.test(nim) || sandi.length === 0 || sandi.length > 200) {
      return kirimTeks(res, SALAH, 401);
    }
    if (terkunci(nim)) {
      return kirimTeks(res, "Terlalu banyak percobaan. Coba lagi satu menit lagi\n", 429);
    }

    const r = await pool.query("SELECT nim, nama, sandi_hash FROM pengguna WHERE nim = $1", [nim]);
    const akun = r.rows[0];
    const cocok = await cocokSandi(sandi, akun ? akun.sandi_hash : HASH_PALSU);
    if (!akun || !cocok) {
      catatGagal(nim);
      return kirimTeks(res, SALAH, 401);
    }

    GAGAL.delete(nim);
    aturCookie(res, buatToken(akun.nim), MASA_SESI_MS / 1000);
    return kirimJson(res, { nim: akun.nim, nama: akun.nama });
  }

  if (p === "/api/logout") {
    if (req.method !== "POST") return kirimTeks(res, "Gunakan metode POST\n", 405);
    aturCookie(res, "", 0);
    return kirimTeks(res, "Anda telah keluar\n");
  }

  if (p === "/") {
    // Browser mendapat halaman web; curl mendapat teks ringkas.
    if ((req.headers.accept || "").includes("text/html")) {
      return kirimStatik(res, "index.html");
    }
    const db = await cekDb();
    return kirimTeks(
      res,
      `Layanan KRS Universitas C (versi ${VERSI})\n` +
        `Dilayani oleh: ${os.hostname()}\n` +
        `Basis data ${DB_HOST}: ${db}\n`
    );
  }

  // --- Alamat yang wajib login ---

  const API_TERLINDUNGI = ["/api/saya", "/api/matkul", "/api/krs", "/cetak", "/berkas"];
  if (API_TERLINDUNGI.includes(p)) {
    const pengguna = await penggunaSaatIni(req);
    if (!pengguna) {
      return kirimTeks(res, "Silakan masuk terlebih dahulu\n", 401);
    }

    if (p === "/api/saya") {
      return kirimJson(res, pengguna);
    }

    if (p === "/api/matkul") {
      const r = await pool.query(
        "SELECT kode, nama, sks, hari, mulai, selesai, kuota, terisi FROM matkul ORDER BY kode"
      );
      return kirimJson(res, r.rows);
    }

    if (p === "/api/krs") {
      // NIM diambil dari sesi, bukan dari parameter, sehingga hanya KRS sendiri yang terbaca.
      return kirimJson(res, await ambilKrs(pool, pengguna.nim));
    }

    if (p === "/berkas") {
      return kirimTeks(res, daftarBerkas(pengguna.nim).join("\n") + "\n");
    }

    if (p === "/cetak") {
      if (req.method !== "POST") return kirimTeks(res, "Gunakan metode POST\n", 405);
      const b = await bacaJson(req);
      const kode = Array.isArray(b.matkul)
        ? b.matkul.filter((k) => typeof k === "string").slice(0, 20)
        : [];

      const dipilih = await simpanKrs(pengguna.nim, kode);

      let isi = `KRS ${pengguna.nim} ${pengguna.nama} dicetak\n`;
      if (dipilih.length > 0) {
        const total = dipilih.reduce((n, m) => n + m.sks, 0);
        isi += dipilih
          .map((m) => `${m.kode} ${m.nama} (${m.sks} SKS) ${m.hari} ${m.mulai}-${m.selesai}`)
          .join("\n");
        isi += `\nTotal: ${total} SKS\n`;
      }
      fs.mkdirSync(BERKAS, { recursive: true });
      const f = `${BERKAS}/KRS-${pengguna.nim}.txt`;
      fs.writeFileSync(f, isi);
      return kirimTeks(
        res,
        `Berkas tersimpan: ${f}\nKRS tersimpan di basis data (${dipilih.length} mata kuliah)\n`
      );
    }
  }

  // --- Berkas statis (halaman web) ---

  let nama;
  try {
    nama = decodeURIComponent(p.slice(1));
  } catch {
    return kirimTeks(res, "Permintaan tidak valid\n", 400);
  }
  return kirimStatik(res, nama);
}

const server = http.createServer((req, res) => {
  layani(req, res).catch((err) => {
    if (err instanceof GalatPermintaan) return kirimTeks(res, err.message, err.kode);
    console.error(err);
    kirimTeks(res, "Terjadi kesalahan pada server\n", 500);
  });
});

server.listen(PORT, () =>
  console.log(`krs-web aktif di port ${PORT}`));

// Berhenti rapi saat menerima SIGTERM
process.on("SIGTERM", () => {
  console.log("SIGTERM diterima, menutup...");
  server.close(() => pool.end().finally(() => process.exit(0)));
});
