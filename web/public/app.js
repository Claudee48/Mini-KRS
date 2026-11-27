// Logika halaman KRS: masuk/keluar, memilih mata kuliah, memeriksa aturan, mencetak KRS,
// menampilkan jadwal mingguan, dan berpindah menu (sidebar) tanpa memuat ulang halaman.
const BATAS_SKS = 20;

let matkul = [];
const dipilih = new Set();

const $ = (id) => document.getElementById(id);

function menit(jam) {
  const [h, m] = jam.split(":").map(Number);
  return h * 60 + m;
}

function bentrok(a, b) {
  return a.hari === b.hari && menit(a.mulai) < menit(b.selesai) && menit(b.mulai) < menit(a.selesai);
}

function tampilPesan(teks, jenis = "warn") {
  const el = $("pesan");
  el.textContent = teks;
  el.className = "notice " + (teks ? jenis : "");
}

function totalSks() {
  return matkul.filter((m) => dipilih.has(m.kode)).reduce((n, m) => n + m.sks, 0);
}

function pilih(m) {
  if (dipilih.has(m.kode)) {
    dipilih.delete(m.kode);
    tampilPesan("");
  } else {
    const lawan = matkul.find((x) => dipilih.has(x.kode) && bentrok(x, m));
    if (lawan) {
      return tampilPesan(`${m.nama} bentrok jadwal dengan ${lawan.nama}.`);
    }
    if (totalSks() + m.sks > BATAS_SKS) {
      return tampilPesan(`Batas ${BATAS_SKS} SKS terlampaui.`);
    }
    dipilih.add(m.kode);
    tampilPesan("");
  }
  gambar();
}

function buatKartu(m) {
  const aktif = dipilih.has(m.kode);
  const penuh = m.terisi >= m.kuota && !aktif; // kursi milik sendiri tidak dianggap penuh
  const persen = Math.round((m.terisi / m.kuota) * 100);

  const kartu = document.createElement("article");
  kartu.className = "course" + (aktif ? " on" : "") + (penuh ? " full" : "");

  const kiri = document.createElement("div");
  kiri.innerHTML =
    `<div class="c-top"><span class="code"></span><span class="c-name"></span></div>` +
    `<div class="c-meta"><span class="m-sks"></span><span class="m-jadwal"></span></div>` +
    `<div class="c-quota"><div class="q-bar"><div class="q-fill"></div></div><span class="q-text"></span></div>`;
  kiri.querySelector(".code").textContent = m.kode;
  kiri.querySelector(".c-name").textContent = m.nama;
  kiri.querySelector(".m-sks").textContent = `${m.sks} SKS`;
  kiri.querySelector(".m-jadwal").textContent = `${m.hari}, ${m.mulai}–${m.selesai}`;
  const isi = kiri.querySelector(".q-fill");
  isi.style.width = persen + "%";
  isi.className = "q-fill" + (m.terisi >= m.kuota ? " max" : persen >= 85 ? " hi" : "");
  kiri.querySelector(".q-text").textContent = m.terisi >= m.kuota ? "Kuota penuh" : `${m.terisi}/${m.kuota} terisi`;

  const tombol = document.createElement("button");
  tombol.className = "pick";
  tombol.disabled = penuh;
  tombol.textContent = penuh ? "Penuh" : aktif ? "Dipilih ✓" : "Pilih";
  tombol.addEventListener("click", () => pilih(m));

  kartu.append(kiri, tombol);
  return kartu;
}

function gambar() {
  $("daftar").replaceChildren(...matkul.map(buatKartu));
  $("jumlah-matkul").textContent = `${matkul.length} mata kuliah`;

  const total = totalSks();
  $("total-sks").textContent = total;
  $("batas-sks").textContent = BATAS_SKS;
  $("bar").style.width = Math.min(100, (total / BATAS_SKS) * 100) + "%";

  const daftar = matkul.filter((m) => dipilih.has(m.kode));
  if (daftar.length === 0) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "Belum ada mata kuliah dipilih.";
    $("terpilih").replaceChildren(li);
  } else {
    $("terpilih").replaceChildren(
      ...daftar.map((m) => {
        const li = document.createElement("li");
        const a = document.createElement("span");
        const b = document.createElement("span");
        a.textContent = m.nama;
        b.textContent = `${m.sks} SKS`;
        li.append(a, b);
        return li;
      })
    );
  }
  const badge = $("nav-jumlah");
  badge.textContent = daftar.length;
  badge.hidden = daftar.length === 0;

  gambarJadwal(daftar);
  periksaTombol();
}

// Jadwal mingguan: kolom = hari, baris = jam, blok = mata kuliah terpilih.
const HARI = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat"];
const JAM_AWAL = 8;
const JAM_AKHIR = 16;
const TINGGI_JAM = 60; // piksel per jam, harus sama dengan --jam di CSS

function gambarJadwal(daftar) {
  const kosong = daftar.length === 0;
  $("jadwal-kosong").hidden = !kosong;
  $("jadwal-wrap").hidden = kosong;
  const total = daftar.reduce((n, m) => n + m.sks, 0);
  $("ket-jadwal").textContent = kosong
    ? "Jadwal mingguan dari mata kuliah yang Anda pilih."
    : `${daftar.length} mata kuliah, ${total} SKS.`;
  if (kosong) return;

  const tinggi = (JAM_AKHIR - JAM_AWAL) * TINGGI_JAM;
  const el = [];

  const kepala = document.createElement("div");
  kepala.className = "w-head first";
  kepala.textContent = "Jam";
  el.push(kepala);
  HARI.forEach((h) => {
    const d = document.createElement("div");
    d.className = "w-head";
    d.textContent = h;
    el.push(d);
  });

  const waktu = document.createElement("div");
  waktu.className = "w-times";
  waktu.style.height = tinggi + "px";
  for (let j = JAM_AWAL; j < JAM_AKHIR; j++) {
    const s = document.createElement("span");
    s.textContent = String(j).padStart(2, "0") + ":00";
    s.style.top = (j - JAM_AWAL) * TINGGI_JAM + "px";
    if (j === JAM_AWAL) s.style.transform = "none";
    waktu.append(s);
  }
  el.push(waktu);

  HARI.forEach((h) => {
    const kolom = document.createElement("div");
    kolom.className = "w-col";
    kolom.style.height = tinggi + "px";
    daftar.filter((m) => m.hari === h).forEach((m) => {
      const atas = ((menit(m.mulai) - JAM_AWAL * 60) / 60) * TINGGI_JAM;
      const tgg = ((menit(m.selesai) - menit(m.mulai)) / 60) * TINGGI_JAM;
      const b = document.createElement("div");
      b.className = "w-block";
      b.style.top = atas + 1 + "px";
      b.style.height = tgg - 2 + "px";
      const k = document.createElement("span");
      k.className = "kode";
      k.textContent = m.kode;
      const n = document.createElement("strong");
      n.textContent = m.nama;
      const t = document.createElement("span");
      t.textContent = `${m.mulai}–${m.selesai}`;
      b.append(k, n, t);
      kolom.append(b);
    });
    el.push(kolom);
  });

  $("minggu").style.setProperty("--jam", TINGGI_JAM + "px");
  $("minggu").replaceChildren(...el);
}

function periksaTombol() {
  $("cetak").disabled = dipilih.size === 0;
}

// Pembungkus fetch: bila sesi berakhir (401), kembali ke halaman masuk.
async function api(alamat, opsi) {
  const r = await fetch(alamat, opsi);
  if (r.status === 401 && alamat !== "/api/login") tampilkanLogin();
  return r;
}

async function cetak() {
  const hasil = $("hasil");
  try {
    const r = await api("/cetak", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ matkul: [...dipilih] }),
    });
    const teks = (await r.text()).trim();
    hasil.textContent = teks;
    hasil.className = "notice " + (r.ok ? "ok" : "bad");
    if (r.ok) {
      muatBerkas();
      await muatMatkul(); // perbarui kuota di daftar
      gambar();
    }
  } catch {
    hasil.textContent = "Server tidak dapat dihubungi.";
    hasil.className = "notice bad";
  }
}

function format(detik) {
  if (detik < 60) return `${detik} detik`;
  const m = Math.floor(detik / 60);
  if (m < 60) return `${m} menit`;
  return `${Math.floor(m / 60)} jam ${m % 60} menit`;
}

async function muatStatus() {
  try {
    const s = await (await fetch("/api/status")).json();
    $("versi").textContent = `versi ${s.versi}`;
    $("versi-status").textContent = s.versi;
    $("host").textContent = s.hostname;
    $("node").textContent = s.node;
    $("aktif").textContent = format(s.aktifDetik);
    const ok = s.db.status === "terhubung";
    $("db").textContent = `${s.db.host}: ${s.db.status}`;
    $("db").className = "badge " + (ok ? "ok" : "warn");
    $("catatan-db").textContent = ok
      ? ""
      : "Container basis data belum berjalan. Ini normal bila hanya container web yang dijalankan.";
  } catch {
    $("db").textContent = "server tidak menjawab";
    $("db").className = "badge warn";
  }
}

async function muatBerkas() {
  try {
    const r = await api("/berkas");
    if (!r.ok) return;
    const teks = await r.text();
    const nama = teks.split("\n").filter(Boolean);
    const isi = nama.length
      ? nama.map((n) => {
          const li = document.createElement("li");
          li.textContent = n;
          return li;
        })
      : (() => {
          const li = document.createElement("li");
          li.className = "empty";
          li.textContent = "Belum ada berkas.";
          return [li];
        })();
    $("berkas").replaceChildren(...isi);
  } catch {
    /* abaikan */
  }
}

// Berpindah menu lewat #hash (#isi-krs, #jadwal, #status).
const JUDUL = { "isi-krs": "Isi KRS", jadwal: "Jadwal Saya", status: "Status Layanan" };
let tampilAwal = true;

function tampilkanMenu() {
  const nama = location.hash.slice(1);
  const aktif = JUDUL[nama] ? nama : "isi-krs";
  Object.keys(JUDUL).forEach((k) => {
    $("view-" + k).hidden = k !== aktif;
  });
  document.querySelectorAll(".nav a").forEach((a) => {
    if (a.dataset.view === aktif) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  document.title = `${JUDUL[aktif]} · KRS Online · Universitas C`;
  if (!tampilAwal) {
    window.scrollTo(0, 0);
    document.querySelector("#view-" + aktif + " h1").focus({ preventScroll: true });
  }
  tampilAwal = false;
}

async function muatMatkul() {
  const r = await api("/api/matkul");
  if (r.ok) matkul = await r.json();
}

// KRS yang sudah tersimpan di basis data ditandai sebagai pilihan awal.
async function muatKrsTersimpan() {
  dipilih.clear();
  const r = await api("/api/krs");
  if (r.ok) (await r.json()).forEach((m) => dipilih.add(m.kode));
}

function tampilkanLogin() {
  $("app").hidden = true;
  $("view-login").hidden = false;
  $("login-sandi").value = "";
  document.title = "Masuk · KRS Online · Universitas C";
  $("login-nim").focus();
}

async function tampilkanAplikasi(pengguna) {
  $("view-login").hidden = true;
  $("app").hidden = false;
  $("user-nama").textContent = pengguna.nama;
  $("user-nim").textContent = pengguna.nim;
  $("who").textContent = `${pengguna.nama} (${pengguna.nim})`;
  $("hasil").textContent = "";
  $("hasil").className = "notice";
  tampilPesan("");
  await Promise.all([muatMatkul(), muatKrsTersimpan()]);
  gambar();
  muatBerkas();
  tampilkanMenu();
}

async function masuk(e) {
  e.preventDefault();
  const pesan = $("login-pesan");
  pesan.textContent = "";
  pesan.className = "notice";
  $("login-tombol").disabled = true;
  try {
    const r = await api("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nim: $("login-nim").value.trim(), sandi: $("login-sandi").value }),
    });
    if (!r.ok) {
      pesan.textContent = (await r.text()).trim();
      pesan.className = "notice bad";
      $("login-sandi").value = "";
      return;
    }
    await tampilkanAplikasi(await r.json());
  } catch {
    pesan.textContent = "Server tidak dapat dihubungi.";
    pesan.className = "notice bad";
  } finally {
    $("login-tombol").disabled = false;
  }
}

async function keluar() {
  await fetch("/api/logout", { method: "POST" });
  dipilih.clear();
  matkul = [];
  tampilkanLogin();
}

async function mulai() {
  window.addEventListener("hashchange", tampilkanMenu);
  $("form-login").addEventListener("submit", masuk);
  $("keluar").addEventListener("click", keluar);
  $("cetak").addEventListener("click", cetak);
  muatStatus();
  setInterval(muatStatus, 10000);

  try {
    const r = await fetch("/api/saya");
    if (r.ok) return tampilkanAplikasi(await r.json());
  } catch {
    /* server belum siap: tampilkan halaman masuk */
  }
  tampilkanLogin();
}

mulai();
