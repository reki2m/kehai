# KEHAI · Peak Drive Desk

USDJPY 1分スキャルの**個人用プロダクトデスク**。売らないが、売れる水準の運用品質を目標にする。

- サインは **Peak Drive Heavy 50**（50枚固定・本数制限なし）
- 銘柄は **ドル円・ユロ円・ユロドル・オージー円**（同一Peakフィルター・推奨板から手動切替）
- 執行は **GMO 手打ち**（API発注なし・意図的）
- 学習はリスク制御のみ（常勝保証なし）

## 完成定義（プロダクト）

| 必須 | 内容 |
|------|------|
| デスク画面 | Peak WAIT/BUY/SELL · 鮮度 · ズレ · 日次ロス · 約定記録 |
| 板 | GMO想定スプレッド（**0.2はドル円のみ**・他銘柄は表準拠 · 無料BBOは使わない） |
| 記録 | Session Score + 約定ログ + 本日レポート（コスト込み） |
| 分離 | チャート列 / デスク列 · WAIT と関連の二重スクロール |
| ラボ | Fusion・ペア順位・過去成績は **ラボ** タブのみ（エントリー禁止） |

## Peak Drive Heavy 50（確定）

- **サイズ**: 50枚固定（1万通貨×50 · 約¥5,000/p）
- **トリガー**: UT Bot + SSL + WaveTrend + DI + RSI
- **フィルタ**: ADX≥24 · cool20 · ATR≥1.6 · HTFオフ · ニュース／急変ガード
- **時間**: **平日24時間**（土日休場・正午枠なし）
- **本数**: 制限なし（Peak品質+coolのみ）
- **決済**: SL12 / TP24 · hold75 · BE+12→+2 · 日次ロス上限 **12p（1R≈6万円）**
- **学習脳**: cool · 休場 · 日次キャップ · BE

## 使い方

```bash
npm install
npm run dev
npm test
npm run fetch:live
npm run fetch:news
npm run report:daily -- --fills kehai-fills.json --spread 0.2
```

運用手順は [docs/OPERATOR.md](docs/OPERATOR.md)。

## データ注意

レートは biquote / Twelve / CI フォールバック。**GMO板そのものではない**。約定はブローカー側で最終確認し、デスクに実約定値を記録する。
