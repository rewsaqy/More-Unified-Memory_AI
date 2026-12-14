# Changelog

Semua perubahan penting proyek ini dicatat di file ini.
Format mengikuti Keep a Changelog, dan proyek masih berstatus prototype.

## [Fase 1] — 2026-12-14

### Ditambahkan

- `src/core/canonical-json.ts` — serialisasi JSON deterministik
  (key objek diurutkan rekursif, urutan array dipertahankan).
- `src/db/connection.ts` — pembukaan `DatabaseSync` + PRAGMA
  (`foreign_keys`, `journal_mode = WAL`), diekstrak dari `schema.ts`.
- `src/api/routes/` — handler REST per sumber daya: repositories,
  branches, memories, locks, audit; 18 endpoint tetap sama.

### Dipindahkan

- `src/engine/phase1-foundation.ts` → `src/core/memory-engine.ts`
- `src/engine/phase2-vcs.ts` → `src/core/vcs-engine.ts`
- `src/engine/phase3-diff-merge.ts` → `src/core/diff-merge-engine.ts`
- `src/engine/utils.ts` → `src/core/utils.ts`
- `src/server.ts` → `src/api/server.ts`
- `src/mcp-server.ts` → `src/mcp/mcp-server.ts`
- `src/seed.ts` → `src/scripts/seed.ts`
- `src/types.ts` → `src/types/index.ts`
- `FITUR-YANG-SUDAH-BISA.txt` → `docs/CAPABILITIES.md`
- Isi `ARCHITECTURE.md` root diselaraskan ke `docs/ARCHITECTURE.md`,
  lalu file root dihapus.

### Diubah

- Seluruh relative import di `src/` dan `tests/` menunjuk path baru.
- Script `package.json`: `dev:server`, `dev:mcp`, `seed`.
- `serializeContent` memakai Canonical JSON; perbandingan
  `contentEquals` ikut deterministik tanpa menulis ulang data lama.
- `.gitignore` menambahkan `*.tsbuildinfo`; `web/tsconfig.tsbuildinfo`
  dikeluarkan dari git.
- Link dokumen (`AGENTS.md`, `docs/ARCHITECTURE.md`,
  `docs/EXECUTION_PLAN_PHASE_1_TO_10.md`, `docs/CAPABILITIES.md`)
  diperbarui ke lokasi baru.

### Catatan

- Skema 7 tabel, bentuk respons REST, daftar 11 tool MCP, isi seed, dan
  perilaku UI tidak berubah. Gate Fase 1: `tsc --noEmit` lolos,
  5 test pass, web build lolos.

## [Blueprint Fase 1–10] — 2026-12-14

### Ditambahkan

- `AGENTS.md` (root) — kontrak eksekusi untuk AI coding agent
  (Neon & Hydrogen):
  - 1 fase per sesi, dilarang melompat fase sebelum gate lolos
  - gate wajib: `npx tsc --noEmit`, `npm test`,
    `cd web && npm run build`
  - 6 invariansi keamanan mutlak: zero direct write to Main Brain,
    strict branch isolation, prompt injection & poisoning guard,
    secret redaction, immutable audit trail & soft-delete,
    least privilege MCP
- `docs/ARCHITECTURE.md` — cetak biru arsitektur lengkap:
  - struktur folder target (`src/core`, `src/db`, `src/api`, `src/mcp`,
    `src/scripts`, `src/types`, `web/`, `tests/`, `.github/workflows/`)
  - pemetaan SCM → AI Memory (Repository→Main Brain, Branch→AI Variant,
    Changeset→Memory Checkpoint, Lock→Memory Edit Lock,
    Merge→Selective Merge, dll.)
  - desain skema 7 tabel SQLite, pewarisan Base Layer + Delta Layer +
    Working Context, dan Canonical JSON Serialization
  - permukaan API/MCP/UI saat ini (18 REST endpoint, 11 MCP tool)
  - arsitektur keamanan 6 lapis untuk database, engine, REST API,
    dan MCP server, dengan pemisahan tegas kondisi baseline vs target
- `docs/EXECUTION_PLAN_PHASE_1_TO_10.md` — blueprint eksekusi Fase 1–10,
  masing-masing dengan tujuan, tugas teknis, aturan keamanan/larangan,
  dan Definition of Done:
  1. Reformasi struktur repo & Canonical JSON
  2. Security by design di level engine (secret redactor + sanitizer)
  3. Audit trail lengkap untuk working context & rollback
  4. Memory Edit Lock TTL / auto-expire
  5. Hardening 3-way diff, selective merge, dan sinkronisasi
  6. Pencarian memori SQLite FTS5 + endpoint search
  7. Keamanan REST API (token `BRAIN_API_TOKEN`, CORS allowlist,
     validasi input)
  8. Ekspansi MCP menjadi 14 tool dengan least-privilege gate
  9. Polish Web UI (search, indikator TTL, audit viewer, Diff Viewer)
  10. Migrasi database, CI GitHub Actions, audit dependency, Docker

### Catatan

- Perubahan ini murni dokumentasi: tidak ada perubahan pada
  `src/`, `web/`, `tests/`, maupun `package.json`.
- Fitur yang disebut di blueprint (Canonical JSON, redaction, auth,
  FTS5, lock TTL, 3 tool MCP baru, migrasi, CI, Docker) adalah target
  per fase dan belum terimplementasi sampai fase masing-masing selesai.
- Commit: `becb852 docs: add architecture blueprint and phase 1-10 execution plan`

## [Prototype awal] — 2026-12-13

### Ditambahkan

- Aplikasi Brain Branch Explorer (Phase 1–4): engine memori & VCS
  (Main Brain terproteksi, branch terisolasi, working context,
  checkpoint, edit lock, rollback), Brain Diff 3-arah & selective merge,
  REST API 18 endpoint, MCP server 11 tool, Web UI React+Vite,
  seed demo Project Nebula, dan test awal (5 test lolos)
- `README.md` diperluas menjadi dokumentasi konsep, arsitektur,
  dan panduan cara pakai (486 baris)
- `FITUR-YANG-SUDAH-BISA.txt` — ringkasan kemampuan yang sudah bisa
  dilakukan pada kondisi repo saat itu

### Diubah

- Lisensi proyek diganti dari Apache-2.0 menjadi MIT
