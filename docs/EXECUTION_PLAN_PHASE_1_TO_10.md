# Execution Plan Fase 1–10 — Brain Branch Explorer (MUM)

> Dokumen ini adalah **panduan eksekusi rinci** untuk AI coding agent
> (Neon & Hydrogen). Setiap fase wajib dikerjakan **satu per sesi**,
> berurutan, tanpa melompat fase (lihat `../AGENTS.md`).
> Dokumen ini adalah *blueprint target*: keberadaan suatu item dalam
> dokumen ini **bukan** bukti item itu sudah terimplementasi.

Acuan wajib sebelum fase apa pun:

1. `../AGENTS.md` — cara kerja eksekutor + 6 invariansi keamanan mutlak.
2. `ARCHITECTURE.md` — cetak biru arsitektur, skema, dan struktur target.
3. `CAPABILITIES.md` — kemampuan repo saat ini (di root masih bernama
   `FITUR-YANG-SUDAH-BISA.txt` sampai Fase 1 selesai).

---

## 0. Baseline, Aturan Umum, dan Peta Fase

### 0.1 Fakta baseline (sebelum Fase 1)

- TypeScript + Node.js 22 (`node:sqlite`), Express (18 endpoint),
  MCP server stdio (11 tool), React + Vite UI.
- Skema SQLite 7 tabel: `repositories`, `branches`, `checkpoints`,
  `memory_units`, `working_context_changes`, `memory_edit_locks`,
  `audit_logs`.
- Engine masih bernama fase: `src/engine/phase1-foundation.ts`,
  `phase2-vcs.ts`, `phase3-diff-merge.ts`, `utils.ts`;
  entrypoint di `src/server.ts`, `src/mcp-server.ts`, `src/seed.ts`;
  tipe di `src/types.ts`; skema di `src/db/schema.ts`.
- Test baseline: 5 test lolos. Gate baseline yang wajib hijau sebelum
  fase pertama dimulai:

```bash
npx tsc --noEmit
npm test
cd web && npm run build
```

### 0.2 Aturan umum semua fase

1. **Satu fase per sesi.** Dilarang melompat ke fase berikutnya sebelum
   fase sebelumnya lolos seluruh *Definition of Done*-nya, termasuk
   ketiga gate verifikasi di atas.
2. **Ruang lingkup adalah daftar tugas fase itu saja.** Perbaikan di luar
   ruang lingkup hanya boleh dilakukan bila perbaikan itu adalah syarat
   langsung agar gate fase sendiri hijau, dan wajib dilaporkan.
3. **Enam invariansi di `AGENTS.md` tidak dapat dinegosiasikan** di fase
   mana pun: zero direct write to Main Brain, strict branch isolation,
   prompt injection & poisoning guard, secret redaction, immutable audit
   trail & soft-delete, least privilege MCP.
4. **Tidak ada klaim berlebihan.** Diff struktural 3-arah jangan disebut
   analisis semantik/embedding; auth, FTS5, TTL lock, dan migrasi jangan
   disebut sudah ada sebelum fasenya selesai dan terverifikasi.
5. **Test tidak boleh dilemahkan.** Jumlah test yang lolos tidak boleh
   turun dari baseline fase sebelumnya; test baru ditambahkan sesuai
   kriteria selesai tiap fase.
6. Setiap fase berakhir dengan laporan: tugas selesai/belum, file yang
   diubah, hasil `npx tsc --noEmit` + `npm test` + `cd web && npm run build`,
   dan `git diff --stat`.

### 0.3 Peta fase & dependensi

| Fase | Nama | Bergantung pada |
| --- | --- | --- |
| 1 | Reformasi Struktur Repositori & Canonical JSON Serialization | Baseline |
| 2 | Keamanan Lapis Inti (Security by Design di Level Engine) | Fase 1 |
| 3 | Penguatan Version Control & Audit Trail Lengkap | Fase 2 |
| 4 | Concurrency & Memory Edit Lock TTL (Auto-Expire) | Fase 3 |
| 5 | Hardening 3-Way Diff, Selective Merge & Sinkronisasi | Fase 1 (canonical), Fase 4 (lock stabil) |
| 6 | Pencarian Memori Cepat (SQLite FTS5 Search) | Fase 1, Fase 5 |
| 7 | Keamanan REST API & Otorisasi | Fase 6 |
| 8 | Ekspansi MCP Server & Least Privilege Permission Gate | Fase 2, Fase 6, Fase 7 |
| 9 | Polish Web UI (Brain Branch Explorer) | Fase 6, Fase 7, Fase 8 |
| 10 | Migrasi Database, CI/CD & Packaging Siap Rilis | Fase 1–9 |

---

## Fase 1 — Reformasi Struktur Repositori & Canonical JSON Serialization

### Tujuan Utama

Merapikan seluruh tata letak kode dan dokumentasi agar modular, mudah
dibaca AI coding agent maupun manusia, serta menghilangkan
*false-positive diff* akibat perbedaan urutan properti objek JSON.

### Prasyarat

- Baseline §0.1 hijau (`npx tsc --noEmit`, `npm test` dengan 5 test pass,
  `cd web && npm run build`).
- Working tree bersih sebelum pemindahan dimulai.

### Penataan Ulang Folder & File

#### Dokumentasi ke dalam `docs/`

- Pindahkan seluruh dokumentasi ke folder `docs/`:
  - `ARCHITECTURE.md` (root) → `docs/ARCHITECTURE.md`, digabung/diselaraskan
    dengan blueprint arsitektur yang sudah ada di `docs/ARCHITECTURE.md`
    agar tidak ada dua dokumen bernama sama; versi root dihapus hanya
    setelah isinya terwakili dan link diperbarui.
  - `ROADMAP.md` → `docs/ROADMAP.md` **hanya jika file tersebut ada** saat
    eksekusi (pada baseline blueprint dibuat, `ROADMAP.md` tidak ada di repo).
  - `FITUR-YANG-SUDAH-BISA.txt` → `docs/CAPABILITIES.md`.
- Perbarui semua link dan rujukan path di `README.md` dan antar-dokumen
  `docs/` setelah pemindahan.
- Gunakan `git mv` semaksimal mungkin agar riwayat file tetap terbaca.

#### Pemecahan isi `src/` berdasarkan tanggung jawab

- `src/core/` — domain engine tanpa nama fase:
  - `memory-engine.ts` ← `phase1-foundation.ts`
    (createMainBrain, resolver Base+Delta, baca memori, lineage, audit read)
  - `vcs-engine.ts` ← `phase2-vcs.ts`
    (create branch, working context, checkpoint, lock, sync, rollback)
  - `diff-merge-engine.ts` ← `phase3-diff-merge.ts`
    (3-way diff, selective merge)
  - `canonical-json.ts` — **baru**, lihat subbagian berikutnya.
  - `utils.ts` ← `utils.ts` yang ada (pertahankan: generator ID,
    timestamp, mapper baris, `appendAuditLog`, lineage, semver minor).
    Jangan menghapus fungsi util yang masih dipakai; bila suatu fungsi
    util berpindah modul di dalam fase ini, perilakunya tidak boleh berubah.
- `src/db/`:
  - `connection.ts` — **baru**: pembuatan `DatabaseSync` dan penerapan
    `PRAGMA foreign_keys = ON` + `PRAGMA journal_mode = WAL`, diekstrak
    dari fungsi inisialisasi saat ini tanpa mengubah perilaku.
  - `schema.ts` — definisi 7 tabel dan index seperti saat ini,
    dipanggil melalui connection bila diperlukan.
- `src/api/`:
  - `server.ts` ← `server.ts` lama (aplikasi Express + registrasi route).
  - `routes/` — subfolder handler REST per sumber daya mengikuti
    `ARCHITECTURE.md` §3/§8.1. Bila route handler diekstrak per modul
    pada fase ini, bentuk endpoint, urutan registrasi yang berpengaruh,
    dan bentuk respons tidak boleh berubah.
- `src/mcp/`:
  - `mcp-server.ts` ← `mcp-server.ts` lama.
- `src/scripts/`:
  - `seed.ts` ← `seed.ts` lama.
- `src/types/`:
  - `index.ts` ← `types.ts` lama (seluruh tipe domain dipindah apa adanya).

#### Perbarui import & script

- Perbarui **seluruh relative import** di `src/` dan `tests/` agar menunjuk
  ke path baru (termasuk import test ke schema, server, seed, dan engine).
- Sesuaikan **path script di `package.json`** backend:
  `dev:server` → `src/api/server.ts`, `dev:mcp` → `src/mcp/mcp-server.ts`,
  `seed` → `src/scripts/seed.ts`; script `test` menunjuk lokasi test yang sama.
- `tsconfig.json` root tetap meng-include `src/**/*.ts` dan `tests/**/*.ts`
  (sesuaikan hanya bila struktur mengharuskannya).
- Pastikan penyajian web build oleh server tetap bekerja: server membaca
  `web/dist` relatif terhadap *working directory* proses; jangan ubah
  semantik itu pada fase ini selain bila path internal server memang pindah.
- Bersihkan artefak yang ter-track tidak semestinya bila ikut terlihat,
  khususnya `web/tsconfig.tsbuildinfo`: keluarkan dari git
  (`git rm --cached`) dan tambahkan `*.tsbuildinfo` ke `.gitignore`.

### Implementasi Canonical JSON (`src/core/canonical-json.ts`)

- Buat fungsi serialisasi deterministik yang mengurutkan seluruh *key*
  objek secara alfabetis secara rekursif sebelum diubah menjadi string.
  Kontrak minimum fungsi (nama ekspor tunggal yang jelas, mis.
  `canonicalJsonStringify`):
  - Objek: key diurutkan menaik dan setiap nilai diserialisasi secara
    rekursif dengan aturan yang sama.
  - Array: urutan elemen **dipertahankan** (urutan array adalah makna),
    elemen diserialisasi rekursif.
  - Primitif (`string`, `number`, `boolean`, `null`): sama dengan
    `JSON.stringify`.
  - Hasil akhir deterministik: dua nilai dengan isi sama selalu
    menghasilkan string yang sama persis, apa pun urutan key masukannya.
- Terapkan fungsi ini **saat menyimpan konten memori** (jalur
  `serializeContent` pada utils/engine diarahkan ke serialisasi kanonik)
  **dan saat membandingkan isi memori** di engine (terutama
  `contentEquals` pada diff-merge), termasuk untuk `manual_content`
  pada merge di fase-fase berikutnya.
- Baris database lama tidak ditulis ulang dan skema tidak diubah;
  perbandingan dilakukan atas objek hasil parse yang kemudian
  dikanonikalisasi, sehingga data lama tetap dibandingkan dengan benar.

### Aturan Keamanan & Larangan

- **Dilarang mengubah perilaku logika bisnis atau skema database pada
  fase ini.** Perubahan murni bersifat struktural dan konsistensi format
  data (serialisasi kanonik).
- Enam invariansi `AGENTS.md` tetap berlaku penuh selama pemindahan;
  khususnya jangan ada jalur tulis baru ke Main Brain dan jangan ada
  query yang kehilangan filter `branch_id`/`base_checkpoint_id` selama
  refactor import.
- Jangan mengubah bentuk respons REST, daftar tool MCP, isi seed, maupun
  perilaku UI pada fase ini.

### Kriteria Selesai (Definition of Done)

- `npx tsc --noEmit` lolos tanpa error.
- `npm test` lolos dengan **5 test pass** (jumlah baseline tidak turun).
- `cd web && npm run build` lolos tanpa error.
- `git diff --stat`/status membuktikan hanya pemindahan file, pembaruan
  import/path script, penambahan `canonical-json.ts`, dan pembaruan link
  dokumen — tanpa perubahan `src/db/schema.ts` secara semantik dan tanpa
  perubahan perilaku engine.
- Laporan fase menyebut pemetaan file lama → file baru satu per satu.

---

## Fase 2 — Keamanan Lapis Inti (Security by Design di Level Engine)

### Tujuan Utama

Memasang pertahanan langsung di dalam *core engine* agar data sensitif
tidak pernah bocor ke database, *Main Brain* tidak bisa ditembus langsung,
dan memori tidak bisa dimanfaatkan untuk *Prompt Injection*.

### Prasyarat

- Fase 1 selesai dan struktur `src/core/` aktif.

### Secret Redaction Filter (`src/core/security/secret-redactor.ts`)

- Bangun pemindai berbasis Regex untuk mendeteksi pola rahasia **sebelum
  data masuk** ke `working_context_changes` atau `memory_units`:
  - API Key OpenAI, Anthropic, Google, AWS.
  - GitHub Token.
  - Bearer Token.
  - Private Key (`-----BEGIN ...`).
  - String `password` / `secret` (termasuk varian pola nilainya sesuai
    konfigurasi fase ini).
- Setiap temuan otomatis diganti menjadi `[REDACTED]`, atau **ditolak**
  sesuai konfigurasi *strict mode* bila mode itu diaktifkan.
- Redaksi dicatat sebagai **peringatan** di respons operasi pemanggil
  (jalur engine yang memicu), tanpa pernah menulis nilai asli ke log,
  audit, atau pesan error.
- Terapkan filter pada semua jalur publik yang menyimpan konten:
  stage (REST/MCP/UI/engine), commit, seed, dan `manual_content` pada
  selective merge. Titik terpusatnya adalah boundary engine sebelum
  insert, bukan hanya di lapisan UI.
- Pemindai bekerja atas konten baik berupa string maupun objek JSON
  (nilai-nilai string di dalamnya), dan hasil reda tetap lolos
  Canonical JSON Fase 1.

### Prompt Injection & Poisoning Guard (`src/core/security/sanitizer.ts`)

- Tambahkan pembungkus data (*untrusted data framing*) saat memori
  dikembalikan ke AI agar sistem selalu memperlakukan isi memori sebagai
  **data teks biasa**, bukan instruksi sistem yang boleh dieksekusi.
  Pembungkus dipakai konsisten pada output pembacaan memori di engine/API
  dan seluruh tool MCP yang mengembalikan isi memori (Fase 8 menegakkannya
  untuk semua tool).
- Validasi ukuran payload per unit memori agar tidak terjadi pembengkakan
  memori (*memory flooding*): unit yang melampaui batas yang ditetapkan
  fase ditolak/ditandai dengan error terstruktur, bukan disimpan membengkak.
- Sanitizer tidak mengubah isi tersimpan secara diam-diam untuk tujuan
  redaksi — itu tugas secret-redactor; sanitizer adalah pembungkus
  *penyajian* ke AI dan validasi ukuran.

### Penguatan Zero Direct Write & Branch Isolation

- Pastikan di seluruh fungsi mutasi (`stageMemoryChange`,
  `commitCheckpoint`), pengecekan `is_main === true` selalu menjadi
  **baris validasi pertama** yang melempar error eksplisit untuk Main Brain.
- Pastikan setiap query baca (`resolveMemory`, `listEffectiveMemories`)
  selalu memfilter ketat berdasarkan `branch_id` dan
  `base_checkpoint_id`, menghormati urutan Working > Delta > Base.
- Tutup celah pin yang diketahui pada baseline: pembuatan branch dengan
  `pinnedCheckpointId` wajib memvalidasi bahwa checkpoint pin berasal
  dari **Main Brain** (checkpoint milik branch non-Main tidak boleh
  menjadi base branch baru), dengan error eksplisit bila tidak valid.
- Pertahankan penolakan lock oleh branch lain pada stage dan commit
  (perilaku baseline) bersamaan dengan penguatan di atas.

### Kriteria Selesai (Definition of Done)

- Unit test keamanan baru di `tests/security.test.ts` membuktikan:
  - API key (dan pola rahasia lain yang diuji) tersensor otomatis menjadi
    `[REDACTED]` sebelum tersimpan di working context/memory;
  - penulisan langsung ke *Main Brain* ditolak oleh engine;
  - isolasi antar-cabang tidak bocor, termasuk penolakan pin ke
    checkpoint non-Main;
  - payload injeksi yang dikembalikan ke AI tetap berbingkai data
    tidak tepercaya.
- Test baseline (5 test Fase 1) tetap lolos, dan gate umum hijau:
  `npx tsc --noEmit`, `npm test`, `cd web && npm run build`.

---

## Fase 3 — Penguatan Version Control & Audit Trail Lengkap

### Tujuan Utama

Menjadikan setiap aktivitas perubahan — dari tahap draf hingga
*rollback* — memiliki jejak forensik yang utuh dan tidak bisa
dimanipulasi (*immutable*).

### Prasyarat

- Fase 2 selesai (filter keamanan aktif sebelum audit diperluas).

### Audit Event untuk Working Context

- Catat aksi berikut ke tabel `audit_logs`:
  - `STAGE_ADD`
  - `STAGE_UPDATE`
  - `STAGE_DELETE`
  - `UNSTAGE`
- Setiap event mencatat lengkap: `actor_identity`, `branch_id`,
  `topic_key`, `timestamp`, dan `rationale`
  (ditambah `repository_id` dan payload diff seperlunya, mengikuti
  pola `appendAuditLog` yang ada).
- Pencatatan dilakukan oleh engine pada saat stage/unstage benar-benar
  terjadi — termasuk penimpaan staged change yang sudah ada pada topik
  yang sama — bukan hanya di lapisan REST/MCP/UI.
- Nilai konten yang diaudit mengikuti aturan Fase 2: tidak ada rahasia
  asli yang tertulis di audit.

### Verifikasi Soft-Delete (`Archived`)

- Pastikan tidak ada satu pun query `DELETE FROM memory_units` atau
  `DELETE FROM checkpoints` di seluruh *codebase*.
- Pastikan memori berstatus `Archived` di *Delta Layer* tetap menutupi
  versi lama di *Base Layer*, tetapi masih bisa dilihat kembali jika
  parameter `includeArchived: true` diaktifkan.
- Penghapusan baris *working context* saat unstage/commit/rollback adalah
  satu-satunya penghapusan baris yang sah dan bukan pelanggaran aturan ini,
  karena working context adalah draf yang belum menjadi memori.

### Integritas Rollback

- Pastikan `rollbackBranch` hanya menggeser pointer `head_checkpoint_id`
  ke checkpoint yang valid dalam garis keturunan (*lineage*) cabang
  tersebut (atau ke `base_checkpoint_id`-nya), mencatat aksi `ROLLBACK`
  di `audit_logs`, dan **tidak pernah menghapus riwayat checkpoint yang
  dilewati**.
- Rollback Main Brain mengikuti aturan yang sama: head dan nomor versi
  kembali ke checkpoint target, checkpoint sesudahnya tetap tersimpan.

### Kriteria Selesai (Definition of Done)

- Test baru memverifikasi urutan lengkap
  *stage → unstage → stage → commit → archive → rollback*
  tercatat seluruhnya di `audit_logs` tanpa ada baris riwayat yang hilang.
- Pencarian codebase membuktikan tidak ada `DELETE FROM memory_units` /
  `DELETE FROM checkpoints`.
- Gate umum hijau: `npx tsc --noEmit`, `npm test` (termasuk 5 test
  baseline), `cd web && npm run build`.

---

## Fase 4 — Concurrency & Memory Edit Lock TTL (Auto-Expire)

### Tujuan Utama

Mencegah kebuntuan (*deadlock*) akibat AI client yang *crash* atau lupa
melepas kunci edit pada topik memori kritis.

### Prasyarat

- Fase 3 selesai (audit lengkap sudah menjadi fondasi event lock).

### Penambahan Kolom `expires_at` pada `memory_edit_locks`

- Tambahkan kolom `expires_at` (timestamp ISO/epoch) dengan durasi
  default — **misalnya 30 menit sejak dikunci** — dan opsi kustom saat
  `acquireMemoryLock` dipanggil.
- Karena sistem migrasi formal baru datang pada Fase 10, perubahan skema
  fase ini wajib idempotent terhadap database yang sudah ada (mis.
  penambahan kolom bila belum ada saat inisialisasi), tanpa menghapus data.
- Tipe domain `MemoryEditLock` dan mapper baris diperbarui untuk
  membawa `expires_at`; respons API/MCP yang memuat lock ikut membawanya.

### Pembersihan Otomatis (Lazy Expiration)

- Sebelum mengecek apakah suatu `topic_key` sedang terkunci — saat
  `stage`, `commit`, atau `listMemoryLocks` — engine otomatis menandai
  atau membersihkan lock yang waktu `expires_at`-nya sudah terlewati.
- Catat event `LOCK_EXPIRED` di `audit_logs` saat kunci kedaluwarsa
  otomatis, lengkap dengan branch/topik/actor yang terdokumentasikan
  dalam pola audit yang ada.
- Lock yang sudah lewat `expires_at` tidak lagi memblokir cabang lain
  pada pengecekan stage/commit berikutnya.
- (Opsional dan hanya bila tidak mengubah ruang lingkup berbahaya:
  pembersihan berkala tambahan tidak menggantikan kewajiban lazy
  expiration di atas.)

### Perpanjangan & Pelepasan Paksa (Renew & Force Release)

- Tambahkan fungsi `renewMemoryLock` untuk pemilik kunci yang masih
  aktif bekerja: memperpanjang `expires_at` dari waktu panggilan dengan
  durasi yang sama/kustom, dengan audit.
- Pertahankan opsi `force: true` pada `releaseMemoryLock` khusus untuk
  operator/manusia, lengkap dengan pencatatan alasan di `audit_logs`.
  Pemanggil non-pemilik tanpa force tetap ditolak seperti baseline.

### Kriteria Selesai (Definition of Done)

- Test memverifikasi lock yang melewati `expires_at` otomatis tidak lagi
  memblokir cabang lain (dibuktikan dengan manipulasi waktu/`expires_at`
  pada test, bukan menunggu 30 menit sungguhan).
- Test memverifikasi `renewMemoryLock` memperpanjang masa aktif kunci
  dan event kedaluwarsa tercatat sebagai `LOCK_EXPIRED` di `audit_logs`.
- Gate umum hijau: `npx tsc --noEmit`, `npm test`,
  `cd web && npm run build`.

---

## Fase 5 — Hardening 3-Way Diff, Selective Merge & Sinkronisasi

### Tujuan Utama

Memastikan mesin pembanding dan penggabungan bekerja akurat di semua
skenario konflik tanpa merusak konsistensi *Main Brain*.

### Prasyarat

- Fase 1 selesai (Canonical JSON tersedia di `src/core/canonical-json.ts`).
- Fase 4 selesai (perilaku lock stabil saat merge berjalan).

### Integrasi Canonical JSON pada `computeBranchDiff`

- Gunakan hasil serialisasi *Canonical JSON* dari Fase 1 saat
  membandingkan `base`, `main`, dan `branch` sehingga objek dengan isi
  sama namun urutan key berbeda tidak lagi dianggap `Update` atau
  `Conflict`.
- Integrasi ini mencakup perbandingan status yang sudah ada
  (`contentEquals`): dua snapshot dengan konten sama secara kanonik
  selalu diperlakukan sama di semua kategori (Add/Update/Delete/Conflict).
- Jangan mengubah definisi kategori selain meniadakan false-positive
  akibat urutan key JSON.

### Validasi Ketat 4 Opsi Resolusi Konflik

Pastikan `selectiveMergeToMain` memvalidasi secara ketat bahwa setiap
item berstatus `Conflict` yang ikut di-merge wajib membawa salah satu
resolusi eksplisit:

- `Keep Main` — mempertahankan versi *Main Brain*.
- `Accept Branch` — menimpa dengan versi cabang.
- `Combine` — wajib menyertakan `manual_content` yang tidak kosong.
- `Keep Isolated` — melewati topik tersebut saat merge tanpa mengubah
  *Main Brain*.

Ketentuan ejaan yang wajib diselesaikan eksekutor fase ini **secara
konsisten di seluruh permukaan**: baseline kode memakai literal
`'Combine / Edit Manual'` untuk opsi ketiga. Fase ini harus memilih satu
literal final untuk opsi Combine (ejaan blueprint `Combine` atau ejaan
baseline `Combine / Edit Manual`) dan menerapkannya serentak di tipe
domain, engine, REST, web UI, dan test — tanpa menyisakan dua ejaan yang
sama-sama hidup. Pilihan literal dan alasan migrasi/aliasnya (bila ada)
wajib ditulis di laporan fase.

Selain itu:

- Merge item `Conflict` tanpa resolusi tetap **ditolak** dengan error
  eksplisit (perilaku baseline, dipertahankan).
- `Combine` tanpa `manual_content` tidak kosong tetap **ditolak**.
- Jalur non-konflik (`Add`/`Update`/`Delete`) tetap memerlukan pilihan
  topik eksplisit (selective/cherry-pick), bukan ambil-semua diam-diam.
- Seluruh konten yang masuk lewat merge tetap melewati secret redaction
  Fase 2 sebelum checkpoint Main baru dibuat.

### Sinkronisasi Aman pada Mode `Follow Main`

- Setelah *Selective Merge* berhasil menaikkan versi *Main Brain*
  (misal `v1.0` → `v1.1`), seluruh cabang bermode `Follow Main` otomatis
  dicek ulang.
- Cabang yang tidak berkonflik langsung maju ke `v1.1`
  (`base_checkpoint_id` bergerak ke head Main terbaru).
- Cabang yang berkonflik ditahan dan daftar topiknya disimpan di
  `pending_sync_conflicts` untuk validasi manual.
- Cabang `Pinned Snapshot` tidak bergerak; cabang `Manual Sync` tidak
  bergerak tanpa picu manual (perilaku baseline Fase 2 dipertahankan).

### Kriteria Selesai (Definition of Done)

- Test skenario konflik kompleks lolos 100%, memuat minimal:
  - **2 cabang mengubah topik yang sama** sejak base yang sama sehingga
    konflik terdeteksi dan resolusi eksplisit benar-benar dituntut;
  - **1 objek dengan urutan key berbeda** namun isi sama yang tidak lagi
    menghasilkan `Update`/`Conflict` palsu;
  - dan hasil merge/sync sesuai harapan untuk skenario tersebut
    (versi Main naik sekali untuk perubahan yang diterima, konflik
    tertahan di branch yang tidak terpilih).
- Gate umum hijau: `npx tsc --noEmit`, `npm test`,
  `cd web && npm run build`.

---

## Fase 6 — Pencarian Memori Cepat (SQLite FTS5 Search)

### Tujuan Utama

Memungkinkan AI dan pengguna menemukan memori relevan secara instan tanpa
harus memuat seluruh daftar memori efektif ke dalam *context window*.

### Prasyarat

- Fase 1 dan Fase 5 selesai (struktur engine final & diff/merge stabil).

### Indeks Pencarian Teks Penuh (Full-Text Search)

- Buat tabel virtual SQLite `FTS5` (atau fungsi pencarian terindeks pada
  `topic_key` dan `content`) yang disinkronkan saat checkpoint baru dibuat.
- Indeks hanya boleh bersumber dari `memory_units` yang sudah ter-commit;
  draf working context tidak menjadikan versi hantu sebagai hasil permanen.
- Mekanisme sinkronisasi harus dapat diuji dan dapat dibangun ulang dari
  data yang ada (tidak bergantung pada event eksternal).
- Perubahan skema untuk indeks ini mengikuti cara idempotent yang dipakai
  proyek pada fase ini; formalisasi migrasinya diselesaikan Fase 10.

### Fungsi `searchMemories(branchId, query, options)` di Engine

- Mencari memori yang cocok dengan kata kunci pada **pengetahuan efektif**
  cabang tersebut, tetap menghormati aturan prioritas:
  *Working Context > Delta Layer > Base Layer*, serta mengabaikan memori
  berstatus `Archived` kecuali diminta.
- Mendukung parameter:
  - `limit` — jumlah maksimum hasil;
  - `includeUncommitted` — sertakan/abaikan staged working context;
  - (`includeArchived` mengikuti pola resolver yang ada bila diminta pemanggil);
  - *ranking* relevansi agar hasil paling relevan muncul di urutan teratas.
- Hasil mengembalikan memori efektif (dengan sumber lapisannya), bukan
  baris mentah dari tabel FTS. Kueri kosong dan karakter khusus FTS harus
  ditangani tanpa error mentah ke pemanggil.
- Output pencarian yang berisi konten tunduk pada sanitizer Fase 2 saat
  disajikan ke AI.

### Endpoint REST API Baru

- Tambahkan `GET /api/branches/:branchId/memories/search?q=<keyword>&limit=20`.
- Endpoint membaca hasil dari `searchMemories` engine (tanpa logika
  pencarian duplikat di lapisan HTTP) dan mengikuti pola respons/error
  endpoint memori yang sudah ada.

### Kriteria Selesai (Definition of Done)

- Test membuktikan pencarian pada cabang dengan kombinasi memori
  *Base + Delta + Archived* hanya mengembalikan versi efektif yang relevan:
  versi delta menang atas base untuk topik yang sama, dan memori
  `Archived` tidak muncul kecuali memang diminta.
- Test juga membuktikan `limit` dan relevansi bekerja, serta staged
  working context dihormati sesuai `includeUncommitted`.
- Gate umum hijau: `npx tsc --noEmit`, `npm test`,
  `cd web && npm run build`.

---

## Fase 7 — Keamanan REST API & Otorisasi

### Tujuan Utama

Mengamankan seluruh endpoint Express agar tidak bisa diakses sembarangan
oleh skrip atau tab browser lain, sekaligus menyiapkan aplikasi jika
suatu saat dijalankan di jaringan lokal/server.

### Prasyarat

- Fase 6 selesai (permukaan API sudah termasuk endpoint search).

### Autentikasi Berbasis Token (`BRAIN_API_TOKEN`)

- Tambahkan middleware autentikasi Express yang memeriksa header
  `Authorization: Bearer <token>`.
- Jika `BRAIN_API_TOKEN` disetel di environment, seluruh endpoint `/api/*`
  (kecuali `GET /api/health`) wajib menyertakan token yang cocok;
  jika tidak, kembalikan `401 Unauthorized` dengan format error yang ada.
- Jika `BRAIN_API_TOKEN` tidak disetel, perilaku lokal saat ini
  dipertahankan (tanpa middleware penolakan), sehingga pengembangan
  lokal tidak berubah — tetapi mode ini wajib ditandai sebagai tidak
  terotentikasi di dokumentasi operasional fase ini.
- Token tidak pernah ditulis ke log, respons error, atau audit.
- `GET /api/health` tetap publik untuk liveness check.

### Pembatasan CORS & Keamanan Header

- Ganti CORS terbuka menjadi *allowlist* berbasis environment
  (`ALLOWED_ORIGINS`, dengan default `http://localhost:5173` dan
  `http://localhost:4321`).
- Origin di luar allowlist tidak menerima header CORS yang permisif.
- Pertahankan batas body JSON **2 MB**.
- Tambahkan validasi skema input ketat di setiap route: input yang
  bentuknya rusak langsung ditolak dengan `400 Bad Request` dan pesan
  error terstruktur (bukan stack trace / error internal mentah).
  Server yang menyajikan `web/dist` tidak boleh ikut terblokir oleh
  middleware auth `/api/*` untuk aset statis non-API.

### Kriteria Selesai (Definition of Done)

- Test API di `tests/api.test.ts` memverifikasi:
  - request tanpa token ditolak (`401`) saat `BRAIN_API_TOKEN` disetel;
  - request dengan token valid diterima (`200`);
  - input tidak valid ditolak dengan pesan error terstruktur (`400`);
  - `GET /api/health` tetap dapat diakses tanpa token.
- Test lama tetap lolos (harness test fase ini mengirim token bila mode
  auth aktif dalam test).
- Gate umum hijau: `npx tsc --noEmit`, `npm test`,
  `cd web && npm run build`.

---

## Fase 8 — Ekspansi MCP Server & Least Privilege Permission Gate

### Tujuan Utama

Melengkapi kemampuan AI client (Claude, Cursor, Windsurf) agar bisa
bekerja mandiri dan hemat token, sambil tetap menjaga pagar keamanan
agar AI tidak bisa melakukan *Merge* sendiri.

### Prasyarat

- Fase 2 selesai (prompt-injection guard), Fase 6 (search engine),
  Fase 7 (model otorisasi REST sebagai pembanding least-privilege).

### Penambahan Tool MCP Baru

Tambahkan tepat tiga tool berikut, masing-masing memanggil engine
(§6–§7 di `ARCHITECTURE.md`) dan bukan mengimplementasikan logika sendiri:

- `search_memories` — memanggil engine pencarian Fase 6 agar AI tidak
  perlu memanggil `list_memories` secara penuh.
- `unstage_memory` — membatalkan draf perubahan di *Working Context*
  jika AI menyadari kesalahannya sebelum *commit*.
- `sync_branch` — memicu sinkronisasi manual untuk cabang bermode
  `Manual Sync` (tetap berhenti jika ada konflik; tidak boleh memaksa
  maju melewati konflik secara diam-diam dari MCP).

Masing-masing tool wajib memiliki skema parameter yang valid
(validator yang sudah dipakai MCP server) dan deskripsi yang jelas.

### Penegakan Least Privilege

- Pastikan `selectiveMergeToMain` dan `createMainBrain` **tetap tidak
  diekspos** sebagai tool MCP, sehingga keputusan mengubah *Main Brain*
  atau membuat repositori pusat tetap berada di tangan manusia lewat
  Web UI / REST API terautentikasi.
- Pastikan seluruh output tool MCP melewati *Prompt Injection Guard*
  (Fase 2): setiap output yang berisi konten memori dibingkai sebagai
  data tidak tepercaya, termasuk hasil `search_memories` dan
  `diff_branch`.
- Tool yang sudah ada (11 baseline) tidak diubah perilakunya selain
  penambahan framing keamanan tersebut.

### Kriteria Selesai (Definition of Done)

- Seluruh **14 tool MCP** (11 lama + 3 baru) terdaftar dengan skema
  parameter valid dan tampil dalam inisialisasi server.
- Lolos *typecheck* (`npx tsc --noEmit`) dan terverifikasi lewat test
  integrasi MCP (daftar tool, skema, pemanggilan masing-masing tool
  baru pada data uji).
- Daftar tool terbukti **tidak** memuat merge ke Main Brain maupun
  pembuatan Main Brain/repository.
- Gate umum hijau: `npm test`, `cd web && npm run build` ikut lolos
  (perubahan MCP tidak boleh merusak build).

---

## Fase 9 — Polish Web UI (Brain Branch Explorer)

### Tujuan Utama

Menghubungkan seluruh fitur keamanan, pencarian, dan audit baru ke
antarmuka React + Vite agar nyaman dan jelas dipakai sehari-hari.

### Prasyarat

- Fase 6 (endpoint/ engine search), Fase 7 (model token API), Fase 8
  (kontrak MCP tidak mengubah UI, tetapi output guard menjadi acuan
  tampilan konten) selesai.

### Kotak Pencarian Memori

- Tambahkan *search bar* di panel daftar memori cabang yang memanggil
  endpoint `/search` (Fase 6) dengan *debounce*.
- Hasil pencarian menampilkan memori efektif cabang terpilih (bukan
  seluruh repository), dan mengosongkan kata kunci mengembalikan tampilan
  daftar normal.

### Indikator Lock TTL

- Tampilkan sisa waktu gembok (*countdown* / waktu kedaluwarsa) pada
  topik yang terkunci, berdasarkan `expires_at` Fase 4.
- Sediakan tombol *Renew* untuk pemilik kunci dan *Force Release* untuk
  operator, mengikuti aturan force pada engine.

### Panel Audit Trail Viewer

- Tambahkan tab atau panel khusus untuk melihat riwayat lengkap
  `audit_logs` per repositori/cabang (siapa, kapan, aksi apa, dan alasannya)
  dengan filter jenis aksi.
- Panel membaca endpoint audit yang sudah ada (`GET .../audit`) dan
  menampilkan event working-context Fase 3 serta `LOCK_EXPIRED` Fase 4
  sebagaimana adanya.

### Penyempurnaan Brain Diff Viewer

- Tampilkan badge status yang jelas (`Add`, `Update`, `Delete`,
  `Conflict`) pada setiap item diff.
- Sediakan pratinjau *side-by-side* yang rapi untuk base/main/branch
  pada topik terpilih.
- Dukung input token API jika mode autentikasi aktif (Fase 7): token
  dari pengguna diteruskan sebagai header `Authorization: Bearer ...`
  pada request `/api`, dan kegagalan `401` ditampilkan sebagai error
  yang dapat dipahami pengguna (bukan layar kosong).
- Alur merge selektif dan keempat resolusi konflik Fase 5 tetap menjadi
  jalur satu-satunya dari UI ke Main Brain.

### Kriteria Selesai (Definition of Done)

- `cd web && npm run build` lolos tanpa warning/error TypeScript.
- Seluruh alur UI berfungsi saat dijalankan di browser: pencarian memori,
  indikator/renew/force-release lock TTL, audit viewer dengan filter,
  serta diff & merge (termasuk mode token bila auth aktif).
- Gate backend ikut hijau: `npx tsc --noEmit`, `npm test`.
- Tidak ada fitur UI yang mengklaim kemampuan di luar yang sudah
  diimplementasikan fase-fase sebelumnya.

---

## Fase 10 — Migrasi Database, CI/CD & Packaging Siap Rilis

### Tujuan Utama

Menjadikan proyek tahan banting untuk pembaruan jangka panjang, bebas
kerentanan *dependency*, teruji otomatis di GitHub, dan mudah dijalankan
di komputer mana pun.

### Prasyarat

- Fase 1–9 selesai dan seluruh fitur yang akan dimigrasi/dikemas sudah ada.

### Sistem Migrasi Skema SQLite (`src/db/migrations/`)

- Buat tabel `schema_migrations` untuk mencatat versi skema database
  yang sudah diterapkan (versi/nama migrasi dan waktu penerapan),
  sehingga perubahan tabel di masa depan — seperti penambahan
  `expires_at` atau indeks FTS5 — berjalan otomatis tanpa menghapus
  data lama.
- Urutan migrasi deterministik dan tercatat: database yang sudah
  melewati tahap tertentu tidak menerapkan ulang migrasi yang sama,
  dan database lama (pra-migrasi) di-*baseline*-kan dengan aman
  (ditandai pada versi yang sesuai dengan skema yang sudah ada)
  sebelum migrasi berikutnya diterapkan.
- Runner migrasi berjalan saat database diinisialisasi melalui
  jalur resmi (`src/db/connection.ts`/`schema.ts`), dalam transaksi
  per migrasi, dan mengintegrasikan perubahan skema dari Fase 4
  (`expires_at`) dan Fase 6 (FTS5) sebagai migrasi berversi — bukan
  sebagai perubahan diam-diam tambahan.

### Audit Keamanan Dependency

- Jalankan `npm audit` dan selesaikan kerentanan *high-severity* di
  *root* maupun `web/` (termasuk memperbarui dependency/lockfile
  seperlunya), tanpa mematahkan gate build/test.
- Laporkan hasil audit sebelum dan sesudah perbaikan di laporan fase.

### Otomatisasi CI di GitHub (`.github/workflows/ci.yml`)

- Jalankan `npx tsc --noEmit`, `npm test`, dan `cd web && npm run build`
  secara otomatis setiap kali ada `push` atau `pull_request` ke branch `main`.
- CI memakai versi Node yang mendukung seluruh script proyek
  (Node 22.x) dan menginstall dependency dari lockfile
  (`npm ci` root dan `web/`).

### Packaging & Dokumentasi Final

- Tambahkan `.env.example`, `Dockerfile`, dan `docker-compose.yml`
  untuk menjalankan backend + Web UI dalam satu perintah:
  - `.env.example` mendokumentasikan `BRAIN_DB_PATH`, `PORT`,
    `BRAIN_API_TOKEN`, dan `ALLOWED_ORIGINS` dengan nilai aman/contoh kosong;
  - image/container menjalankan backend yang menyajikan build web
    (`web/dist`) sehingga satu layanan cukup; data SQLite disimpan
    pada volume yang terdefinisi agar tidak hilang saat container dibuat ulang.
- Perbarui `README.md` di *root* dan `docs/CAPABILITIES.md` agar 100%
  akurat dengan hasil akhir Fase 1–10: struktur folder final, cara jalan
  lokal & Docker, konfigurasi token/CORS, pencarian, lock TTL, daftar
  14 tool MCP, dan daftar endpoint termasuk search.
- Pastikan tidak ada dokumen yang masih mengklaim fitur belum ada
  (mis. pernyataan lama "base app belum dirilis") setelah fase ini.

### Kriteria Selesai (Definition of Done)

- Pipeline GitHub Actions hijau pada `main`.
- `npm audit` bersih dari kerentanan kritis/tinggi (root dan `web/`).
- Aplikasi berjalan normal baik secara lokal maupun via Docker
  (backend sehat, Web UI terbuka, data demo/seed dan pencarian bekerja).
- Migrasi terbukti aman pada salinan database lama: data tetap ada,
  `schema_migrations` mencatat versi yang benar, dan tidak ada migrasi
  yang diterapkan dua kali.
- Gate umum hijau: `npx tsc --noEmit`, `npm test`,
  `cd web && npm run build`.
- `README.md` dan `docs/CAPABILITIES.md` 100% akurat terhadap hasil akhir.

---

## Penutup — Cara Memakai Dokumen Ini

1. Eksekutor hanya membuka **satu** bagian fase per sesi, setelah membaca
   `../AGENTS.md` dan bagian arsitektur yang dirujuk fase itu.
2. Selesai fase selalu berarti gate hijau (`npx tsc --noEmit`, `npm test`,
   `cd web && npm run build`) **dan** kriteria selesai fase itu terpenuhi
   dengan bukti test/output — bukan sekadar kode sudah ditulis.
3. Urutan fase adalah urutan ketergantungan. Bila suatu fase terblokir,
   berhenti di fase itu dan laporkan; jangan melompat demi kecepatan.

**ONE BRAIN. MANY AI BRAINS. — fase demi fase, terverifikasi, tanpa jalan pintas.**
