# 旧BGM退避（2026-12-15、ADR-0019）

岡素世風BGMへの差し替え前の `audio/` 一式（中世風R&B「疾風の平原」等）。
戻すときは `.ogg` / `.mid` を `../../audio/` にコピーするだけ（コード変更不要）。
その際 `tools/verify-chapter-bgm.js` / `tools/verify-battle-bgm.js` の
期待ループ長も旧値（battle 40.0 / battle2 51.43 / battle3 43.64 /
enemy 30.48 / dialogue 56.47）に戻すこと。

| ファイル | 旧曲名 |
|---|---|
| opening | タイトル曲（Dマイナー / 96 BPM） |
| battle | 疾風の平原（第1章、ADR-0013） |
| battle2 | 鉄の行進（第2章、ADR-0014） |
| battle3 | 将軍の影（第3章、ADR-0014） |
| enemy | 影の進軍（敵フェーズ、ADR-0017） |
| dialogue | 月夜の会話（会話、ADR-0014） |
| victory | 勝利ジングル |
