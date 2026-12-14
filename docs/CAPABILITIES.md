================================================================================
MUM / BRAIN BRANCH EXPLORER - RINGKASAN SEMUA YANG SUDAH BISA DILAKUKAN
================================================================================
Repo        : rewsaqy/More-Unified-Memory_AI
Commit acuan: 42d7e18 (baseline) + Fase 1 (restrukturisasi struktur & Canonical JSON)
Lisensi     : MIT
Stack       : TypeScript + Node.js (node:sqlite) + Express + MCP SDK (backend)
              React + Vite (web UI)
Status      : Prototype yang sudah jalan dan terverifikasi
              - npm test: 5 test pass, 0 fail (2 suite)
              - TypeScript backend: lolos `tsc --noEmit` (strict)
              - Web: `npm run build` lolos (tsc -b + vite build)

Dokumen ini merangkum kemampuan NYATA yang ada di kode saat ini.
Bukan rencana/kemampuan produk masa depan.

================================================================================
1. CARA MENJALANKAN (YANG SUDAH BISA)
================================================================================
Syarat: Node.js 22.x modern (terakhir diverifikasi v22.24.0). Semua script
backend memakai flag `--experimental-strip-types` bawaan Node 22.

Install dependency:
  npm ci
  cd web && npm ci && cd ..

Isi data demo (opsional, server/MCP juga auto-seed jika database kosong):
  npm run seed
  -> membuat database `brain.db` berisi demo "Project Nebula"
  -> env BRAIN_DB_PATH bisa dipakai untuk path database lain

Jalankan backend/API (port default 4321, bisa diganti env PORT):
  npm run dev:server
  -> http://localhost:4321/api/health

Jalankan web UI mode pengembangan (port 5173, /api di-proxy ke 4321):
  cd web && npm run dev
  -> http://localhost:5173

Jalankan web UI mode production build:
  cd web && npm run build
  -> hasil build di web/dist disajikan langsung oleh backend Express
  -> UI bisa dibuka dari http://localhost:4321

Jalankan MCP server (stdio, untuk client AI seperti Claude/Cursor/dll):
  npm run dev:mcp
  -> contoh konfigurasi client:
     {
       "mcpServers": {
         "brain-branch-explorer": {
           "command": "node",
           "args": ["--experimental-strip-types", "src/mcp/mcp-server.ts"],
           "cwd": "<path-ke-repo-More-Unified-Memory_AI>",
           "env": { "BRAIN_DB_PATH": "<path-ke-file-brain.db>" }
         }
       }
     }

Jalankan test:
  npm test

================================================================================
2. ENGINE PHASE 1 - FONDASI DATA (SUDAH BISA)
================================================================================
[ ] Membuat repository Main Brain baru (createMainBrain):
    - row di tabel repositories dengan versi awal v1.0
    - branch khusus Main Brain (is_main) yang terproteksi
    - checkpoint awal v1.0 + daftar memori awal (initial memories)
    - semua dalam 1 transaksi database

[ ] Menyimpan 1 unit memori atomik terstruktur per versi:
    - memory_id permanen (tetap sama antar versi/update)
    - version_id unik per versi, parent_version_id menunjuk versi sebelumnya
    - topic_key, content (string atau objek JSON), status
      (Active / Modified / Archived)
    - actor_identity, checkpoint asal, timestamp, origin metadata

[ ] Riwayat versi immutable (append-only di level engine):
    - update tidak menimpa baris lama, melainkan membuat baris versi baru
    - checkpoint juga hanya ditambah, tidak diubah/dihapus engine
    - delete = soft-delete (status Archived), history tetap ada

[ ] Skema SQLite 7 tabel:
    repositories, branches, checkpoints, memory_units,
    working_context_changes, memory_edit_locks, audit_logs
    - foreign_keys ON, journal_mode WAL
    - CHECK constraint untuk enum status/sync_mode/operation
    - UNIQUE: nama branch per repository, (branch, topic) di working
      context, topic pada lock aktif per repository
    - index untuk pencarian memory per branch/topic, checkpoint, audit

[ ] Pewarisan berbasis referensi / Reference-Based Inheritance:
    - branch baru TIDAK menyalin seluruh memori Main Brain
    - branch hanya menyimpan pointer base_checkpoint_id (snapshot induk)
    - perubahan cabang disimpan sebagai Delta Layer milik cabang itu sendiri

[ ] Resolusi baca Base + Delta + Working Context (urutan prioritas):
    1. working context (perubahan staged, belum commit)
    2. delta branch (checkpoint cabang sampai head)
    3. base layer (snapshot Main Brain di base_checkpoint_id)
    - delta versi Archived menyembunyikan versi base (bukan fallback)
    - bisa memakai includeUncommitted dan includeArchived

[ ] Membaca/memfilter pengetahuan efektif suatu branch:
    - resolveMemory(branchId, topicKey) untuk 1 topik
    - listEffectiveMemories(branchId) untuk semua topik efektif

[ ] Riwayat & audit:
    - getCheckpointHistory(branchId) menelusuri lineage checkpoint
    - getAuditTrail(repoId[, branchId]) membaca audit log
    - setiap mutasi penting tercatat: actor, timestamp, alasan/rationale,
      source_origin, dan payload diff

================================================================================
3. ENGINE PHASE 2 - VERSION CONTROL (SUDAH BISA)
================================================================================
[ ] Membuat AI Variant / branch baru dari snapshot Main Brain:
    - mode sinkronisasi: Follow Main / Pinned Snapshot / Manual Sync
    - bisa di-pin ke checkpoint tertentu (pinnedCheckpointId)

[ ] AI Working Context (staging area sebelum commit):
    - stageMemoryChange: Add / Update / Delete per topic_key
      (1 staged change per topik per branch, di-upsert bila di-stage ulang)
    - listWorkingContext untuk melihat yang belum commit
    - unstageMemoryChange untuk membatalkan 1 topik
    - perubahan staged bisa dibaca sebagai uncommitted oleh AI

[ ] Perlindungan Main Brain:
    - stage langsung ke Main Brain DITOLAK
    - commit langsung ke Main Brain DITOLAK
    - satu-satunya jalan masuk ke Main Brain adalah Selective Merge

[ ] Memory Checkpoint (commit):
    - commitCheckpoint mengubah staged changes menjadi checkpoint immutable
    - bisa commit semua staged, atau hanya topicKeys tertentu
    - checkpoint membawa actor, rationale, source_origin, diff payload
    - label versi branch dibuat urut (misal developer-ai-cp.1, cp.2, ...)
    - staged yang ter-commit otomatis dibersihkan
    - Delete pada commit menjadi Archived (soft-delete)

[ ] Memory Edit Lock:
    - acquireMemoryLock mengunci 1 topic_key per repository
    - branch lain tetap bisa membaca, tapi DITOLAK saat stage dan commit
    - pengecekan lock dilakukan dua kali: saat stage dan saat commit
    - releaseMemoryLock (bisa force oleh pemilik/operator)
    - daftar lock aktif bisa dibaca (listMemoryLocks/getTopicLock)

[ ] Mode sinkronisasi branch:
    - Follow Main: base pointer otomatis maju mengikuti Main Brain,
      kecuali jika ada topik yang berubah di kedua sisi -> sync ditahan
      dan konfliknya disimpan di pending_sync_conflicts
    - Pinned Snapshot: base dikunci, sync selalu ditolak
    - Manual Sync: hanya maju bila dipicu manual secara eksplisit
    - sync dapat dipaksa maju (forceAdvanceOnConflict) lewat API
    - ganti mode kapan pun dengan setSyncMode

[ ] Rollback:
    - rollbackBranch mengembalikan head branch ke checkpoint mana pun
      di lineage branch itu (atau ke base_checkpoint)
    - working context dibersihkan secara default saat rollback
    - Main Brain juga bisa di-rollback (head + nomor versi kembali)
    - baris checkpoint lama tidak dihapus, rollback tercatat di audit

================================================================================
4. ENGINE PHASE 3 - DIFF & MERGE (SUDAH BISA)
================================================================================
[ ] Brain Diff 3-arah (computeBranchDiff):
    - membandingkan branch terhadap Main Brain memakai ancestor bersama
      (base_checkpoint_id saat branch dibuat)
    - kategori per topik: Add / Update / Delete / Conflict
    - ringkasan jumlah per kategori
    - per item ditampilkan snapshot base, Main, dan branch, plus alasannya
    - konflik terdeteksi bila Main DAN branch mengubah topik yang sama
      dengan isi berbeda sejak base

[ ] Selective Merge ke Main Brain (selectiveMergeToMain):
    - hanya topik yang dipilih/dicentang yang digabungkan (cherry-pick),
      bukan ambil-semua
    - membuat checkpoint baru di Main Brain dan menaikkan versi minor
      (misal v1.0 -> v1.1) TANPA menghapus versi lama
    - transaksional dan tercatat di audit log

[ ] Resolusi konflik saat merge (wajib eksplisit untuk item Conflict):
    - Keep Main          : pertahankan versi Main Brain
    - Accept Branch      : pakai versi branch (Add/Update/Delete biasa
                           juga memakai jalur ini)
    - Combine / Edit Manual : kirim manual_content hasil gabungan
    - Keep Isolated      : biarkan berbeda, hanya hidup di branch
    - merge dengan konflik tanpa resolusi akan DITOLAK

[ ] Setelah merge, branch Follow Main otomatis mencoba sinkron dengan
    Main Brain baru; yang konflik tetap ditahan untuk validasi manual.

CATATAN JUJUR: "semantic diff" saat ini adalah diff struktural per
topic_key (isi dibandingkan persis). Belum ada pemahaman makna,
embedding, atau pencarian kemiripan. Sejak Fase 1, perbandingan isi
memakai Canonical JSON sehingga perbedaan urutan key tidak lagi
menghasilkan false-positive diff; data lama tetap dibaca dengan benar
tanpa ditulis ulang.

================================================================================
5. REST API - 18 ENDPOINT (SUDAH BISA)
================================================================================
  GET    /api/health
  GET    /api/repositories
  POST   /api/repositories                         (buat Main Brain baru)
  GET    /api/repositories/:repoId/overview        (repo + branch + checkpoint + lock)
  POST   /api/repositories/:repoId/branches        (buat AI Variant)
  GET    /api/branches/:branchId/memories          (memori efektif branch)
  GET    /api/branches/:branchId/working-context   (staged changes)
  POST   /api/branches/:branchId/working-context   (stage Add/Update/Delete)
  DELETE /api/branches/:branchId/working-context/:topicKey  (unstage)
  POST   /api/branches/:branchId/checkpoints       (commit checkpoint)
  POST   /api/branches/:branchId/rollback          (rollback branch)
  PATCH  /api/branches/:branchId/sync-mode         (ganti mode sinkron)
  POST   /api/branches/:branchId/sync              (sinkronkan ke Main)
  GET    /api/branches/:branchId/diff              (Brain Diff 3-arah)
  POST   /api/branches/:branchId/merge             (Selective Merge)
  POST   /api/repositories/:repoId/locks           (acquire lock)
  DELETE /api/repositories/:repoId/locks/:topicKey (release lock)
  GET    /api/repositories/:repoId/audit           (audit trail)

Body JSON dibatasi 2 MB. Belum ada autentikasi (lihat bagian 9).

================================================================================
6. MCP SERVER - 11 TOOL (SUDAH BISA)
================================================================================
AI client yang terhubung via MCP (stdio) bisa:
  [ ] list_main_brains       - daftar semua Main Brain
  [ ] list_ai_variants       - daftar branch/AI Variant per repository
  [ ] create_ai_variant      - buat branch baru (pointer inheritance)
  [ ] read_memory            - baca 1 memori per topic_key (Base+Delta)
  [ ] list_memories          - baca semua memori efektif sebuah branch
  [ ] stage_memory           - staging Add/Update/Delete di working context
  [ ] commit_checkpoint      - simpan staged menjadi checkpoint immutable
  [ ] acquire_memory_lock    - kunci topik kritis
  [ ] release_memory_lock    - lepas kunci
  [ ] diff_branch            - jalankan Brain Diff 3-arah
  [ ] rollback_branch        - rollback branch ke checkpoint tertentu

Catatan: Selective Merge belum tersedia sebagai tool MCP (hanya lewat
REST API / web UI, disengaja agar merge tetap keputusan manusia).
Membuat repository baru juga belum ada di MCP/UI (hanya engine + REST).

================================================================================
7. WEB UI - BRAIN BRANCH EXPLORER (SUDAH BISA)
================================================================================
[ ] Melihat daftar repository dan overview lengkapnya
[ ] Pohon/graf cabang (BranchGraph) + detail checkpoint terpilih
[ ] Melihat memori efektif per branch (base/delta/working context)
[ ] Membuat branch/AI Variant baru dari UI
[ ] Form staging: pilih topic + operasi Add/Update/Delete + isi konten
    (JSON atau teks) + rationale, lalu stage
[ ] Melihat working context dan membatalkan stage per topik
[ ] Commit checkpoint dari UI dengan rationale
[ ] Brain Diff Viewer (modal): perbandingan Add/Update/Delete/Conflict,
    pilih subset topik, selesaikan konflik
    (Keep Main / Accept Branch / Combine / Keep Isolated), lalu merge
[ ] Selective Merge dari UI -> Main Brain naik versi (misal ke v1.1)
[ ] Rollback 1 klik dari UI ke checkpoint mana pun di lineage branch
[ ] Toggle Memory Edit Lock langsung dari daftar memori
[ ] Ganti sync mode (Follow Main/Pinned/Manual) + tombol Manual Sync
[ ] Notifikasi hasil aksi (stage/commit/merge/rollback/lock/sync)

================================================================================
8. DATA DEMO / SEED (SUDAH BISA)
================================================================================
[ ] `npm run seed` DATABASE kosong -> terisi demo "Project Nebula"
    (Main Brain Action RPG lengkap dengan branch Developer AI dan
    Research AI, checkpoint, staged+committed notes, dan lock aktif
    pada topik core_api_contract)
[ ] Seeding bersifat idempotent: jika repository sudah ada, tidak dibuat ulang
[ ] Server dan MCP juga memanggil seed otomatis saat database kosong

================================================================================
9. ALUR PAKAI LENGKAP YANG SUDAH BISA DILAKUKAN HARI INI
================================================================================
  1. Jalankan server + web UI (atau hubungkan AI client via MCP).
  2. Buat / buka Main Brain, isi memori inti proyek -> checkpoint v1.0.
  3. Buat AI Variant (misal Developer AI = Follow Main,
     Research AI = Pinned Snapshot, Experiment AI = Manual Sync).
  4. AI/manusia bekerja di working context: stage Add/Update/Delete.
  5. Commit sebagai Memory Checkpoint dengan rationale yang jelas.
  6. Buka Brain Diff Viewer: periksa Add/Update/Delete/Conflict vs Main.
  7. Selective Merge hanya temuan yang teruji; konflik dipilih resolusinya.
  8. Main Brain naik versi (v1.1); branch Follow Main ikut tersinkron.
  9. Bila salah arah: rollback ke checkpoint sehat mana pun.
 10. Semua langkah tercatat di audit trail (siapa, kapan, mengapa).

================================================================================
10. YANG BELUM BISA / BATASAN SAAT INI (JUJUR)
================================================================================
[ ] BELUM ada autentikasi/otorisasi: REST API terbuka (CORS bebas),
    actor_identity hanya string isian bebas. Aman hanya untuk
    localhost/pemakaian lokal tepercaya. JANGAN ekspos ke jaringan publik.
[ ] BELUM ada diff semantik sungguhan (embedding/LLM judge): konflik
    hanya terdeteksi per topic_key + isi berbeda persis. Fakta
    bertentangan di topic_key berbeda tidak akan ketahuan.
[ ] BELUM ada pencarian memori: AI harus tahu topic_key pastinya,
    atau membaca seluruh daftar memori efektif. Tidak ada ranking,
    embedding search, atau manajemen context window.
[ ] BELUM ada tool MCP untuk Selective Merge, unstage, sync, dan
    pembuatan repository (semuanya hanya lewat engine/REST/UI).
[ ] BELUM ada migrasi skema database (hanya CREATE TABLE IF NOT EXISTS);
    mengubah skema di masa depan butuh migrasi manual/file baru.
[ ] node:sqlite masih berstatus experimental di Node (ada warning saat
    jalan), DatabaseSync bersifat sinkron satu proses - belum untuk
    deployment multi-instance yang berat.
[ ] Lock tidak punya masa berlaku/TTL: lock yang terlupa akan menggantung
    sampai dilepas manual/force.
[ ] Stage/unstage working context belum tercatat di audit log
    (yang tercatat: checkpoint, lock, sync, rollback, merge, dll).
[ ] README.md repo masih menyebut "base app belum dirilis" - sudah
    tertinggal dari kondisi kode; file ringkasan ini yang lebih baru.
[ ] npm audit terakhir melaporkan 1 high-severity vulnerability pada
    dependency root (belum diaudit/di-fix).
[ ] Belum ada CI, rilis/tag versi, Docker, atau installer satu perintah.

================================================================================
11. FILE PENTING DI REPO
================================================================================
  README.md                  konsep produk + panduan cara pakai (perlu update
                             status proyeknya)
  docs/ARCHITECTURE.md       cetak biru arsitektur lengkap
  docs/CAPABILITIES.md       file ini
  docs/EXECUTION_PLAN_PHASE_1_TO_10.md  rencana eksekusi Fase 1-10
  AGENTS.md                  aturan eksekusi + 6 invariansi keamanan
  src/core/canonical-json.ts   serialisasi JSON deterministik (key terurut)
  src/core/memory-engine.ts    fondasi: Main Brain, resolver Base+Delta
  src/core/vcs-engine.ts       VCS: branch, working context, lock, sync, rollback
  src/core/diff-merge-engine.ts  Brain Diff 3-arah + Selective Merge
  src/db/connection.ts        pembukaan database + PRAGMA
  src/db/schema.ts            skema SQLite 7 tabel
  src/api/routes/             handler REST per sumber daya
  src/api/server.ts              REST API (18 endpoint) + serve web/dist
  src/mcp/mcp-server.ts          MCP server (11 tool, stdio)
  src/scripts/seed.ts                data demo Project Nebula
  src/types/index.ts             tipe data inti (memori, branch, checkpoint, ...)
  web/src/App.tsx            UI utama Brain Branch Explorer
  web/src/components/BranchGraph.tsx      visual pohon cabang/checkpoint
  web/src/components/DiffViewerModal.tsx  Brain Diff Viewer + merge
  tests/engine.test.ts       test engine Phase 1-3
  tests/api.test.ts          test REST API end-to-end

================================================================================
Satu pusat ingatan, banyak versi AI yang berkembang secara independen.
ONE BRAIN. MANY AI BRAINS.
================================================================================
