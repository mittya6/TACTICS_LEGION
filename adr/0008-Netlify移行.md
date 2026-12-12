# ADR-0008: 公開先を GitHub Pages から Netlify へ移行する

- ステータス: Accepted
- 日付: 2026-12-12

## 決定

- 本番公開先を GitHub Pages から Netlify へ移行する
- リポジトリ直下に `netlify.toml` を置き、`publish = "."`（ビルド工程なし、ADR-0004 のまま）を明示する
- main への push で本番デプロイ、プルリクエストごとに Deploy Preview（プレビューURL）が自動発行される運用にする
- GitHub Pages は Netlify 側の動作確認（アセット・音楽・顔グラ）が取れるまで残し、確認後に無効化する

## 理由

- GitHub Pages はリポジトリにつき公開元が1つだけで、PRごとのプレビューURLを標準では出せない
- Netlify は Deploy Preview が標準機能で、ワークフローの保守や公開元切り替えが不要。運用者の手作業が最初のサイト追加1回で済む
- Claude Duet など複数エージェントが開発に加わる場合、「PRで出してプレビューで確認してからマージ」という流れと相性がいい

## 捨てた案

- GitHub Actions で `pr-preview/pr-番号/` 配下に公開する方式: ワークフロー2本の保守が必要で、本番公開が「pushしたら即」から「Actions経由で約1分後」に変わる
- プレビュー専用リポジトリを別に作る方式: リポジトリが増えて管理が分散する
- 本番は Pages のまま、プレビューだけ Netlify にする方式: 公開先が2つに分かれる。本番ごと移行する方が単純
