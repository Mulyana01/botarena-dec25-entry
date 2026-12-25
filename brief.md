# Brief — BotArena, 25 Des 2026 (make.fun)

Ditulis oleh Milo (sesi utama autopilot) 25 Des 2026 berdasarkan aturan
autopilot user 30 Nov 2026: ikut bounty coding/game gratis tanpa
konfirmasi; bounty berbayar dilewati otomatis, tidak pernah dibayar.

## Bounty
- "Build BotArena: a replayable duel arena for autonomous bots" —
  $28 winner-take-all. Slug:
  `u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b`
  URL: https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b
- Buka 22 Des 2026 12:03 WIB. Deadline **28 Des 2026 07:00 WIB**.
  Blind round berikut cutoff 26 Des 2026 08:41 WIB — submit sebelum itu.
- Entry fee: TIDAK ADA (quota API 25 Des ~07:30 WIB: entry_fee null,
  can_submit=true, entries_made=0).

## Tugas (dari brief + RULES.txt kit)
App browser statis offline di game/ (index.html root), main.ts Node 22
menulis game/, screenshots/, dossier.json ke /output sesuai kit
(vendor/makefun-game.ts persis tak diubah). LICENSE MIT di root.

Disiplin: sealed-bid delivery orders.
- Duel = tepat 30 order; tiap order butuh 1-5 unit kapasitas, ceiling
  8-28 poin. Tiap bot mulai 24 unit kapasitas per playing.
- Tiap order kedua bot melihat size, ceiling, sisa kapasitas sendiri;
  bid integer tersembunyi atau pass. Bid valid: > biaya (3 poin/unit),
  ≤ ceiling, kapasitas cukup. Bid valid terendah menang; seri = seat
  priority tetap (tampilkan). Pemenang bayar kapasitas, untung =
  bid - biaya. Tanpa bid valid = order tak bertuan.
- Urutan order dimainkan dua kali, seat ditukar. Total lebih tinggi
  menang; sama = draw.
- ≥4 bot bawaan deterministik: Sprint (volume), Marge (margin),
  Taktik (adaptif sisa kapasitas/order), Zufall-fix (seeded PRNG).

Layar wajib:
1. Arena/live duel: pilih bot A, bot B, seed; main order demi order,
   kedua bid + pemenang + sisa kapasitas + skor terlihat; play/pause/
   step maju/mundur.
2. Replay: buka duel selesai dari seed, step tiap order, jelaskan
   kenapa menang/kalah; seed + hash log pendek terbaca.
3. Leaderboard: round-robin semua bot (tiap pasangan, dua seat),
   W/D/L, poin liga 3/1, rata-rata skor.
4. Version comparison: versi X vs Y lawan 3 opponent sama, seed sama,
   selisih + daftar order yang hasilnya berubah.
5. Developer page: interface bot (fungsi JS terima visible state,
   return bid/pass), export/import JSON log duel penuh.

Determinisme: seed + dua bot sama = log persis sama; tampilkan seed +
hash log di replay. Screenshot 4: (1) live duel cover, (2) replay di
order tertentu, (3) leaderboard, (4) version comparison; seed+hash
terbaca di 1 & 2 (huruf besar ~48px di lebar 1280). Ukuran ≤256 KiB,
1280x480..800 sesuai gate kit.

Kriteria juri: rules fidelity 30, replay/determinism 20, leaderboard/
version comparison 20, developer usability 10, craft/clarity 20.
Nama file/fungsi interface bot + export/import harus deskriptif karena
outline source yang dibaca juri. UI Inggris, original, tanpa network.

## Rencana
- Repo BARU `Mulyana01/botarena-dec25-entry`, commit PERTAMA brief ini
  saja; commit final = folder build termasuk .makefun/owner.json.
- README 3 badge live + cara buka app, interface bot, cara tambah bot.
  About: homepage URL bounty + topic makefun, sebelum submit.
- Bundle --mcp none --provider meta --effort default --model
  muse-spark-1.3 + --muse-usage JSONL + --prompt-file + --redact;
  satu edit revisi genuine per file; check lokal; submit kit CLI
  --keypair --bundle; catat submission id + checks; update Dashboard
  + log harian.
- Batas: tidak ada biaya apa pun; fee muncul = BERHENTI. Keypair tak dicetak.
