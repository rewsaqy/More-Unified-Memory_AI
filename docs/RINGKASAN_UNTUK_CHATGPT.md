# MUM (More Unified Memory AI) / Brain Branch Explorer

**Tagline:** ONE BRAIN. MANY AI BRAINS.

## Apa ini
Version control system (kayak Git) untuk **memori/pengetahuan AI**. Biasanya memori AI itu satu sumber statis yang dibaca bareng-bareng. Di MUM, tiap AI punya **branch pengetahuan sendiri**. Branch ini punya checkpoint, riwayat perubahan, diff, dan bisa di-merge balik ke memori utama.

Fitur utamanya adalah **Brain Branch Explorer**, yaitu visualisasi pohon branch memori AI (mirip GitKraken/Plastic SCM, tapi untuk otak AI).

## Stack
TypeScript di Node.js 22.16+ (`node:sqlite`, tanpa build step untuk dev), Express 5, `@modelcontextprotocol/sdk`, zod 4, dan web UI React 19 + Vite 6. Lisensi MIT.

Status: prototipe yang jalan dan sudah dites. Fase 1-8 dan 10 selesai, **Fase 9 (polish web UI) belum**.

## Konsep inti (analogi Git)
| Git | MUM |
|---|---|
| Repository | **Main Brain** (sumber kebenaran, diproteksi) |
| Branch | **AI Variant** (mis. Developer AI, Research AI, Experiment AI) |
| Staging/Workspace | **AI Working Context** (draft belum di-commit) |
| Commit | **Memory Checkpoint** (save point permanen + alasan) |
| Lock | **Memory Edit Lock** (kunci topik, ada TTL, default 30 menit) |
| Merge | **Selective Merge** (manusia pilih topik mana yang masuk ke Main) |
| Diff | **Brain Diff** (3-way: Add / Update / Delete / Conflict) |

Satu memori = satu `topic_key` (misal `rendering_pipeline`) dengan isi string atau JSON. Branch **tidak menyalin** memori Main Brain. Branch hanya menyimpan pointer ke checkpoint Main, ditambah delta miliknya sendiri. Urutan baca: Working Context -> Delta -> Base.

**Sync mode branch:** *Follow Main* (otomatis ikut Main), *Pinned Snapshot* (terkunci di versi tertentu), *Manual Sync* (sync kalau diminta).

## Alur kerja
Buat Main Brain v1.0 -> buat AI Variant -> stage perubahan -> commit checkpoint -> lihat Brain Diff -> Selective Merge (pilih topik dan resolve konflik) -> Main Brain naik ke v1.1 (v1.0 tetap tersimpan). Bisa rollback kapan saja.

Resolusi konflik ada 4 pilihan: Keep Main, Accept Branch, Combine/Edit Manual, Keep Isolated.

## 6 aturan keamanan (tidak boleh dilanggar)
1. **Zero direct write ke Main Brain.** Hanya bisa lewat Selective Merge oleh manusia.
2. **Isolasi branch yang ketat.**
3. **Guard prompt injection.** Output memori dibungkus `<untrusted_memory_data>`, dan ada batas ukuran per memori (64KB).
4. **Redaksi secret.** API key, token, dan password diganti `[REDACTED]`.
5. **Audit trail immutable dan soft-delete.** Tidak ada hard delete, hanya status `Archived`.
6. **MCP least privilege.** Hanya 14 tool, dan Selective Merge serta pembuatan Main Brain **bukan** tool MCP.

## Antarmuka
- **CLI `mum`**: `mum` (start server dan buka web UI), `mum mcp` (MCP stdio), `mum token [--rotate]`, `mum update`. Data ada di `~/.mum` (`config.json` berisi API token, dan `brain.db`).
- **REST API** (20 endpoint, default `127.0.0.1:4321`, pakai Bearer token): repositories, branches, memories + search, working-context, checkpoints, rollback, sync, diff, merge, locks, audit.
- **MCP server** (14 tool): `list_main_brains`, `list_ai_variants`, `create_ai_variant`, `read_memory`, `list_memories`, `search_memories`, `stage_memory`, `unstage_memory`, `commit_checkpoint`, `acquire_memory_lock`, `release_memory_lock`, `diff_branch`, `rollback_branch`, `sync_branch`.
- **Web UI** (React): graph branch, daftar memori, form stage/commit, Diff Viewer, merge, rollback, lock, sync mode.

## Struktur folder
```
src/api/      Express server + routes
src/cli/      launcher `mum`
src/core/     memory-engine, vcs-engine, diff-merge-engine, search-engine, security/
src/db/       koneksi SQLite + migrasi (3 versi)
src/mcp/      MCP server
src/scripts/  seed demo "Project Nebula"
web/          React + Vite UI
tests/        54 tes di 10 file
docs/         ARCHITECTURE, CAPABILITIES, OPERATIONS, EXECUTION_PLAN
```
Database SQLite punya 7 tabel: `repositories`, `branches`, `checkpoints`, `memory_units`, `working_context_changes`, `memory_edit_locks`, `audit_logs`. Pencarian pakai FTS5 (keyword saja, tanpa embeddings).

## Keterbatasan
Tidak ada multi-user (satu token bersama), pencarian cuma keyword, diff cuma struktural (tidak paham makna), `node:sqlite` masih eksperimental dan single-process. Fase 9 (UI polish) belum selesai. Docker dan CI sudah disiapkan tapi belum diverifikasi jalan.

## Kondisi lokal saat ini
Server jalan di `127.0.0.1:4321`. Ada 1 repo, `Developer projcet` (v1.0), dengan 1 branch `Main Brain` yang masih kosong (0 memori).
