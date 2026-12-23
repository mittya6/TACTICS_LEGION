# CLAUDE.md

このプロジェクトで作業する AI（Claude Code 等）への指示。

## 実装前の必須手順

1. `adr/` フォルダの ADR を**すべて読む**こと。ADR はこのゲームの「決まり事」であり、決定の理由と捨てた案が書かれている
2. これから行う変更が、どの ADR にも**逸脱していないか確認**すること
3. 変更が ADR と矛盾する場合:
   - 勝手に ADR を書き換えたり、黙って逸脱した実装をしたりしない
   - 矛盾する ADR の番号と内容を挙げて、作業依頼者に報告し、指示を仰ぐ
   - 決定を覆すことが決まったら、新しい ADR を追加し、古い ADR のステータスを `Superseded by ADR-NNNN` に更新する（ADR 本文の履歴は消さない）
4. 実装の過程で新しい大きな決定（仕様・操作・構成に関わるもの）をしたら、`adr/README.md` の運用ルールに従って ADR を1枚追加し、一覧表も更新すること

## その他の規約

- ESLint を通すこと。`eslint-disable` の追加や complexity 上限の引き上げで回避しない
- ゲームデータは `data/*.json` に置き、コードへ直書きしない
- 変更後は `RUN_LOG.md` に作業内容を追記すること
- TACTICS LEGIONをagent-browserで試すときは、開いた直後・最初のクリックの前に agent-browser eval "AUDIO_SETTINGS.set('master', 0)" を実行して無音にしてから操作して。設定はlocalStorageに残るので、終わったら AUDIO_SETTINGS.set('master', 1) で戻して。