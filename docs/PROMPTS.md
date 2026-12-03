# Prompt tutor — cara membaca dan mengubahnya

Dokumen ini menjelaskan di mana setiap prompt tutor berada, bagaimana prompt dirakit per giliran, dan langkah aman untuk mengubahnya (termasuk untuk keperluan riset). Semua path relatif ke root repo.

> Status saat ini: prompt **tersebar** di beberapa file dan **tidak tercatat versinya** per percakapan. Lihat [Catatan untuk riset](#catatan-untuk-riset) sebelum menjalankan eksperimen. Rencana penyatuan ada di `../tutor-standalone-plan/PROMPT-ASSESSMENT.md`.

## 1. Tiga panggilan LLM dalam satu giliran

| Panggilan | Fungsi | Konteks yang dilihat model |
|---|---|---|
| **REPLY** | Balasan tutor ke siswa (streaming) | system prompt lengkap + riwayat chat (maks. 20 pesan / 40.000 karakter) |
| **JUDGE** | Menilai apakah jawaban siswa memenuhi checkpoint | hanya system judge + 1 pesan berisi deskriptor, soal, jawaban awal, jawaban giliran ini — **tanpa** transkrip/persona |
| **VERIFY** | Menyusun pertanyaan cek pemahaman / uji checkpoint | hanya system verify + 1 pesan berisi deskriptor, soal, penjelasan terakhir |

Pada fase tertentu (verifikasi/uji dan pilihan topik berikutnya) balasan tutor berupa **teks tetap** tanpa memanggil REPLY.

Model untuk tiap panggilan diatur di admin → **LLM Profiles** (reply / judge / verify).

## 2. Cara system prompt REPLY dirakit

Dirakit ulang setiap giliran (`server/services/tutor/TutorTurnService.ts`, memakai `buildDmSystem` di `server/lib/ai/promptTiers.ts:49`):

```
system (stabil, di-cache)                     systemTail (berubah tiap giliran)
1. REPLY_FORMATTING_LINE                      6. currentTimeLine (waktu + timezone)
2. PLATFORM_CONTENT_POLICY_LINE               7. STATUS GAP (buildGapStateBlock)
3. Persona  ← admin "Agent settings"          8. Instruksi fase (phaseInstructionText)
4. TUTORING_POLICY_V1 (+ addendum)
5. Konteks kelas
```

Pemisahan `system` / `systemTail` penting untuk prompt caching: ubah teks yang statis di bagian 1–5, jangan memasukkan hal yang berubah per giliran ke sana.

## 3. Inventaris prompt

| # | Lokasi | Nama | Peran | Dipakai |
|---|---|---|---|---|
| 1 | `server/lib/ai/promptTiers.ts:1` | `REPLY_FORMATTING_LINE` | aturan format balasan | REPLY |
| 2 | `server/lib/ai/promptTiers.ts:4` | `PLATFORM_CONTENT_POLICY_LINE` | keamanan konten & anti prompt-injection | REPLY |
| 3 | DB `bots.system_prompt` (admin → Agent settings) | persona | kepribadian & gaya bicara | REPLY |
| 4 | `server/lib/tutor/tutorPolicy.ts:86` | `TUTORING_POLICY_V1` | **metode tutoring** (aturan utama) | REPLY |
| 5 | `server/lib/tutor/tutorPolicy.ts:138` | `TUTORING_CLOSE_LOOP_ADDENDUM` | aturan pertanyaan cek pemahaman | REPLY (bila aktif) |
| 6 | `server/lib/tutor/tutorPolicy.ts:155` | `TUTORING_CHALLENGE_ADDENDUM` | aturan uji checkpoint (`NUXT_TUTOR_CHALLENGE_ENABLED`) | REPLY (bila aktif) |
| 7 | `server/lib/tutor/tutorPromptTier.ts:99` | `buildClassContextTier` | konteks kelas | REPLY |
| 8 | `server/lib/ai/promptTiers.ts:9` | `currentTimeLine` | waktu sekarang | REPLY (tail) |
| 9 | `server/lib/tutor/tutorPromptTier.ts:256` (+ `STATUS_LABELS` `:30`) | `buildGapStateBlock` | status checkpoint terkini | REPLY (tail) |
| 10 | `server/lib/tutor/tutorPromptTier.ts:63` | `phaseInstructionText` (15 fase) | instruksi spesifik fase | REPLY (tail) |
| 11 | `server/lib/tutor/tutorJudge.ts:101` / `:129` | `JUDGE_SYSTEM_PROMPT` / `buildJudgeUserMessage` | **kriteria lulus checkpoint** | JUDGE |
| 12 | `server/lib/tutor/tutorJudge.ts:184` | `GENERIC_MISSING_PHRASE` | isi `missing` cadangan → masuk STATUS GAP | REPLY (tak langsung) |
| 13 | `server/lib/tutor/tutorVerification.ts:27` / `:62` | `VERIFICATION_SYSTEM_PROMPT` / `buildVerificationUserMessage` | penyusun pertanyaan cek | VERIFY |
| 14 | `server/lib/tutor/tutorVerification.ts:41`, `:55` | `VERIFICATION_ASK_INTRO`, `CHALLENGE_ASK_INTRO` | balasan tetap | tanpa LLM |
| 15 | `server/lib/tutor/tutorNextTopic.ts:52-64` | teks topik berikutnya | balasan tetap | tanpa LLM |
| 16 | `server/lib/tutor/tutorConversationState.ts:196` | `composeTutorOpening` | pesan pembuka (bila handoff tidak membawa teks) | masuk riwayat REPLY |
| 17 | `server/lib/tutor/tutorPolicy.ts:175-193` | `TUTOR_*_MESSAGE` (4) | pesan saat gagal / kelas nonaktif | tanpa LLM |

## 4. Mengubah persona (tanpa deploy)

1. Login `/admin/login` → **Agent settings**.
2. Edit **System prompt** → simpan. Berlaku di giliran berikutnya untuk **semua** percakapan, termasuk yang sedang berjalan.

Persona tidak bisa mengubah metode tutoring: `TUTORING_POLICY_V1` sengaja menyatakan aturan platform menang bila bertentangan dengan persona.

## 5. Mengubah prompt di kode

1. Edit konstanta/fungsi di tabel §3.
2. Bila mengubah metode (#4–#6), naikkan `TUTORING_POLICY_VERSION` di `server/lib/tutor/tutorPolicy.ts:20` (mis. `"v3"` → `"v4"`) dan sesuaikan `tests/server/lib/tutor/tutorPolicy.test.ts` yang mengunci nilainya.
3. Jalankan `pnpm test`. **Golden test akan gagal — itu disengaja.** `tests/server/golden/strings.test.ts` mengunci teks agar byte-identik dengan binderr_be (`tests/fixtures/golden/binderr_be-strings.json`). Perbarui entri yang kamu ubah di file JSON itu. **Jangan** menjalankan `scripts/extract-golden.ts`; skrip itu mengambil ulang teks dari binderr_be dan menimpa perubahanmu.
4. Uji manual: `pnpm dev`, jalankan beberapa giliran tutoring, cek transkrip, status gap, dan log panggilan LLM di admin.
5. `pnpm typecheck && pnpm test && pnpm build`, commit, deploy. Prompt di kode baru aktif setelah deploy.

## 6. Bagian yang tidak boleh diubah sembarangan

Kode membaca output atau bergantung pada kata-kata berikut. Mengubahnya bisa membuat siswa terus dianggap belum lulus atau melihat pesan "belum bisa menilai".

- **Kontrak output judge**: kalimat `Balas HANYA JSON: {"verdict": "...", "missing_elements": [...], "confidence": ...}` (`tutorJudge.ts:119`). Kunci JSON, `CONFIDENCE_THRESHOLD = 0.6` (`tutorJudge.ts:68`) dan retry dipakai kode.
- **Kontrak output verify**: `Balas HANYA JSON: {"question": "..."}` (`tutorVerification.ts:39`), panjang 10–800 karakter, ditolak bila 8 kata berurutan sama dengan penjelasan tutor/soal.
- **Input judge** dibatasi `JUDGE_INPUT_KEYS` (`tutorJudge.ts:59`) — jangan menambahkan transkrip atau persona ke judge (judge sengaja "buta").
- **Angka di teks policy** ("Giliran 3", "maksimal 3") ditulis langsung, tidak diambil dari `TUTORING_POLICY.max_turns` / `TUTORING_CHALLENGE_ATTEMPT_CAP`. Bila mengubah batas di kode, ubah juga teksnya (dan sebaliknya).
- **Guardrail anti-mencontek** (n-gram 8 kata) dan tangga eskalasi petunjuk mengasumsikan aturan di `TUTORING_POLICY_V1`.
- **`PLATFORM_CONTENT_POLICY_LINE`** berisi perlindungan anti prompt-injection.
- **Nama tombol UI** yang disebut di policy (mis. "Ajukan keberatan") harus tetap sama dengan teks tombol di UI.
- **Daftar 15 fase** di `phaseInstructionText` — boleh ubah teksnya, jangan menambah/menghapus fase tanpa mengubah state machine.

## Catatan untuk riset

Keterbatasan saat ini yang perlu diketahui sebelum membandingkan varian prompt:

1. **Versi prompt tidak dicatat.** `TUTORING_POLICY_VERSION` tidak disimpan di mana pun saat runtime, dan tabel `llm_calls` hanya menyimpan model, token, biaya, latensi, status — tanpa versi/hash prompt atau profil LLM. Hasil percakapan tidak bisa ditelusuri ke varian prompt yang dipakai.
2. **Tidak dikunci per percakapan.** Mengubah persona, policy, atau LLM profile langsung berlaku untuk percakapan yang sedang berjalan, sehingga satu percakapan bisa memakai dua varian.
3. **Belum ada mekanisme varian berdampingan** (A/B per kelas atau per siswa) — semua siswa memakai prompt yang sama.
4. **Isi pesan terenkripsi** di database (`agent_messages`); ekspor transkrip untuk analisis harus lewat aplikasi dan perlu anonimisasi + izin etik.

Cara kerja sementara yang aman sampai fitur di atas dibangun: jalankan satu varian per periode/kohort, catat manual tanggal deploy + commit + `TUTORING_POLICY_VERSION` + LLM profile yang aktif, dan jangan mengubah prompt di tengah periode.

Rencana perbaikan (modul prompt tunggal, prompt set per percakapan, `prompt_hash` di `llm_calls`, penugasan varian per kelas/siswa, ekspor data) dibahas di `../tutor-standalone-plan/PROMPT-ASSESSMENT.md`.
