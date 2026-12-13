# More Unified Memory AI (MUM)

### Brain Branch Explorer — ONE BRAIN. MANY AI BRAINS.

> **Version Control System untuk Perkembangan Pengetahuan dan Memori AI**
>
> "Satu pusat ingatan, banyak versi AI yang berkembang secara independen."

MUM (More Unified Memory AI) adalah sistem version control untuk memori AI.
Berbeda dari aplikasi memori AI biasa yang hanya menyimpan satu sumber memori
bersama secara statis, MUM memungkinkan setiap AI memiliki **cabang
pengetahuannya sendiri** — lengkap dengan checkpoint, riwayat perubahan,
perbandingan (diff), dan penggabungan (merge) kembali ke memori utama,
persis seperti Git bekerja untuk kode, tetapi diterapkan pada pengetahuan dan
konteks AI.

Fitur inti sekaligus identitas produknya adalah **Brain Branch Explorer**:
visualisasi interaktif pohon percabangan memori AI (mirip GitKraken / Plastic
SCM untuk kode), tempat pengguna melihat evolusi "otak" setiap AI secara
visual.

> **Status proyek:** Fase konsep & fondasi. Dokumentasi ini adalah referensi
> utama konsep produk dan arsitektur. Base app belum dirilis — panduan cara
> pakai di bawah menggambarkan alur kerja target produk yang akan
> diimplementasikan, dimulai dari fondasi data (lihat [Roadmap](#roadmap)).

## Daftar Isi

- [Ringkasan](#ringkasan)
- [Cara Pakai](#cara-pakai)
- [Konsep Inti](#konsep-inti)
- [Brain Branch Explorer](#brain-branch-explorer)
- [Arsitektur](#arsitektur)
- [Pemetaan SCM ke AI Memory](#pemetaan-scm-ke-ai-memory)
- [Peraturan Sistem](#peraturan-sistem)
- [Contoh Lengkap](#contoh-lengkap-unity-urp-vs-hdrp)
- [Roadmap](#roadmap)
- [Status Proyek](#status-proyek)
- [Lisensi](#lisensi)

## Ringkasan

| Aspek | Konsep Lama: Unified AI Memory | Konsep MUM: Brain Branch Explorer |
| --- | --- | --- |
| Cara kerja | Berbagai AI membaca satu memori bersama secara statis | Setiap AI punya cabang pengetahuan sendiri, bisa berevolusi dan digabungkan kembali |
| Peran AI | Konsumen/pengguna memori | Kontributor aktif perkembangan memori |

Dengan model ini, setiap AI spesialis (misalnya Developer AI, Research AI,
Experiment AI) mewarisi pengetahuan dari **Main Brain**, bekerja secara
terisolasi di cabangnya, menyimpan progres sebagai **Memory Checkpoint**, lalu
mengajukan perubahan untuk digabungkan secara selektif ke Main Brain melalui
**Brain Diff Viewer** dan **Selective Merge**.

## Cara Pakai

Bagian ini adalah panduan alur penggunaan sehari-hari. Bahkan sebelum
aplikasinya selesai, alur ini adalah kontrak perilaku yang harus dipenuhi
implementasinya.

### Analogi singkat (1 menit)

Bayangkan kamu memimpin proyek pembuatan game:

- **Main Brain** = Buku Pedoman Resmi proyek di meja utama. Semua keputusan
  final ada di sana.
- **AI Variant (Branch)** = Buku Catatan Kerja milik masing-masing spesialis
  (programmer, peneliti, eksperimen). Di halaman depannya tertulis: *"Ikuti
  semua isi Buku Pedoman Resmi v1.0, kecuali yang saya coret atau tambahkan
  di buku ini."*
- **AI Working Context** = Meja Kerja aktif saat AI sedang berdiskusi dan
  berpikir bersamamu.
- **Memory Checkpoint** = Stempel tanggal & catatan progres setiap kali satu
  pekerjaan beres.
- **Brain Diff Viewer** = Halaman perbandingan yang menyorot bagian mana saja
  yang berbeda antara buku catatan spesialis dan Buku Pedoman Resmi.
- **Memory Merge** = Keputusanmu sebagai pemimpin proyek untuk menyalin hasil
  kerja yang bagus dari buku catatan spesialis ke Buku Pedoman Resmi versi
  berikutnya.

### Alur kerja end-to-end

```text
[1. MAIN BRAIN v1.0] (Pusat fakta & aturan utama)
│
├── Buat Cabang ──► [2. AI VARIANT] (Misal: Developer AI)
│                          │
│                          ▼
│                   [3. AI WORKING CONTEXT] (Diskusi, coding, tambah/ubah memori lokal)
│                          │
│                          ▼
│                   [4. MEMORY CHECKPOINT] (Simpan progres + alasan perubahan)
│                          │
│                          ▼
│                   [5. BRAIN DIFF VIEWER] (Bandingkan dengan Main Brain: Add / Update / Conflict)
│                          │
│                          ▼
│                   [6. SELECTIVE MERGE] (Pilih perubahan valid & selesaikan konflik)
│                          │
▼                          │
[7. MAIN BRAIN v1.1] ◄─────────────┘ (Pengetahuan utama ter-update, sejarah v1.0 tetap aman)
│
└── Sinkronisasi ke Cabang Lain (Follow Main / Pinned Snapshot / Manual Sync)
```

### Langkah demi langkah

**Langkah 1 — Siapkan Main Brain**

Masukkan informasi inti proyekmu (misalnya: nama proyek, engine Unity URP,
daftar karakter, target platform, gaya visual). Simpan sebagai checkpoint awal
(Main Brain v1.0). Main Brain adalah *single source of truth* — tidak boleh
diubah sembarangan oleh AI mana pun; perubahan hanya masuk lewat review dan
merge selektif.

**Langkah 2 — Buat AI Variant sesuai kebutuhan**

- **Developer AI** dengan mode *Follow Main* untuk pekerjaan coding rutin yang
  harus selalu sejalan dengan proyek utama.
- **Research AI** dengan mode *Pinned Snapshot* jika kamu ingin riset mendalam
  pada kondisi proyek tertentu tanpa terganggu perubahan mendadak.
- **Experiment AI** dengan mode *Manual Sync* / *Independent* untuk uji coba
  ekstrem (misalnya tes pindah ke Godot atau tes Unity HDRP) tanpa takut
  merusak memori utama.

Cabang baru tidak menyalin seluruh database memori. Ia mewarisi Main Brain
melalui **referensi snapshot** (pointer), lalu hanya menyimpan *delta*
perubahan lokalnya sendiri — ringan dan terisolasi sempurna.

**Langkah 3 — Bekerja & simpan checkpoint**

Mulai berdiskusi atau mengerjakan tugas di dalam cabang yang sesuai (AI
Working Context). Semua temuan baru tercatat dulu sebagai *uncommitted
changes* sehingga bisa ditinjau sebelum disimpan permanen. Setiap kali ada
keputusan penting atau hasil yang rapi (misalnya: sistem combat selesai
dirancang), simpan sebagai **Memory Checkpoint** dan beri judul singkat,
contoh: `"Optimized combat architecture"`. Checkpoint otomatis menyimpan
metadata audit: siapa pembuatnya, waktu, daftar memori yang berubah
(Add/Update/Delete), alasan perubahan, dan asal branch.

**Langkah 4 — Tinjau perubahan di Brain Diff Viewer**

Buka Brain Branch Explorer, pilih cabang yang ingin digabungkan, lalu buka
Brain Diff Viewer terhadap Main Brain. Periksa daftar perubahan: mana yang
*New Memory*, mana yang *Update*, mana yang *Conflict*.

**Langkah 5 — Lakukan Selective Merge**

Centang hanya memori yang benar-benar ingin dijadikan standar proyek. Untuk
item yang *Conflict* (misalnya URP vs HDRP), pilih apakah tetap pakai URP,
pindah ke HDRP, atau biarkan HDRP hanya di cabang eksperimen. Setelah merge
selesai, Main Brain otomatis naik versi (v1.1) — tanpa menghapus v1.0.

**Langkah 6 — Gunakan rollback jika diperlukan**

Jika arah desain berubah atau ada memori keliru yang terlanjur masuk, buka
riwayat checkpoint di Brain Branch Explorer dan kembalikan (rollback) ke
checkpoint sebelumnya.

### Cheat sheet pengambilan keputusan

| Situasi yang kamu hadapi | Fitur / mode yang sebaiknya dipakai |
| --- | --- |
| Ingin mencoba ide ekstrem tanpa takut merusak konteks utama | Buat branch Experiment AI (Mode: Independent / Manual Sync) |
| Ingin AI coding selalu tahu update terbaru dari desain proyek | Gunakan branch Developer AI (Mode: Follow Main) |
| Ingin riset yang konsisten berdasarkan versi desain tertentu | Gunakan branch Research AI (Mode: Pinned Snapshot) |
| Ingin memastikan tidak ada AI lain yang mengubah aturan inti | Aktifkan Memory Edit Lock pada topik memori tersebut |
| Ingin tahu apa saja yang berubah sebelum menggabungkan | Buka Brain Diff Viewer |
| Hanya ingin mengambil 1 dari 5 temuan AI ke memori utama | Gunakan Selective Merge |
| AI mulai kacau atau salah kaprah setelah beberapa sesi | Lakukan Rollback ke Memory Checkpoint terakhir yang sehat |

## Konsep Inti

### Main Brain

Pusat pengetahuan utama dan *single source of truth* bagi seluruh AI dan
proyek. Menyimpan memori terverifikasi seperti aturan proyek, arsitektur
teknis, keputusan desain, lore, hingga preferensi pengguna. Tidak dapat
diubah secara sembarangan; perubahan hanya masuk melalui review dan
*Selective Merge*.

### AI Variant (Cabang AI Independen)

Setiap AI Variant — Developer AI untuk coding, Research AI untuk riset,
Experiment AI untuk uji coba — memiliki karakteristik:

- Mewarisi ingatan Main Brain melalui referensi snapshot.
- Memiliki instruksi dan memori khusus sesuai domain kerjanya.
- Berkembang secara independen tanpa merusak stabilitas Main Brain.
- Dapat mengikuti pembaruan Main Brain sesuai mode sinkronisasi yang dipilih.
- Dapat mengajukan perubahan (pull/merge request) untuk digabungkan kembali ke
  Main Brain.

### AI Working Context

Lapisan konteks aktif saat pengguna berinteraksi dengan sebuah AI Variant.
Semua temuan baru, revisi ide, atau catatan sementara AI dicatat dulu sebagai
*uncommitted changes* sehingga bisa ditinjau sebelum disimpan permanen.

### Memory Checkpoint

Titik simpan permanen yang merekam sekumpulan perubahan memori beserta
alasannya. Setiap checkpoint otomatis menyimpan metadata audit (lihat
[Audit Trail](#5-audit-trail)) dan mendukung *rollback* instan ke checkpoint
sebelumnya apabila AI mulai menyimpan asumsi yang keliru.

### Memory Edit Lock

Terinspirasi dari *file locking* pada aset binary di Plastic SCM. Digunakan
untuk mengunci entitas memori yang sensitif atau krusial (misalnya: standar
arsitektur inti, kontrak API, atau aturan utama cerita) agar tidak diubah
bersamaan oleh dua cabang AI yang berbeda. Cabang lain tetap bisa membaca
memori tersebut, tetapi tidak bisa memodifikasinya sebelum kunci dilepas.

### Brain Diff Viewer

Instrumen inspeksi semantik yang menampilkan perbandingan perubahan
pengetahuan antara dua cabang secara visual dan ringkas. Perubahan
dikelompokkan ke dalam empat status:

- **New Memory (Add)** — pengetahuan baru yang belum ada di cabang tujuan.
- **Updated Memory (Update)** — revisi terhadap memori yang sudah ada.
- **Archived/Deleted Memory (Delete)** — pengetahuan lama yang diarsipkan atau
  tidak lagi berlaku.
- **Conflict** — dua cabang mengubah fakta yang sama secara bertentangan
  (misal Unity URP vs Unity HDRP).

### Selective Memory Merge & Conflict Resolution

Penggabungan tidak bersifat "ambil semua atau tolak semua". Pengguna dapat
memilih memori mana saja yang ingin dimasukkan ke Main Brain. Jika muncul
konflik, sistem menampilkan perbandingan berdampingan dan menyediakan opsi
resolusi:

- **Keep Main** — pertahankan fakta di Main Brain.
- **Accept Branch** — ganti dengan fakta baru dari cabang AI.
- **Combine / Edit Manual** — gabungkan kedua konteks menjadi satu memori baru
  yang akurat.
- **Keep Isolated** — biarkan tetap berbeda karena memang hanya berlaku untuk
  cabang eksperimen.

### Mode Sinkronisasi

| Mode | Cara kerja |
| --- | --- |
| Follow Main | Cabang otomatis menerima pembaruan terbaru dari Main Brain. Jika ada perubahan yang berpotensi konflik dengan memori lokal cabang, sistem menahannya dan meminta konfirmasi pengguna. |
| Pinned Snapshot | Cabang dikunci pada versi Main Brain tertentu (misal v1.0) agar hasil riset atau pengujian tetap stabil dan tidak terganggu perubahan terbaru. |
| Manual Sync | Pengguna menentukan secara manual kapan cabang menarik pembaruan dari Main Brain. |
| Independent | Cabang berjalan sendiri tanpa sinkronisasi otomatis (dipakai untuk eksperimen ekstrem). |

## Brain Branch Explorer

Antarmuka sistem ini dirancang bukan sekadar daftar AI atau struktur folder
memori, melainkan visualisasi interaktif pohon percabangan menyerupai
GitKraken atau Plastic SCM, di mana fokus utamanya adalah memetakan riwayat
evolusi otak AI secara visual. Melalui model interaksi ini, pengguna dapat
memilih cabang tertentu, meninjau checkpoint historis, membandingkan delta
memori terhadap Main Brain, serta melakukan merge — mentransformasi orkestrasi
AI menjadi pengalaman presisi layaknya manajemen repositori perangkat lunak.

Ilustrasi struktur cabang & checkpoint:

```text
MAIN BRAIN (Primary — Central knowledge repository)
Main Brain v1.0 — 142 memories · 18 checkpoints
├── Developer AI (Coding knowledge · 37 additional memories · Mode: Follow Main)
│   Latest checkpoint: Optimized combat architecture (3 memory changes · Not merged)
├── Research AI (Research knowledge · 21 additional memories · Mode: Pinned Snapshot)
└── Experiment AI (Experimental knowledge · 12 additional memories · Mode: Independent)
Status Ringkas Global: 3 active variants · 1 pending merge
```

## Arsitektur

### 1. Unit memori atomik

Setiap potongan pengetahuan disimpan sebagai objek terstruktur (bukan sekadar
teks panjang acak):

| Field | Penjelasan |
| --- | --- |
| Memory ID | Identitas unik permanen untuk melacak perubahan dari waktu ke waktu |
| Topic / Key | Kategori atau subjek fakta (misal `rendering_pipeline`, `combat_architecture`) |
| Content | Isi pengetahuan atau aturan yang dipahami AI |
| Status | `Active`, `Modified`, atau `Archived` |
| Origin & Version | Branch pembuat, ID Checkpoint, timestamp, dan referensi versi sebelumnya |

### 2. Pewarisan berbasis referensi (Reference-Based Inheritance)

Saat sebuah cabang baru dibuat (misalnya Developer AI) dari Main Brain,
sistem tidak menduplikasi seluruh database memori. Cabang baru hanya menyimpan
penunjuk referensi ke snapshot Main Brain yang menjadi induknya, ditambah
layer delta untuk memori spesifik buatannya sendiri.

Saat pengguna mengaktifkan Developer AI, sistem menyusun konteks aktifnya dari
dua lapisan secara real-time:

- **Base Layer (Read-Only)** — referensi ke snapshot Main Brain (misal Main
  Brain v1.0 berisi 142 memori).
- **Delta Layer (Read/Write)** — lapisan perubahan lokal milik Developer AI
  (misal +37 memori tambahan, 1 update, 0 delete).

Ketika AI membaca memori tentang `rendering_pipeline`, sistem mengecek Delta
Layer terlebih dahulu. Jika ada versi lokal (misal Unity HDRP), versi lokal
itulah yang dipakai. Jika tidak ada di Delta Layer, sistem otomatis membaca
dari Base Layer (Main Brain). Dengan cara ini memori tetap ringan, cepat, dan
terisolasi sempurna.

Isolasi (*Memory Isolation*) bersifat ketat: tiap cabang memiliki boundary
agar tidak mengubah Main Brain secara tidak terencana, dan informasi yang
saling bertentangan atau spesifik domain dapat berjalan paralel secara
independen.

### 3. Diff, deteksi konflik & merge

Operasi merge mendukung tiga manipulasi status memori secara modular:

| Operasi | Fungsi & ruang lingkup |
| --- | --- |
| Add | Menambahkan node pengetahuan baru ke dalam memori induk |
| Update | Memperbarui konteks, instruksi, atau fakta yang sudah ada |
| Delete | Menghapus entitas fakta atau menandainya sebagai terarsip (soft-delete) |

Mekanisme deteksi konflik dan merge bekerja dalam tiga langkah:

1. Sistem mengambil titik awal (base snapshot) saat cabang dibuat.
2. Sistem membandingkan daftar perubahan di Main Brain sejak titik awal
   tersebut dengan daftar perubahan di cabang AI.
3. Jika hanya cabang yang menambah memori baru (misal Combat Architecture),
   perubahan ditandai **Add** dan aman digabungkan. Jika Main Brain dan cabang
   sama-sama mengubah memori yang sama (misal Unity Rendering) dengan isi
   berbeda, perubahan ditandai **Conflict** dan meminta keputusan pengguna di
   Brain Diff Viewer.

Setelah disetujui, sistem membuat checkpoint baru di Main Brain (misal Main
Brain v1.1) tanpa menghapus v1.0.

### 4. Pilar arsitektur inti

| Pilar | Peran |
| --- | --- |
| Unified Memory Engine | Lapisan penyimpanan dasar yang menjadi repositori pengetahuan terpusat |
| Brain Branch Explorer | Lapisan presentasi dan navigasi visual percabangan pengetahuan AI |
| Memory Version Control | Mesin pencatat checkpoint, riwayat mutasi, dan rollback instan |
| Brain Diff & Merge | Mesin analitik untuk mendeteksi divergensi semantik serta resolusi konflik multi-cabang |
| Universal AI Connectivity | Protokol integrasi antarmuka eksternal berbasis MCP (Model Context Protocol) |

### 5. Audit trail

Setiap mutasi data memori dicatat dengan metadata terstruktur guna mendukung
kebutuhan compliance, auditabilitas, dan fungsi rollback:

| Metadata | Penjelasan |
| --- | --- |
| Actor Identity | Siapa yang memicu atau menyetujui perubahan (AI agent atau human-in-the-loop) |
| Timestamp | Waktu tepat modifikasi dilakukan |
| Diff Payload | Rincian unit memori spesifik yang mengalami perubahan |
| Commit Rationale | Alasan atau konteks mengapa perubahan pengetahuan tersebut dilakukan |
| Source Origin | Cabang asal tempat perubahan tersebut pertama kali diinisiasi |

## Pemetaan SCM ke AI Memory

Inti filosofi produk ini adalah mengambil kekuatan Version Control dari dunia
pengembangan perangkat lunak (seperti Plastic SCM) — bukan untuk mengontrol
versi file semata, melainkan untuk mengontrol perkembangan ingatan,
pengetahuan, dan konteks AI.

| Konsep SCM | Padanan di AI Memory App | Penjelasan peran |
| --- | --- | --- |
| Repository | Main Brain | Pusat ingatan, fakta utama, dan pengetahuan inti proyek |
| Workspace | AI Working Context | Ruang kerja aktif tempat AI membaca, berpikir, dan menyusun perubahan memori sementara |
| Branch | AI Variant | Cabang perkembangan AI spesialis (misal Developer AI, Research AI, Experiment AI) |
| Changeset | Memory Checkpoint | Titik simpan permanen yang merekam sekumpulan perubahan memori beserta alasannya |
| Lock | Memory Edit Lock | Penguncian memori kritis agar tidak diubah bersamaan oleh dua AI Variant |
| Merge | Memory Merge | Proses menggabungkan perubahan memori dari cabang ke Main Brain secara selektif |
| Branch Explorer | Brain Branch Explorer | Peta visual interaktif seluruh cabang AI, checkpoint, dan riwayat evolusi pengetahuan |

## Peraturan Sistem

### Peraturan SCM proyek

- **Satu Produk Besar = Satu Repository.** Seluruh disiplin kerja (kode, 3D,
  animasi, audio, dokumentasi) yang membangun satu produk wajib disatukan
  dalam satu repository.
- **Produk Berbeda = Repository Terpisah.** Jangan mencampur dua produk dengan
  siklus rilis berbeda dalam satu repository yang sama.
- **Pemisahan berdasarkan produk, bukan divisi.** Perbedaan bidang pekerjaan
  tidak otomatis menjadi alasan untuk memecah repository.
- **Wajib file locking untuk aset binary.** Aset yang tidak bisa di-merge
  otomatis (seperti `.blend`, animasi, scene binary) wajib dikunci sebelum
  diedit.

### Peraturan arsitektur AI memory

- **Main Brain bersifat terlindungi (protected).** Tidak ada AI Variant yang
  boleh menimpa Main Brain secara langsung tanpa melalui mekanisme Merge.
- **Isolasi mutlak antarbranch.** Eksperimen di satu AI Variant tidak boleh
  memengaruhi AI Variant lain sebelum masuk ke Main Brain dan disinkronkan.
- **Pewarisan berbasis referensi.** Cabang baru wajib mewarisi Main Brain
  melalui referensi snapshot, bukan duplikasi mentah seluruh database memori.
- **Wajib checkpoint dengan alasan jelas.** Setiap perubahan penting harus
  dibungkus dalam Memory Checkpoint dengan pesan/alasan yang menjelaskan apa
  yang berubah dan mengapa.
- **Wajib diff sebelum merge.** Setiap pengajuan merge wajib melewati
  pemeriksaan di Brain Diff Viewer untuk memastikan tidak ada fakta keliru
  atau konflik tersembunyi.
- **Merge bersifat selektif.** Hanya pengetahuan yang sudah teruji dan relevan
  secara global yang boleh di-merge ke Main Brain. Catatan eksperimen gagal
  cukup disimpan di cabangnya atau diarsipkan.
- **Kunci memori kritis saat revisi besar.** Aktifkan Memory Edit Lock pada
  topik inti saat sedang dilakukan perombakan besar agar tidak terjadi
  tumpang tindih konteks.
- **Jangan menghapus sejarah (soft-delete first).** Memori yang sudah tidak
  berlaku sebaiknya ditandai sebagai `Archived` (bukan dihapus permanen tanpa
  jejak) agar riwayat keputusan tetap bisa diaudit dan di-rollback.

## Contoh Lengkap: Unity URP vs HDRP

Skenario: Main Brain menetapkan Unity URP sebagai standar grafis proyek.

1. **Main Brain v1.0** berisi aturan inti, termasuk `rendering_pipeline` =
   "Unity URP digunakan sebagai rendering pipeline utama."
2. **Developer AI** dibuat dengan mode *Follow Main*. Di cabangnya, ia menguji
   Unity HDRP untuk eksperimen pencahayaan — perubahan ini hanya hidup di
   Delta Layer milik Developer AI. Main Brain dan cabang lain tidak terpengaruh
   (isolasi).
3. **Experiment AI** secara terpisah menguji alur migrasi logika ke Godot
   Engine, juga terisolasi.
4. Developer AI juga menambahkan memori baru `combat_architecture` (formula
   dan diagram arsitektur combat), lalu menyimpan checkpoint *"Optimized
   combat architecture"*.
5. Saat merge diajukan, Brain Diff Viewer menunjukkan:

   | Topik Memori | Status | Kondisi di Main Brain | Modifikasi di Developer AI |
   | --- | --- | --- | --- |
   | Unity Rendering | Conflict | Unity URP digunakan sebagai rendering pipeline utama | Unity HDRP sedang diuji untuk eksperimen pencahayaan |
   | Combat Architecture | New Memory | (Belum terdaftar di Main Brain) | Menambahkan formula dan diagram arsitektur combat baru |

6. Pengguna menyelesaikan konflik rendering (misalnya: tetap pakai URP sebagai
   standar, HDRP tetap *Keep Isolated* di cabang eksperimen) dan menyetujui
   `combat_architecture` masuk ke Main Brain lewat *Selective Merge*.
7. Hasilnya: **Main Brain v1.1** terbit dengan pengetahuan baru, sementara
   Main Brain v1.0 tetap aman sebagai riwayat dan bisa di-rollback kapan pun.

## Roadmap

Fase awal tidak disarankan langsung berfokus pada implementasi UI visual.
Prioritas pengembangan diarahkan pada pemodelan skema fondasi data:

- **Fase 1 — Fondasi data:** mendefinisikan representasi atomik dari sebuah
  unit memori, merancang pewarisan berbasis referensi (pointer-based
  inheritance), dan mengembangkan algoritma pendeteksi konflik semantik
  otomatis.
- **Fase 2 — Mesin versi:** Memory Checkpoint, audit trail, rollback, Brain
  Diff berbasis tiga-arah (base snapshot vs Main Brain vs branch), dan
  Selective Merge.
- **Fase 3 — Brain Branch Explorer:** visualisasi pohon cabang dan checkpoint
  di atas fondasi yang sudah stabil.
- **Fase 4 — Universal connectivity:** integrasi AI eksternal melalui MCP
  (Model Context Protocol).

Keberhasilan standardisasi fondasi ini akan mempercepat integrasi Brain Branch
Explorer ke tingkat operasional, menempatkan sistem ini sebagai perangkat
lunak infrastruktur mandiri — bukan sekadar pelengkap klien chat.

## Status Proyek

- Saat ini: konsep produk & arsitektur terdokumentasi di README ini.
- Belum ada: base app, instalasi, maupun rilis yang dapat diunduh.
- Langkah berikutnya mengikuti [Roadmap](#roadmap), dimulai dari Fase 1
  (fondasi data).

## Kontribusi

Kontribusi terbuka untuk pengembangan fondasi MUM. Prinsip yang sama dengan
produknya berlaku juga untuk pengembangannya: perubahan penting sebaiknya
jelas alasannya, dapat ditinjau lewat diff, dan tidak merusak "Main Brain"
(main branch) tanpa review.

## Lisensi

Proyek ini dilisensikan di bawah [Apache License 2.0](LICENSE).

---

*Dokumen konsep: "Brain Branch Explorer — Konsep Produk & Arsitektur".*
*ONE BRAIN. MANY AI BRAINS.*
