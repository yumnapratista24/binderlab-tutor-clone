# Manual Penggunaan — BinderLab + Tutor AI (versi riset)

Manual ini menjelaskan alur dari sisi pengguna, dari menyiapkan mata kuliah sampai siswa menerima sesi tutoring.

Ada dua aplikasi yang dipakai bersamaan:

| Aplikasi | Dipakai oleh | Fungsi | Alamat |
|---|---|---|---|
| **BinderLab** (binderstory clone) | Dosen, siswa | Menyiapkan mata kuliah dan asesmen, siswa mengerjakan, penilaian AI, publish skor | https://binderlab-clone-research.up.railway.app |
| **Binder Tutor** (binder-tutor) | Siswa, admin riset | Sesi tutoring AI setelah skor dipublish | https://binderlab-tutor-clone-production.up.railway.app |

Halaman penting:

| Halaman | Alamat |
|---|---|
| Login dosen BinderLab | https://binderlab-clone-research.up.railway.app/auth |
| Login siswa Binder Tutor | https://binderlab-tutor-clone-production.up.railway.app/login |
| Daftar siswa Binder Tutor | https://binderlab-tutor-clone-production.up.railway.app/register |
| Login admin Binder Tutor | https://binderlab-tutor-clone-production.up.railway.app/admin/login |

## Gambaran alur

```
DOSEN (BinderLab)                         SISWA                       TUTOR (Binder Tutor)
─────────────────                         ─────                       ────────────────────
1. Setup kampus, kurikulum,
   mata kuliah, kelas
2. Buat asesmen + rubrik
3. Publikasikan asesmen
   → tunggu "Topik tutor siap"
4. Bagikan tautan pengumpulan ───────▶ 5. Mengerjakan, isi Email
                                          (email yang sama dengan
                                          akun Binder Tutor!)
6. AI menilai jawaban
7. Dosen publikasikan skor ──────────────────────────────────────▶ 8. Sesi tutor dibuat
                                       9. Daftar / masuk ke Binder Tutor
                                          dengan email yang SAMA ──▶ 10. Sesi muncul, mulai tutoring
```

**Aturan terpenting:** siswa harus memakai **email yang sama persis** di formulir jawaban BinderLab dan di akun Binder Tutor. Sesi tutor dikaitkan ke siswa lewat email itu.

---

# Bagian A — Dosen (BinderLab)

## A1. Masuk dan onboarding

1. Buka https://binderlab-clone-research.up.railway.app/auth.
2. Isi **Email** dan **Kata Sandi** (minimal 6 karakter). Klik **Masuk**. Untuk akun baru, klik **Belum punya akun? Daftar**, lalu **Buat akun**.
3. Login hanya lewat email dan kata sandi. Tombol "Lanjutkan dengan Binder" sengaja dimatikan di versi riset.
4. Pada login pertama muncul halaman **Selamat datang di BinderLab** dengan dua pilihan:
   - **Buat Kampus**: isi *Nama Kampus*, *Negara*, *Jenjang Pendidikan*, lalu klik **Buat Kampus**. Pembuat kampus menjadi **admin**.
   - **Bergabung dengan Kampus**: isi *Token Undangan* dari admin, lalu klik **Bergabung dengan Kampus**. Dosen yang bergabung tidak melihat menu "Institusi" dan "Anggota & Akses".

Setelah login, halaman awal adalah daftar **Kelas**. Menu samping:

| Grup | Isi |
|---|---|
| Institusi *(admin)* | Profil, Jenjang Pendidikan, Struktur Organisasi |
| Akademik | Mata Kuliah, Kurikulum & CPL |
| Pembelajaran | Kelas, Tugas & Ujian, Pengumpulan Tugas, Rubrik Penilaian |
| Anggota & Akses *(admin)* | Anggota, Peran & Hak Akses |

## A2. Setup institusi (admin, sekali saja)

| Menu | Yang diisi | Wajib? |
|---|---|---|
| **Institusi → Profil** | Nama Kampus, Negara, Jenjang Pendidikan | Opsional |
| **Institusi → Jenjang Pendidikan** | **Tambah Jenjang**: *Nama* dan *Kode* (keduanya wajib) | Perlu, karena dipakai struktur organisasi dan mata kuliah |
| **Institusi → Struktur Organisasi** | **Tambah**: *Tipe* (Fakultas / Departemen / Program Studi), *Nama*, induk, *Jenjang Pendidikan* | Perlu: kurikulum butuh Program Studi, dosen butuh satu Fakultas |
| **Anggota & Akses → Anggota** | **Tambah Anggota**: *Email*, *Peran* (Dosen / Admin), *Fakultas* (wajib untuk Dosen), lalu **Undang**. Bisa menyalin tautan undangan. | Untuk mengundang dosen lain |
| **Anggota & Akses → Peran & Hak Akses** | Siapa yang boleh mengelola CPL/CPMK: *Semua Dosen* atau *Hanya Tim Kurikulum* | Opsional |

## A3. Kurikulum (CPL dan CPMK)

Menu **Akademik → Kurikulum & CPL → Tambah Kurikulum**.

1. Isi **Nama Kurikulum**, **Program Studi**, **Tahun Ajaran** (awal dan akhir), **Min. SKS lulus**, dan deskripsi.
2. Tambahkan minimal satu **CPL** (nomor dan deskripsi) lewat **Tambah CPL**.
3. Tambahkan **CPMK** (dan **Sub-CPMK** bila perlu) lewat **Tambah CPMK** / **Tambah Sub-CPMK**. Kamu juga bisa mengunggah CSV.
4. Klik **Simpan Draf**, atau **Terbitkan Kurikulum** bila sudah lengkap.

> CPMK harus sudah ada sebelum mata kuliah bisa diterbitkan (lihat A4).

## A4. Mata kuliah

Menu **Akademik → Mata Kuliah → Tambah Mata Kuliah**.

1. Isi **Nama Mata Kuliah**, **Kode Mata Kuliah** (mis. `IF2110`), **Unit Penyelenggara**, **Kurikulum**, **Jumlah SKS**, **Jenjang**, dan **Deskripsi**.
2. Klik **Kaitkan CPMK** untuk memilih CPMK dan Sub-CPMK. Minimal satu wajib.
3. Klik **Simpan Draft**, atau **Terbitkan Mata Kuliah**.

> Mengganti kurikulum pada mata kuliah akan menghapus kaitan CPMK-nya.

## A5. Kelas

Menu **Pembelajaran → Kelas → + Buat Kelas**.

1. Isi **Judul** (satu-satunya yang wajib).
2. **Mata Pelajaran (opsional)**: pilih mata kuliah dari A4. Judul mata kuliah dipakai sebagai konteks untuk topik tutor dan nama mata kuliah di pesan pembuka tutor.
3. Bagian **Mahasiswa** (opsional): isi *Nama lengkap*, *NPM / ID mahasiswa*, *Email*, lalu **Tambah Mahasiswa**, atau **Unggah CSV**. Daftar ini tidak membatasi siapa yang boleh mengumpulkan, karena siapa pun yang punya tautan bisa mengerjakan.
4. Klik **Terbitkan Kelas**.

> Tidak ada pemilihan tutor di kelas. Tutor ditentukan oleh konfigurasi sistem.

## A6. Membuat asesmen

Menu **Pembelajaran → Tugas & Ujian → Buat Asesmen**, pilih kelas, lalu isi tiga tab.

### Tab "Soal"
- Isi **Judul Asesmen**.
- Pilih **Unggah soal**, atau **Tambah manual atau buat soal dengan AI**.
- Tipe soal yang tersedia hanya **Esai**. Jawaban singkat dan pilihan ganda belum tersedia.
- Tiap soal: *Tulis soal di sini*, konteks/instruksi, *Jawaban ideal*, dan opsional *Tautkan ke CPMK & Sub-CPMK*.
- Atur batas waktu lewat pemilih tenggat.

### Tab "Rubrik & Solusi"
- **Izinkan pengumpulan terlambat** (jawaban terlambat diberi tanda *Telat*).
- Pilih **Rubrik** atau **Panduan Penilaian**, lalu pilih satu untuk seluruh asesmen atau terpisah per soal. Metode ini terkunci setelah ada submission yang sudah dinilai.
- Buat lewat **Unggah rubrik**, **Buat dengan AI**, atau **Pilih dari rubrik yang ada**.
- Opsional: **Unggah kunci jawaban**.

### Tab "Penilaian & Umpan Balik"
- **Bahasa Umpan Balik** (default Bahasa Indonesia).
- **Komponen Umpan Balik**: *Apa yang Sudah Baik* dan *Apa yang Perlu Ditingkatkan* bisa dicentang. Poin utama dan rincian per kriteria selalu ada.
- **Waktu Umpan Balik AI**:
  - **Perlu Persetujuan** (default): AI menilai, lalu dosen mempublikasikan skor secara manual.
  - **Langsung**: skor otomatis dipublikasikan setelah AI selesai menilai, sehingga sesi tutor langsung dikirim. Pilih ini hanya setelah "Topik tutor siap" muncul (lihat A7).
- **Instruksi Tambahan** (opsional) untuk AI.

## A7. Mempublikasikan asesmen dan menunggu topik tutor

1. Klik **Publikasikan** (di tab terakhir), atau ubah pill status menjadi **Dipublikasikan**.
2. Jika ada yang kurang, muncul toast **"Belum bisa dipublikasikan: …"** (misalnya soal esai belum punya rubrik).
3. Setelah publish, sistem membuat **topik dan checkpoint tutor** dengan AI di latar belakang. Topik inilah yang nanti dibahas tutor.
4. Tunggu label hijau **"Topik tutor siap"** di bawah pill status. Label ini muncul beberapa saat setelah publish.

> **Jangan bagikan tautan ke siswa sebelum label "Topik tutor siap" muncul**, terutama bila memakai mode **Langsung**. Pada mode itu skor langsung dipublikasikan tanpa mencoba membuat topik yang belum ada.

Kalau label tidak muncul:
- Klik **Publikasikan** lagi atau pilih ulang status **Dipublikasikan**. Hanya cara ini yang memicu pembuatan topik. **Simpan** biasa tidak memicunya.
- Kegagalan pembuatan topik tidak menampilkan pesan error. Penyebab umum adalah saldo AI habis (OpenRouter) atau API key belum benar, jadi hubungi admin riset. Lihat bagian Pemecahan Masalah.
- Topik tidak bisa dilihat atau diedit di BinderLab.

## A8. Membagikan tautan pengumpulan

1. Buka **Tugas & Ujian**. Pada kolom **Tautan Pengumpulan**, klik **Buka** (aktif hanya untuk asesmen yang dipublikasikan). Tombol **Tautan Pengumpulan** di footer editor juga bisa dipakai.
2. Halaman pengumpulan terbuka dengan alamat `…/submit/<kode>`. **Salin alamat itu dari address bar browser.** Belum ada tombol "salin tautan".
3. Bagikan ke siswa lewat saluran apa pun.

## A9. Menilai dan mempublikasikan skor

**Pembelajaran → Pengumpulan Tugas** menampilkan daftar jawaban siswa. Tab **Pengumpulan** dan **Tutoring**, serta filter kelas, asesmen, dan status tersedia di sini.

Status penilaian:

| Status | Arti |
|---|---|
| Dalam Antrean / Penilaian AI… | AI sedang menilai |
| **Dinilai oleh AI** | Siap ditinjau dan dipublikasikan |
| Perlu Persetujuan | Dikembalikan ke draf oleh dosen (lewat menu **Ubah ke Draf**) |
| **Dipublikasikan** | Skor sudah dirilis ke siswa |
| Penilaian Gagal | Penilaian error; gunakan **Nilai ulang** |

Langkahnya:
1. Klik **Tinjau & Nilai** pada submission. Skor dan umpan balik bisa diubah, lalu klik **Simpan**.
2. Klik **Publikasikan Skor** untuk satu submission. Untuk banyak sekaligus, gunakan **Publikasikan nilai** di halaman Pengumpulan Tugas atau **Publikasikan semua nilai** di daftar asesmen.
3. Pesan setelah publish (toast):

| Pesan | Artinya di versi riset |
|---|---|
| **"Skor dipublikasikan ke siswa. Sesi tutor dikirim ke Binder siswa"** | **Berhasil.** Sesi tutor sudah dikirim ke **Binder Tutor** (kata "Binder" di pesan ini hanya teks lama). |
| "Siswa belum punya akun Binder, sesi tutor tidak dikirim" | Email siswa kosong, tidak valid, atau berakhiran `@submit.local`. Akun Binder **tidak** dibutuhkan di versi riset. |
| "Gagal memeriksa akun Binder siswa, sesi tutor tidak dikirim" | Binder Tutor tidak bisa dihubungi saat itu (server mati atau project Supabase sedang di-pause). Publikasikan ulang setelah aktif lagi. |
| "Tutor belum dikonfigurasi, sesi tutor tidak dikirim" | Konfigurasi tutor di server belum lengkap. Hubungi admin riset. |
| Hanya "Skor dipublikasikan ke siswa", tanpa kalimat tentang tutor | Sesi tutor tidak dikirim tanpa peringatan. Penyebab umum: topik belum terbentuk atau tidak ada gap. Lihat Pemecahan Masalah. |

Catatan publish massal: pesan alasan tutor dilewati **tidak ditampilkan**, dan hanya submission berstatus **Dinilai oleh AI** yang ikut diproses.

---

# Bagian B — Siswa

## B1. Mengerjakan asesmen (BinderLab)

1. Buka tautan dari dosen (`…/submit/<kode>`). Tidak perlu login.
2. Isi **Nama lengkap**, **Email**, dan opsional **NIM**.
3. **Email wajib diisi dengan benar, dan harus sama persis dengan email yang nanti dipakai di Binder Tutor** (lihat B2). Huruf besar/kecil dan spasi di ujung tidak berpengaruh, tapi salah ketik berarti sesi tutor tidak akan muncul di akunmu.
4. Klik **Mulai Asesmen**, jawab soal (diketik atau diunggah), lalu **Kirim Jawaban**.
5. Satu email hanya bisa mengumpulkan satu kali per asesmen.
6. Setelah mengirim:
   - Mode *Perlu Persetujuan*: muncul **"Berhasil Dikirim!"**. Nilai baru muncul setelah dosen mempublikasikan.
   - Mode *Langsung*: progres penilaian tampil, lalu hasilnya bisa dilihat.
7. Hasil penilaian dikirim lewat email (tombol **Cek Hasil Penilaian**) bila email dikonfigurasi.

## B2. Mendaftar di Binder Tutor

Lakukan sekali, dengan **email yang sama** seperti di B1.

1. Buka https://binderlab-tutor-clone-production.up.railway.app/register.
2. Isi **Nama**, **Email**, **Password**, lalu centang persetujuan ketentuan.
3. Klik **Daftar**. Tidak ada email konfirmasi, jadi kamu langsung masuk.
4. Kalau sudah punya akun, buka `/login`. Lupa password: **Lupa password?**

Urutan tidak harus kaku:
- **Daftar sebelum skor dipublikasikan** (disarankan): sesi muncul begitu dosen mempublikasikan skor.
- **Daftar sesudahnya**: sesi tetap menunggu atas emailmu. Begitu kamu mendaftar atau masuk, muncul pesan **"N sesi tutor ditautkan ke akun Kakak."**

## B3. Memakai tutor

1. Setelah masuk, halaman **Sesi saya** menampilkan sesi tutor, dikelompokkan per kelas. Kalau kosong: *"Belum ada sesi tutor. Buka tautan dari dosen Kakak atau tunggu hasil assessment berikutnya."* Lihat Pemecahan Masalah bila sesi yang ditunggu tidak muncul.
2. Pilih sesi. Di layar lebar, daftar sesi ada di kiri dan percakapan terbuka di kanan. Di HP, percakapan terbuka di halaman terpisah.
3. Pesan pembuka tutor berisi hasil asesmen dan nilai, lalu mengajak membahas konsep yang belum dikuasai (atau mengajak uji pemahaman kalau tidak ada gap).
4. **Pilih topik** lewat tombol topik di bawah pesan, misalnya *"Ayo mulai dari topik: …"*. Tombol itu mengirim pesan tersebut ke tutor.
5. Tutor membimbing per **checkpoint**: menjelaskan, mengajukan pertanyaan, dan menilai jawabanmu. Jawab dengan kata-katamu sendiri; tutor tidak memberi jawaban langsung dan memeriksa kemiripan dengan penjelasannya.
6. **Kemajuan** terlihat di pil skor di bagian atas (**N/M topik**). Arahkan kursor (atau ketuk) untuk membuka **"Area yang Perlu Difokuskan:"**. Status topik: *Belum dimulai*, *Sedang berjalan*, *Selesai*.
7. Tombol per checkpoint:
   - **Lewati**: melewati checkpoint itu (status *Dilewati*).
   - **Ajukan keberatan**: *"Kirim gap ini ke dosen?"* → **Kirim ke dosen**. Dosen akan meninjau kriteria itu menggantikan tutor (status *Ke dosen*).
8. Setelah semua checkpoint tuntas, atau dilewati, sesi selesai.

**Akses tanpa login:** admin bisa membagikan tautan khusus (`https://binderlab-tutor-clone-production.up.railway.app/t/<token>`) yang langsung membuka satu sesi. Tautan ini bersifat rahasia, jadi jangan dibagikan ke orang lain.

---

# Bagian C — Admin riset (Binder Tutor)

Buka https://binderlab-tutor-clone-production.up.railway.app/admin/login. Isi **Username** dan password admin dari konfigurasi server. Setelah beberapa kali salah dalam waktu singkat, login dikunci sementara dan layar menampilkan hitungan mundur.

Menu admin:

| Menu | Fungsi |
|---|---|
| **Agent** | Mengatur identitas tutor: *Nama*, *Username*, *Avatar URL*, *Deskripsi*, dan **System prompt** (persona). Berlaku langsung di giliran berikutnya untuk semua percakapan. Model tidak diatur di sini. |
| **LLM Profiles** | Mengatur model AI untuk tiga peran: *Model jawaban*, *Model penilai* (judge), *Model verifikasi*. **Profil baru** → pilih model dari katalog OpenRouter (bisa dicari) → **Aktifkan**. Hanya satu profil aktif, dan langsung dipakai di giliran berikutnya. Kosongkan penilai/verifikasi untuk **Pilih otomatis**. *Usaha penalaran* hanya muncul untuk model yang mendukung. |
| **Class Tutors** | Kelas → asesmen → mahasiswa → percakapan. Tab percakapan: **Percakapan** (transkrip), **Status** (status tiap checkpoint, putusan terakhir, alasan keberatan), **Events** (riwayat kejadian), **LLM calls** (model, token, biaya per panggilan). Ada tombol salin **Tautan tutor** dan **Putar token**. |
| **Mahasiswa** | Daftar siswa, jumlah sesi, terakhir aktif, status tautan akun. Bisa mengubah nama dan **Lepas akun**. |
| **Stats** | Jumlah giliran, percakapan baru, biaya LLM, rincian per model, dengan filter tanggal. |

Catatan:
- **Putar token** membuat tautan `/t/…` lama berhenti berfungsi. Tautan baru perlu dikirim ulang.
- **Lepas akun** memutus akun login dari data mahasiswa. Siswa bisa menautkan ulang dengan masuk lagi.
- Mengubah prompt tutor (metode, penilai) dilakukan di kode, bukan di admin. Lihat [PROMPTS.md](PROMPTS.md).

---

# Bagian D — Memantau progres

- **Progres tutoring ada di admin Binder Tutor**, bukan di BinderLab. Tab **Tutoring** di halaman Pengumpulan Tugas (BinderLab) **tidak akan ter-update**: sesinya tercatat, tapi status dan aktivitas gap tidak dikirim balik dari Binder Tutor, sehingga tab itu tetap menampilkan *Menunggu*.
- Untuk melihat siapa sudah mulai, selesai, atau mengajukan keberatan: admin → **Class Tutors** → pilih kelas dan asesmen → daftar mahasiswa. Urutkan dengan **Belum dibaca dulu** atau **Status**.
- Biaya LLM: **Stats** dan tab **LLM calls**.

---

# Pemecahan masalah

| Gejala | Kemungkinan penyebab | Tindakan |
|---|---|---|
| Label **"Topik tutor siap"** tidak muncul | Pembuatan topik gagal diam-diam: saldo AI habis (`AI credits exhausted`), API key belum benar, atau asesmen tidak punya soal | Klik **Publikasikan** lagi. Kalau tetap tidak muncul, minta admin cek saldo dan API key OpenRouter serta log server. |
| Pesan pembuka tutor: *"Tidak ada konsep yang perlu diulang"* padahal nilai rendah (mis. 0/100) | Asesmen **belum punya topik**, sehingga sesi dikirim kosong | Pastikan "Topik tutor siap" muncul, lalu publikasikan ulang skor. Ini kelemahan yang sudah diketahui. |
| Publish sukses, tapi tidak ada kalimat "Sesi tutor dikirim" | Topik belum ada, atau sesi untuk submission itu sudah pernah dikirim | Cek A7, lalu tinjau di admin Binder Tutor apakah sesinya sudah ada |
| Toast "Gagal memeriksa akun Binder siswa…" | Binder Tutor tidak bisa dihubungi | Pastikan Binder Tutor aktif (project Supabase tidak ter-pause), lalu publikasikan ulang |
| Toast "Siswa belum punya akun Binder…" | Email siswa tidak valid atau kosong | Perbaiki email di data submission |
| Siswa tidak melihat sesi di **Sesi saya** | Email di Binder Tutor berbeda dengan email di formulir jawaban, belum login, atau skor belum dipublikasikan | Cocokkan emailnya. Admin: cek menu **Mahasiswa** (cari emailnya) atau salin **Tautan tutor** dari Class Tutors. |
| Siswa mendaftar dengan email yang sudah terdaftar | Akun sudah ada | Gunakan **Masuk** |
| Halaman **"Akun tidak bisa ditautkan"** | Email itu sudah ditautkan ke akun login lain | Hubungi admin untuk **Lepas akun**, lalu masuk kembali |
| Tautan `/t/…` tidak lagi berfungsi | Token diputar oleh admin | Minta tautan baru dari admin |
| Tutor menjawab dengan pesan gagal / tidak merespons | Saldo atau API key OpenRouter bermasalah, atau model tidak tersedia | Admin: cek **LLM Profiles** dan saldo OpenRouter, tab **LLM calls** untuk error |
| Login admin ditolak berulang | Password salah, atau terkunci sementara | Tunggu waktu yang ditampilkan, lalu coba lagi |

---

# Batasan yang diketahui

- **Email hasil penilaian** memiliki tombol *"Diskusi Bareng AI Tutor"* yang (menurut kode) mengarah ke aplikasi Binder, **bukan** ke Binder Tutor. Beri tahu siswa alamat Binder Tutor secara langsung.
- **Tidak ada notifikasi** dari Binder Tutor ke siswa. Siswa perlu membuka Binder Tutor sendiri.
- **Tidak ada konfirmasi email** saat mendaftar. Siapa pun yang mendaftar dengan email siswa lain akan menerima sesi milik email itu. Risiko ini diterima untuk keperluan riset.
- Tab **Tutoring** di BinderLab tidak menampilkan progres (lihat Bagian D).
- Tautan pengumpulan hanya bisa disalin dari address bar, dan topik tutor tidak bisa dilihat atau diedit di BinderLab.
- Hanya soal **Esai** yang tersedia.
- Beberapa teks di BinderLab masih memakai istilah lama ("Binder", "stories edukatif", dan variasi "siswa" / "mahasiswa" / "murid").

---

# Daftar periksa sebelum uji coba dengan siswa

**Dosen**
- [ ] Kampus, kurikulum (CPL dan CPMK), mata kuliah, dan kelas sudah dibuat
- [ ] Asesmen berstatus **Dipublikasikan** dan label **"Topik tutor siap"** muncul
- [ ] Tautan pengumpulan sudah disalin dan dibagikan
- [ ] Siswa diberi tahu alamat Binder Tutor dan diminta memakai **email yang sama**

**Admin**
- [ ] Binder Tutor aktif, dan login admin berhasil
- [ ] Persona di **Agent** dan model di **LLM Profiles** sudah sesuai
- [ ] Saldo OpenRouter cukup
- [ ] Satu percobaan penuh sudah dijalankan: kirim jawaban, nilai, publikasikan skor, daftar di Binder Tutor, dan jalankan satu sesi tutoring
