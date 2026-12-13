# Arsitektur — Brain Branch Explorer (More-Unified-Memory_AI / MUM)

> **Tagline:** ONE BRAIN. MANY AI BRAINS.
> **Kategori:** Version Control System (VCS) untuk evolusi pengetahuan & memori AI.
> **Metafora inti:** Git/Plastic SCM + GitKraken diterapkan pada memori semantik AI.
> **Status dokumen:** Cetak biru target Fase 1–10. Bagian "Kondisi saat ini"
> adalah fakta repo pada commit aplikasi `b4655ff`; bagian "Target" adalah
> keadaan setelah fase terkait di `EXECUTION_PLAN_PHASE_1_TO_10.md` selesai.
> Jangan membaca target seolah-olah sudah terimplementasi.

Dokumen pendamping:

- `../AGENTS.md` — kontrak eksekusi AI agent (6 invariansi keamanan mutlak).
- `EXECUTION_PLAN_PHASE_1_TO_10.md` — urutan pekerjaan rinci per fase.
- `CAPABILITIES.md` — ringkasan kemampuan yang sudah bisa dilakukan
  (hasil Fase 1; sebelum itu isinya adalah `FITUR-YANG-SUDAH-BISA.txt`).

---

## 1. Paradigma & Filosofi Inti

Produk berevolusi dari ide awal "Unified AI Memory App" (banyak AI membaca
satu memori bersama secara statis) menjadi **Version Control System untuk
memori AI**:

| Aspek | Konsep lama: Unified AI Memory | Konsep sekarang: Brain Branch Explorer |
| --- | --- | --- |
| Cara kerja | Berbagai AI membaca satu sumber memori bersama secara statis | Setiap AI memiliki **cabang pengetahuannya sendiri**, berevolusi lokal, lalu menggabungkannya kembali secara selektif |
| Peran AI | Konsumen/pengguna memori | Kontributor aktif terhadap perkembangan memori |
| Sumber kebenaran | Satu database bersama | **Main Brain** yang terproteksi; perubahan hanya masuk lewat review + merge |

Prinsip arsitekturnya: kecepatan penerapan metafora SCM (branch, checkpoint,
diff, merge, rollback) ke domain kognisi AI, dengan fondasi data yang
terstandar lebih dulu sebelum UI visual menjadi fokus.

---

## 2. Kondisi Repo Saat Ini (Baseline Faktual)

Fakta yang sudah berjalan pada baseline (bukan target):

| Komponen | Kondisi saat ini |
| --- | --- |
| Backend | TypeScript + Node.js 22, script dijalankan dengan `--experimental-strip-types`; database `node:sqlite` (`DatabaseSync`, sinkron) |
| Skema | SQLite 7 tabel dengan foreign key ON dan WAL: `repositories`, `branches`, `checkpoints`, `memory_units`, `working_context_changes`, `memory_edit_locks`, `audit_logs` |
| Engine | `src/engine/phase1-foundation.ts` (Main Brain + resolver Base/Delta), `phase2-vcs.ts` (working context, checkpoint, lock, sync, rollback), `phase3-diff-merge.ts` (3-way diff + selective merge), `utils.ts` (ID, timestamp, serialisasi konten saat ini, mapper baris, audit append, lineage, semver) |
| Tipe domain | `src/types.ts` (unit memori atomik, branch, checkpoint, working change, lock, audit, diff, merge result) |
| REST API | Express, 18 endpoint (daftar di §8.1), body JSON maks. 2 MB, CORS terbuka, **belum ada autentikasi** |
| MCP server | Stdio, 11 tool (daftar di §8.2); merge dan create-Main-Brain sengaja tidak diekspos |
| Seed | Demo "Project Nebula" idempotent (dipanggil `src/seed.ts`, juga otomatis oleh server/MCP saat database kosong) |
| Web UI | React + Vite: BranchGraph, DiffViewerModal, form stage/commit, create branch, merge, rollback, lock, sync mode |
| Test | 5 test lolos: 4 engine + 1 integrasi API |
| Konfigurasi | `BRAIN_DB_PATH` (default `brain.db`), `PORT` (default `4321`) |

Batasan baseline yang blueprint ini akui secara eksplisit:

- "Semantic diff" yang ada adalah **diff struktural 3-arah per
  `topic_key`** dengan perbandingan isi persis — bukan analisis makna.
- Belum ada secret redaction, prompt-injection guard, auth, TTL lock,
  pencarian teks, migrasi skema, CI, maupun Docker. Semuanya adalah
  target Fase 2, 4, 6, 7, dan 10 — bukan fitur yang sudah ada.
- `createAIVariant` menerima `pinnedCheckpointId` tanpa validasi bahwa
  checkpoint tersebut milik Main Brain; pengetatan ini ditugaskan ke Fase 2.

---

## 3. Target Struktur Folder Repo

Struktur berikut adalah **keadaan target setelah Fase 1** (ditambah
penambahan bertahap yang ditandai per fase). Fase 1 bersifat murni
struktural: tidak mengubah perilaku bisnis maupun skema database.

```text
.
├── AGENTS.md                       # kontrak eksekutor AI (Neon & Hydrogen)
├── README.md                       # gambaran publik repo (dimutakhirkan Fase 10)
├── LICENSE                         # MIT
├── .env.example                    # Fase 10
├── Dockerfile                      # Fase 10
├── docker-compose.yml              # Fase 10
├── package.json                    # backend: express, MCP SDK, zod, typescript
├── package-lock.json
├── tsconfig.json                   # strict, include src/** dan tests/**
├── docs/
│   ├── ARCHITECTURE.md             # dokumen ini
│   ├── EXECUTION_PLAN_PHASE_1_TO_10.md
│   └── CAPABILITIES.md             # dari FITUR-YANG-SUDAH-BISA.txt (Fase 1)
├── src/
│   ├── core/                       # domain engine, tanpa nama fase
│   │   ├── memory-engine.ts        # dulu phase1-foundation.ts: Main Brain, resolver
│   │   ├── vcs-engine.ts           # dulu phase2-vcs.ts: working context, checkpoint,
│   │   │                           #      lock, sync, rollback
│   │   ├── diff-merge-engine.ts    # dulu phase3-diff-merge.ts: 3-way diff + merge
│   │   ├── canonical-json.ts       # Fase 1: serialisasi JSON deterministik
│   │   ├── utils.ts                # ID, timestamp, mapper, audit append, lineage, semver
│   │   └── security/               # Fase 2
│   │       ├── secret-redactor.ts  # deteksi & sensor rahasia -> [REDACTED]
│   │       └── sanitizer.ts        # untrusted-data framing + validasi ukuran payload
│   ├── db/
│   │   ├── connection.ts           # pembuatan DatabaseSync + PRAGMA (FK, WAL)
│   │   ├── schema.ts               # definisi tabel & index (7 tabel saat ini)
│   │   └── migrations/             # Fase 10: runner + migrasi berversi
│   │       └── (urutan migrasi, mis. tambah expires_at, FTS5)
│   ├── api/
│   │   ├── server.ts               # aplikasi Express (dulu src/server.ts)
│   │   └── routes/                 # handler REST per sumber daya
│   │       ├── repositories.ts
│   │       ├── branches.ts
│   │       ├── memories.ts         # + route search Fase 6
│   │       ├── checkpoints.ts
│   │       ├── diff-merge.ts
│   │       ├── locks.ts
│   │       └── audit.ts
│   ├── mcp/
│   │   └── mcp-server.ts           # dulu src/mcp-server.ts (11 tool -> 14 tool Fase 8)
│   ├── scripts/
│   │   └── seed.ts                 # dulu src/seed.ts
│   └── types/
│       └── index.ts                # dulu src/types.ts (seluruh tipe domain)
├── tests/
│   ├── engine.test.ts              # test engine Phase 1-3 (+ test fase lanjutan)
│   ├── api.test.ts                 # test REST API (+ auth Fase 7)
│   └── security.test.ts            # Fase 2: redaction, tolak tulis Main, isolasi
├── web/                            # React + Vite (tidak dipindah di Fase 1)
│   ├── index.html
│   ├── vite.config.ts              # dev port 5173, proxy /api -> 127.0.0.1:4321
│   ├── tsconfig.json
│   ├── package.json
│   └── src/
│       ├── main.tsx
│       ├── App.tsx
│       ├── api.ts                  # client REST relatif terhadap /api
│       ├── types.ts
│       ├── styles.css
│       └── components/
│           ├── BranchGraph.tsx
│           └── DiffViewerModal.tsx
└── .github/
    └── workflows/
        └── ci.yml                  # Fase 10: tsc + test + web build
```

Ketentuan struktur:

1. `src/core/` hanya berisi logika domain murni atas `DatabaseSync`;
   tidak mengimpor Express/MCP/React.
2. `src/api/` hanya berisi transport HTTP; seluruh mutasi dan query wajib
   melewati fungsi engine di `src/core/`.
3. `src/mcp/` hanya berisi definisi tool dan adaptor ke engine; tidak
   boleh memanggil SQL mentah untuk memori.
4. `src/db/connection.ts` memisahkan *cara membuka* database dari
   *isi* skema di `schema.ts`, tanpa mengubah perilaku (Fase 1).
5. `src/scripts/` berisi program sekali jalan (`seed`); entrypoint
   server/MCP yang berumur panjang tinggal di pasangan foldernya
   (`src/api/server.ts`, `src/mcp/mcp-server.ts`).
6. Script di `package.json` backend diperbarui ke path baru
   (`dev:server`, `dev:mcp`, `seed`, `test`) pada Fase 1.
7. `web/tsconfig.tsbuildinfo` adalah artefak build dan tidak boleh
   ter-track; `.gitignore` menutup `*.tsbuildinfo` pada pembersihan Fase 1.

Selama transisi Fase 1, file lama di root (`ARCHITECTURE.md` versi ringkas
dan `FITUR-YANG-SUDAH-BISA.txt`) dipindahkan ke `docs/` (dan yang terakhir
diganti nama menjadi `CAPABILITIES.md`) dengan `git mv` agar riwayat tetap
terbaca. `ROADMAP.md` hanya dipindahkan **jika ada** saat eksekusi Fase 1;
pada baseline file tersebut tidak ada di repo.

---

## 4. Pemetaan Konsep SCM ke AI Memory

| Konsep SCM | Padanan di Brain Branch Explorer | Peran / implementasi saat ini |
| --- | --- | --- |
| Repository | **Main Brain** | Satu `MainBrain` (`repositories`) = pusat fakta utama terproteksi (`is_main`), sumber kebenaran tunggal |
| Workspace | **AI Working Context** | `working_context_changes`: perubahan staged yang belum commit, milik satu branch |
| Branch | **AI Variant** | Baris `branches` dengan `base_checkpoint_id` + `head_checkpoint_id` + `sync_mode` |
| Changeset | **Memory Checkpoint** | Baris `checkpoints` immutable: kumpulan mutasi + actor, rationale, source origin |
| Lock | **Memory Edit Lock** | `memory_edit_locks`: satu kunci aktif per (`repository_id`, `topic_key`) |
| Merge | **Selective Merge** | `selectiveMergeToMain`: cherry-pick per topik dari branch ke Main Brain, menaikkan versi Main |
| Branch Explorer | **Brain Branch Explorer** | Web UI `BranchGraph`: peta visual branch, checkpoint, dan lineage |
| Diff tool | **Brain Diff Viewer** | `computeBranchDiff` + modal `DiffViewerModal`: kategori Add/Update/Delete/Conflict |

Aturan SCM proyek yang dipertahankan: satu produk besar = satu repository;
produk dengan siklus hidup berbeda = repository terpisah; pemisahan
berdasarkan produk, bukan divisi kerja. Aset binary yang tidak bisa
di-merge otomatis dianalogikan dengan topik memori kritis yang wajib
dilindungi Memory Edit Lock.

---

## 5. Model Domain & Skema Data

### 5.1 Unit memori atomik

Setiap potongan pengetahuan adalah objek terstruktur — bukan teks panjang
bebas — yang berversi:

| Field | Keterangan |
| --- | --- |
| `memory_id` | Identitas permanen suatu topik antar versi (UUID) |
| `version_id` | Identitas satu snapshot versi (UUID); baris baru setiap perubahan |
| `parent_version_id` | Versi pendahulu yang digantikan (null untuk versi pertama) |
| `topic_key` | Kunci/subjek fakta, mis. `rendering_pipeline`, `combat_architecture` |
| `content` | Isi pengetahuan: `string` atau objek JSON (`Record<string, unknown>`) |
| `status` | `Active` / `Modified` / `Archived` (soft-delete) |
| `branch_id`, `checkpoint_id` | Branch pembuat dan checkpoint yang merekam versi ini |
| `actor_identity`, `created_at`, `origin_metadata` | Siapa, kapan, dan dari mana versi ini berasal |

Konten sengaja tidak diskemakan kaku per topik; konsistensi dijaga oleh
serialisasi kanonik (§6.3) dan oleh aturan invariant, bukan oleh tipe
per-topik.

### 5.2 Tujuh tabel SQLite

| Tabel | Isi utama | Catatan integritas |
| --- | --- | --- |
| `repositories` | Main Brain: `name`, `description`, `current_version`, `head_checkpoint_id` | `current_version` mis. `v1.0`; hanya merge yang menaikkannya |
| `branches` | AI Variant: `repository_id`, `name`, `role_description`, `is_main`, `base_checkpoint_id`, `head_checkpoint_id`, `sync_mode`, `status`, `pending_sync_conflicts` | `UNIQUE(repository_id, name)`; FK ke repository; `sync_mode` ∈ Follow Main/Pinned Snapshot/Manual Sync |
| `checkpoints` | Changeset: `branch_id`, `parent_checkpoint_id`, `version_label`, `actor_identity`, `commit_rationale`, `source_origin`, `diff_payload` (JSON) | Baris tidak pernah diubah/dihapus engine; lineage dibentuk oleh `parent_checkpoint_id` |
| `memory_units` | Snapshot versi memori (§5.1) | `version_id` PK; FK ke repository, branch, checkpoint; index `(branch_id, topic_key)` dan `(checkpoint_id)` |
| `working_context_changes` | Draf staged: `branch_id`, `memory_id` (nullable), `topic_key`, `proposed_content`, `operation` (Add/Update/Delete), `actor_identity`, `rationale` | `UNIQUE(branch_id, topic_key)` — satu draf per topik per branch; dapat di-upsert dan di-unstage |
| `memory_edit_locks` | Kunci aktif: `repository_id`, `topic_key`, `locked_by_branch_id`, `locked_by_actor`, `reason` | `UNIQUE(repository_id, topic_key)`; kolom `expires_at` ditambahkan Fase 4 |
| `audit_logs` | Jejak forensik: `repository_id`, `branch_id`, `checkpoint_id`, `action_type`, `actor_identity`, `source_origin`, `rationale`, `diff_payload`, `created_at` | Engine hanya INSERT; tidak ada jalur update/delete |

Database dibuka dengan `PRAGMA foreign_keys = ON` dan
`PRAGMA journal_mode = WAL`. Pada baseline migrasi belum ada (hanya
`CREATE TABLE IF NOT EXISTS`); sistem migrasi berversi adalah target Fase 10.

### 5.3 Checkpoint & lineage

- Checkpoint pertama Main Brain selalu `v1.0`.
- Checkpoint branch berlabel `<nama-branch>-cp.<seq>` dengan parent =
  head branch sebelumnya; checkpoint Main hasil merge berlabel versi
  minor berikutnya (mis. `v1.1`) dengan parent = head Main sebelumnya.
- `getCheckpointLineage` menelusuri `parent_checkpoint_id` dari head
  *newest-first*, berhenti pada checkpoint branch lain bila dibatasi
  (`restrictToBranchId`), dan berhenti aman bila menemukan siklus
  (visited-set) atau checkpoint hilang.
- Rollback tidak menghapus checkpoint yang dilewati; ia hanya menggeser
  `head_checkpoint_id` branch (dan untuk Main Brain, juga
  `current_version`) ke checkpoint yang valid di lineage-nya, lalu
  mencatat aksi rollback di audit.

---

## 6. Pewarisan Referensi & Resolusi Baca

### 6.1 Base Layer + Delta Layer + Working Context

Saat branch dibuat, branch **tidak menyalin** memori induk. Ia hanya
menyimpan:

- **Base Layer (read-only):** pointer `base_checkpoint_id` ke snapshot
  Main Brain.
- **Delta Layer (read/write):** baris `memory_units` milik branch itu
  sendiri pada checkpoint-checkpoint cabang sampai `head_checkpoint_id`.
- **Working Context:** draf staged di `working_context_changes` yang
  belum menjadi checkpoint.

Resolusi baca (`resolveMemory`, `listEffectiveMemories`) selalu berurutan:

1. **Working Context** — bila ada staged change untuk topik itu dan
   `includeUncommitted` aktif (default), staged menang.
2. **Delta Layer** — bila branch memiliki versi (termasuk `Archived`).
   Versi delta `Archived` **menutupi** base: topik dibaca sebagai tidak
   ada, kecuali `includeArchived: true`.
3. **Base Layer** — snapshot pada `base_checkpoint_id`; untuk Main Brain
   sendiri, base adalah head checkpoint-nya.

Efeknya: memori tetap ringan (tidak ada duplikasi), terisolasi, dan
suatu branch dapat memiliki fakta yang bertentangan dengan Main Brain
secara paralel (mis. Main: Unity URP, cabang eksperimen: Unity HDRP)
tanpa saling merusak.

### 6.2 Sinkronisasi base pointer

- `Follow Main`: setelah merge menaikkan Main Brain, engine menguji
  cabang Follow Main; yang tidak berkonflik dimajukan `base_checkpoint_id`-nya,
  yang berkonflik ditahan dan topiknya disimpan di `pending_sync_conflicts`.
- `Pinned Snapshot`: base tidak pernah maju otomatis/manual.
- `Manual Sync`: base hanya maju bila `syncBranchWithMain` dipicu manual;
  konflik tetap menahan sinkronisasi kecuali dipaksa secara eksplisit
  lewat parameter API.

### 6.3 Canonical JSON Serialization (target Fase 1)

Untuk menghilangkan *false-positive* diff akibat urutan properti objek,
seluruh penyimpanan dan perbandingan konten memakai satu serialisasi
deterministik di `src/core/canonical-json.ts`:

- Key objek diurutkan menaik secara rekursif pada semua kedalaman.
- Array mempertahankan urutan elemennya (urutan array adalah makna).
- Nilai primitif diserialisasi dengan aturan `JSON.stringify` standar;
  hasil akhir tanpa whitespace bebas.
- Fungsi ini dipakai saat menyimpan `content` memori **dan** saat
  membandingkan isi pada `contentEquals`/`computeBranchDiff`, termasuk
  `manual_content` pada merge.
- Baris lama yang tersimpan tidak ditulis ulang pada Fase 1 (skema dan
  data tidak diubah); perbandingan selalu melewati kanonikalisasi atas
  objek hasil parse, sehingga format lama tetap terbaca benar.

---

## 7. Diff, Merge, dan Siklus Hidup Perubahan

### 7.1 Brain Diff 3-arah (yang sudah ada)

`computeBranchDiff(targetBranchId)` membandingkan tiga titik per topik:

- `base` = memori efektif pada `base_checkpoint_id` branch (ancestor bersama),
- `main` = memori efektif pada head Main Brain,
- `branch` = delta branch pada head-nya.

Kategorisasi per topik di Delta branch:

| Kategori | Syarat terjadinya |
| --- | --- |
| `Conflict` | Main berubah sejak base **dan** isi Main ≠ isi branch untuk topik yang sama |
| `Delete` | Versi branch berstatus `Archived` |
| `Add` | Topik belum ada di Main |
| `Update` | Topik ada di Main, isi berbeda, Main tidak berubah sejak base |
| *(tidak dilaporkan)* | Isi Main dan branch sudah sama persis (no-op) |

Hasilnya adalah `BranchDiffReport`: ringkasan per kategori plus, untuk
setiap item, snapshot base/main/branch dan alasannya.

### 7.2 Selective Merge (yang sudah ada)

`selectiveMergeToMain` hanya menerapkan topik yang dipilih pemanggil:

1. Hitung diff terbaru; setiap pilihan harus ada di laporan diff.
2. Item `Conflict` diwajibkan membawa resolusi eksplisit:
   `Keep Main`, `Accept Branch`, `Combine / Edit Manual`, atau
   `Keep Isolated` (lihat catatan ejaan pada EXECUTION_PLAN Fase 5).
3. Dalam satu transaksi: buat checkpoint Main baru (versi minor naik),
   insert versi memori hasil merge dengan `parent_version_id` yang benar,
   majukan head Main, dan tulis audit `SELECTIVE_MERGE`.
4. Setelah commit, cabang `Follow Main` dicoba disinkronkan otomatis;
   konflik ditahan ke `pending_sync_conflicts` (butir 6.2).

### 7.3 Siklus hidup satu perubahan (yang sudah ada)

```text
Main Brain v1.0
  └─ buat branch (base := v1.0, delta kosong)
       └─ AI Working Context: stage Add/Update/Delete (belum commit)
            └─ commitCheckpoint -> checkpoint branch (immutable, beraudit)
                 └─ Brain Diff vs Main (Add/Update/Delete/Conflict)
                      └─ Selective Merge (pilih topik, resolusi konflik)
                           └─ Main Brain v1.1 (v1.0 tetap utuh)
                                └─ sync Follow Main / rollback bila perlu
```

### 7.4 Edit lock (yang sudah ada, TTL ditambah Fase 4)

Satu topik terkunci oleh tepat satu branch per repository. Branch lain
tetap dapat membaca, tetapi `stageMemoryChange` dan `commitCheckpoint`
menolaknya (pengecekan dilakukan di kedua titik). Pada baseline lock
tanpa masa berlaku; Fase 4 menambahkan `expires_at`, lazy expiration,
`renewMemoryLock`, dan audit `LOCK_EXPIRED`.

---

## 8. Permukaan Antarmuka

### 8.1 REST API saat ini (18 endpoint)

| Method & path | Fungsi |
| --- | --- |
| `GET /api/health` | Liveness service |
| `GET /api/repositories` | Daftar Main Brain |
| `POST /api/repositories` | Buat Main Brain + checkpoint v1.0 |
| `GET /api/repositories/:repoId/overview` | Repository, branch, checkpoint, lock |
| `POST /api/repositories/:repoId/branches` | Buat AI Variant |
| `GET /api/branches/:branchId/memories` | Memori efektif branch |
| `GET /api/branches/:branchId/working-context` | Daftar staged changes |
| `POST /api/branches/:branchId/working-context` | Stage Add/Update/Delete |
| `DELETE /api/branches/:branchId/working-context/:topicKey` | Unstage satu topik |
| `POST /api/branches/:branchId/checkpoints` | Commit checkpoint |
| `POST /api/branches/:branchId/rollback` | Rollback branch |
| `PATCH /api/branches/:branchId/sync-mode` | Ganti sync mode |
| `POST /api/branches/:branchId/sync` | Picu sinkronisasi branch |
| `GET /api/branches/:branchId/diff` | Brain Diff 3-arah |
| `POST /api/branches/:branchId/merge` | Selective Merge ke Main Brain |
| `POST /api/repositories/:repoId/locks` | Acquire memory lock |
| `DELETE /api/repositories/:repoId/locks/:topicKey` | Release lock |
| `GET /api/repositories/:repoId/audit` | Audit trail |

Target permukaan baru (belum ada pada baseline): pencarian
`GET /api/branches/:branchId/memories/search?q=&limit=` (Fase 6) dan
autentikasi Bearer + CORS allowlist + validasi skema input (Fase 7).

### 8.2 MCP server saat ini (11 tool)

`list_main_brains`, `list_ai_variants`, `create_ai_variant`, `read_memory`,
`list_memories`, `stage_memory`, `commit_checkpoint`, `acquire_memory_lock`,
`release_memory_lock`, `diff_branch`, `rollback_branch`.

Semua tool bekerja **di dalam branch**; tidak ada tool merge dan tidak ada
tool membuat Main Brain. Target Fase 8 menambah tepat tiga tool —
`search_memories`, `unstage_memory`, `sync_branch` — menjadi total 14,
dengan batasan yang sama dipertahankan.

### 8.3 Web UI saat ini

React + Vite di `web/`. Kemampuan yang sudah ada: overview repository,
`BranchGraph` (visual lineage), daftar memori efektif, buat branch,
form staging dengan konten JSON/teks + rationale, working context +
unstage, commit checkpoint, `DiffViewerModal` (badge kategori +
penyelesaian konflik + merge terpilih), rollback 1 klik, toggle lock,
ganti sync mode, dan manual sync. Klien memakai path relatif `/api`
sehingga cocok untuk mode dev (proxy Vite) maupun build yang disajikan
Express dari `web/dist`. Target Fase 7–9: input token API bila auth aktif,
search bar, indikator TTL lock, dan panel audit viewer.

---

## 9. Arsitektur Keamanan — Enam Lapis (Security by Design)

Setiap lapis memetakan invariansi di `AGENTS.md` ke penegakan teknis:
(1) *Zero Direct Write to Main Brain*, (2) *Strict Branch Isolation*,
(3) *Prompt Injection & Poisoning Guard*, (4) *Secret Redaction*,
(5) *Immutable Audit Trail & Soft-Delete*, dan
(6) *Least Privilege MCP*.
Kolom "status" membedakan yang sudah ada pada baseline dengan yang
menjadi target fase.

| Lapis | Invariansi | Penegakan teknis | Status |
| --- | --- | --- | --- |
| 1. Database & integritas penyimpanan | 5 (immutable & soft-delete) | Foreign key ON, WAL untuk konkurensi baca-tulis lokal, CHECK/UNIQUE constraint, arsitektur insert-only untuk `memory_units`/`checkpoints`/`audit_logs`, soft-delete via `Archived`, rollback hanya menggeser pointer. Target: migrasi berversi + `schema_migrations` agar perubahan skema tidak merusak database lama | Sebagian besar sudah ada; migrasi = Fase 10 |
| 2. Engine (domain) | 1 & 2 (zero direct write, isolasi) | Validasi `is_main` pertama di `stageMemoryChange`/`commitCheckpoint`; seluruh resolver difilter `branch_id` + `base_checkpoint_id`; merge transactional; lock unik per topik; urutan lapisan Working > Delta > Base | Sudah ada; validasi pin checkpoint non-Main ditambahkan Fase 2 |
| 3. Data tidak tepercaya & redaksi | 3 & 4 (prompt injection, secret redaction) | Output memori ke AI dibungkus *untrusted data framing*; payload per unit divalidasi ukurannya; pemindai regex menyensor API key/GitHub token/Bearer/private key/`password`/`secret` menjadi `[REDACTED]` **sebelum** insert ke working context/memory (termasuk manual merge content). Semua jalur publik (REST/MCP/UI/engine) melewati filter yang sama | Target Fase 2 (`src/core/security/`) |
| 4. REST API | 1, 2, 4, 6 (parsial) | Target: middleware Bearer token `BRAIN_API_TOKEN` untuk seluruh `/api/*` kecuali `GET /api/health` (401 bila tidak cocok), CORS allowlist `ALLOWED_ORIGINS` (default hanya origin localhost dev), body JSON 2 MB dipertahankan, validasi skema input per route → 400 terstruktur. Baseline saat ini: CORS terbuka, tanpa auth — **hanya aman di localhost** | Target Fase 7 |
| 5. MCP server (least privilege) | 3 & 6 | Allowlist tool eksplisit; `selectiveMergeToMain` dan `createMainBrain` tidak pernah diekspos; tool baru hanya yang dinyatakan fase (Fase 8: search/unstage/sync); seluruh output berisi memori melewati sanitizer lapis 3. Transport stdio lokal | Allowlist sudah ada; +3 tool & guard penuh = Fase 8 |
| 6. Audit, competing access & operasional | 2, 5 (dan pendukung 1/4/6) | Audit lengkap termasuk stage/unstage (Fase 3), lock TTL + lazy expiration + `LOCK_EXPIRED` agar client yang crash tidak mengunci selamanya (Fase 4), CI (`tsc`, test 5+, web build) dan `npm audit` bersih (Fase 10) sebagai gerbang anti-regresi keamanan | Checkpoint/merge/lock/sync/rollback sudah diaudit; sisanya target Fase 3, 4, 10 |

Model ancaman utama yang dilawan keenam lapis ini:

1. **Bypass Main Brain** — AI atau skrip menulis langsung ke branch Main.
2. **Kebocoran antar-branch** — eksperimen satu AI terbaca AI lain.
3. **Memory poisoning / prompt injection** — teks di memori menyamar
   sebagai instruksi sistem untuk AI pembaca berikutnya.
4. **Kebocoran rahasia** — kredensial tertanam di konten lalu ikut
   terkirim ke AI lain, audit, atau diff.
5. **Penghapusan sejarah** — hard-delete yang menghilangkan jejak
   keputusan dan membuat rollback/audit mustahil.
6. **Privilege berlebih via MCP** — AI client mengubah Main Brain tanpa
   keputusan manusia.

Catatan kejujuran arsitektur: `actor_identity` pada baseline adalah string
isian pemanggil (termasuk nilai hard-coded demo di UI), bukan identitas
terautentikasi. Karena itu audit trail bernilai sebagai jejak operasional
lokal; ia baru menjadi bukti kuat setelah auth Fase 7 terpasang. Dokumen
dan UI tidak boleh mengklaim sebaliknya.

---

## 10. Keputusan Arsitektur yang Mengikat

1. **SQLite lokal dulu.** Satu file database (`BRAIN_DB_PATH`), WAL,
   akses sinkron satu proses. Cukup untuk workflow lokal multi-AI;
   bukan desain multi-instance. Jangan memperkenalkan ORM/server database
   di luar tugas fase.
2. **Append-only untuk riwayat.** Memori dan checkpoint tidak pernah
   di-update/delete oleh engine; koreksi selalu versi baru atau
   `Archived`. Pointer head yang bergerak adalah `branches`/
   `repositories`, bukan baris historis.
3. **Pointer inheritance, bukan salinan.** Identitas dan lineage mengikuti
   checkpoint, bukan menyalin isi. Branch adalah `(base_checkpoint_id,
   head_checkpoint_id)` plus delta miliknya.
4. **Diff selalu 3-arah terhadap ancestor bersama.** Membandingkan branch
   langsung ke Main tanpa base akan salah mengklasifikasi perubahan Main
   yang tidak disentuh branch.
5. **Manusia tetap memegang merge.** Otomasi boleh menyiapkan diff,
   sync, dan pencarian; keputusan masuknya pengetahuan ke Main Brain
   tetap milik manusia (REST terautentikasi/Web UI).
6. **Tanpa fitur di luar visi.** Tidak ada embedding/vector store,
   antrean eksternal, atau multi-tenant di blueprint Fase 1–10. Pencarian
   memakai FTS5 SQLite (Fase 6), bukan layanan pencarian luar.

---

## 11. Evolusi per Fase (Peta ke EXECUTION_PLAN)

| Fase | Perubahan arsitektur yang dihasilkan |
| --- | --- |
| 1 | Folder `docs/`, `src/core`, `src/db`, `src/api`, `src/mcp`, `src/scripts`, `src/types`; `canonical-json.ts`; perilaku & skema tidak berubah |
| 2 | `src/core/security/{secret-redactor,sanitizer}.ts`; validasi pin Main-only; test keamanan |
| 3 | Audit untuk stage/unstage; bukti soft-delete & rollback tidak menghilangkan baris |
| 4 | Kolom `expires_at` pada lock, lazy expiration, renew, audit `LOCK_EXPIRED` |
| 5 | Diff memakai canonical JSON; validasi resolusi konflik diperketat; sync Follow Main pasca-merge |
| 6 | Tabel virtual FTS5 + `searchMemories` + endpoint search |
| 7 | Middleware auth Bearer, CORS allowlist, validasi input per route |
| 8 | MCP 11 → 14 tool (search/unstage/sync) dengan least-privilege gate tetap utuh |
| 9 | UI untuk search, TTL lock, audit viewer, Diff Viewer yang diperjelas |
| 10 | `schema_migrations` + runner, audit dependency bersih, CI GitHub Actions, Docker & `.env.example`, README/CAPABILITIES final akurat |

Detail tugas, larangan, dan kriteria selesai setiap fase bersifat
mengikat di `EXECUTION_PLAN_PHASE_1_TO_10.md`. Jika dokumen ini dan
dokumen eksekusi berbeda, bagian **Fase** di dokumen eksekusi yang
menentukan *pekerjaan*, dan bagian keamanan di sini yang menentukan
*batas yang tidak boleh dilanggar*.

---

## 12. Glosarium Singkat

- **Main Brain** — repository pengetahuan utama yang terproteksi;
  satu-satunya branch `is_main`.
- **AI Variant** — branch AI spesialis (Developer, Research, Experiment, …).
- **AI Working Context** — ruang draf staged milik satu branch, sebelum commit.
- **Memory Checkpoint** — changeset immutable berisi mutasi + audit metadata.
- **Memory Edit Lock** — kunci edit satu `topic_key` per repository.
- **Brain Diff / Brain Diff Viewer** — laporan perbandingan 3-arah dan UI-nya.
- **Selective Merge** — penggabungan terpilih per topik dari branch ke Main Brain.
- **Base / Delta Layer** — snapshot induk yang dirujuk vs perubahan lokal branch.
- **Canonical JSON** — serialisasi deterministik dengan key terurut rekursif.

**ONE BRAIN. MANY AI BRAINS.**
