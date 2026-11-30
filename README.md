# KEHAI · Peak Drive Desk

USDJPY 1分スキャルの**手動執行デスク**。サインは Peak Drive、学習はリスク制御のみ。常勝は保証しません。

## Peak Drive（確定スタック）

- **トリガー**: UT Bot + SSL + WaveTrend + DI + RSI
- **フィルタ**: ADX≥24/28 · HTFオフ · ニュース／スプレッド／急変ガード
- **決済**: SL12 / TP24 · hold75 · BE+12→+2 · 日次ロス上限36p
- **学習脳**: 休場・日次キャップ・BE のみ（フォワード検証 BRAIN_NEAR）
- **監視のみ**: Fusion票・原油/日経/ダウ/VIX/DXY/米10年/金・ペア順位

## デスク機能

- 巨大売|買 · ライブBBO（あれば）· チャートに TP/SL/BE
- 約定値入力 → ズレ自動計算 · ジャーナル JSON/CSV · 週次レビュー
- 運用チェックリスト · Session Score（今週/2週）

## 検証メモ

- Dukascopy 2026 Jan–Oct ウォークフォワード: static ≈ brain（日次 ~1.5p）
- 攻撃的な ADX/セッション自動停止はエッジを削るためオフ

## 開発

```bash
npm install
npm run dev
npm test          # ゲート / 決済 / Peakロック回帰
npm run fetch:live   # public/live + meta 鮮度
npm run fetch:news
npm run build
```

運用手順は [docs/OPERATOR.md](docs/OPERATOR.md)。レートが古いと新規エントリーを自動停止します。

## ロードマップ

1. ブローカー実板＋実約定ログ（`FillLog` / `VITE_BROKER_BOARD_URL`）
2. コスト込み固定日次レポート（`npm run report:daily`）
3. 発注の半自動（ワンクリック→API）
4. UI洗練／マルチ銘柄／高度な学習

## ライブレート

biquote（bid/ask）+ Twelve / CI tick フォールバック。GMO板そのものではないので、約定はブローカー側で最終確認してください。
