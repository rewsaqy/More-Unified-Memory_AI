# Operasional & Konfigurasi Keamanan — Brain Branch Explorer

Dokumen ini menjelaskan variabel environment yang memengaruhi keamanan
server REST, MCP server, dan engine. Istilah mengikuti `../AGENTS.md`.

## REST API (`npm run dev:server`)

| Variabel | Default | Fungsi |
| --- | --- | --- |
| `BRAIN_API_TOKEN` | *(kosong)* | Bila disetel, semua endpoint `/api/*` kecuali `GET /api/health` wajib membawa header `Authorization: Bearer <token>`; tanpa token yang cocok → `401 Unauthorized`. |
| `ALLOWED_ORIGINS` | `http://localhost:5173,http://localhost:4321` | Allowlist CORS (dipisah koma). Origin di luar daftar tidak menerima header CORS. |
| `PORT` | `4321` | Port HTTP. |
| `BRAIN_DB_PATH` | `brain.db` | Lokasi file SQLite. |

> ⚠️ **Mode tidak terotentikasi.** Bila `BRAIN_API_TOKEN` **tidak** disetel,
> REST API berjalan **tanpa autentikasi** (perilaku lokal baseline) dan server
> mencetak peringatan saat start. Mode ini hanya untuk mesin lokal tepercaya.
> Siapa pun yang dapat menjangkau port tersebut dapat melakukan *Selective
> Merge* ke Main Brain. Selalu setel token sebelum menjalankan server di
> jaringan bersama atau server.

Token tidak pernah ditulis ke log, respons error, maupun `audit_logs`.
Perbandingan token memakai perbandingan waktu-konstan.

Perilaku lain:

- Batas body JSON 2 MB (`413` dengan `code: PAYLOAD_TOO_LARGE`).
- JSON rusak → `400` dengan `code: MALFORMED_JSON`.
- Input tidak sesuai skema → `400` dengan `code: VALIDATION_ERROR` dan
  `details[]` berisi `path` + `message`.
- Header keamanan: `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`.
- Aset statis `web/dist` tidak berada di belakang middleware auth `/api/*`.
  Web UI saat ini belum mengirim token (penyesuaian UI dijadwalkan di Fase 9).

## Engine

| Variabel | Default | Fungsi |
| --- | --- | --- |
| `BRAIN_SECRET_STRICT` | `false` | `true` → konten memori yang mengandung pola rahasia **ditolak** (`SecretDetectedError`) alih-alih disensor menjadi `[REDACTED]`. Teks bebas (rationale, deskripsi) selalu disensor, tidak ditolak. |
| `BRAIN_MAX_MEMORY_BYTES` | `65536` | Batas ukuran satu unit memori (Canonical JSON, UTF-8). Melebihi → `MemoryPayloadTooLargeError`. |

Memory Edit Lock memiliki TTL default 30 menit (maks. 24 jam per acquire/renew);
lock kedaluwarsa dibersihkan secara *lazy* dan tercatat sebagai `LOCK_EXPIRED`.

## MCP server (`npm run dev:mcp`)

MCP server berjalan lewat stdio dan memakai `BRAIN_DB_PATH` yang sama.
Tool MCP tidak pernah menyediakan *Selective Merge* ke Main Brain maupun
pembuatan Main Brain (Invariansi 6). Semua output tool dibungkus
*untrusted data framing* (Invariansi 3).
