疲労管理アプリ BASELINE の実装を継続してください。サブエージェント方式（superpowers:subagent-driven-development）で実行中です。

## 場所

- 作業ディレクトリ: `C:\Users\reond\OneDrive\Antigravity\fatigue-app`
- ブランチ: `feat/mvp`（main には出さない。公開は Task 22 で私が判断する）
- 計画: `docs/superpowers/plans/2026-08-03-baseline-mvp.md`（全22タスク）
- 設計書: `docs/superpowers/specs/2026-08-03-fatigue-app-design.md`
- 台帳: `.superpowers/sdd/2026-08-03-baseline-mvp/progress.md` ← **進捗の正はここ**

**パスの注意**: セッションの作業ディレクトリが `C:\Users\reond\OneDrive\Antigravity`（fatigue-app の
**親**）になっていることがある。その場合、上記の相対パスはすべて `fatigue-app/` を頭に付ける必要が
ある（例: `@fatigue-app/docs/superpowers/plans/...`）。まず `pwd` で起点を確認すること。
なお `.superpowers/` は .gitignore で除外されているため `@` では参照できない。読むときは
Read ツールに絶対パスを渡すこと。

## 最初にやること

1. 台帳を読む。`Task N: complete` のタスクは**再実行しないこと**
2. `git log --oneline` と `git status` で実際の状態を確認
3. `npm test` が緑（203件）であることを確認してから次に進む

## 進捗

**Task 1〜16 完了**（全レビュー承認、UI は私がブラウザ実測で確認済み）。テスト203件。
残り: Task 17（ホーム/ダッシュボード）、18（履歴）、19（週次）、20（設定）、21（仕上げ）、22（公開）。

## 確定済みの裁定（蒸し返さない）

- レディネス重みは `reallocateWeights` 内で正規化する（絶対値合計が常に 1.00）
- 推奨規則7は帯（35 ≤ readiness < 50）。同じ指標から派生する規則は互いに排他
- ACWR は記録日数28日目（`diffDays === 27`）から出る。最古の記録日が1日目
- CMJ のベースライン中央値に、評価対象の最新測定値自身を含めない
- 下肢ボリューム基準値は記録日数56日未満のあいだ `null`。`lowerVlHistory` は7日窓が
  記録期間内に完全に収まる日だけで構成する（ゲートの56は変えない）
- CSS は `tokens.css` に集約（画面ごとの CSS ファイルを作らない）
- `RouteName` は6値（`checkin` を含む）。**下タブは5項目**で `nav.ts` の `NAV_ROUTES` だけが決める
- `normalizeStore` を通った `Store` は `types.ts` の宣言と実行時の形が一致する（この不変条件で
  永続化層は閉じた。フィールド単位の指摘を再度掘り返さない）
- `saveStore` は例外を投げず `SaveResult` を返す。`main.ts` の `setSaveErrorHandler(showToast)`
  が失敗を拾うので、**呼び出し側は戻り値を無視してよい**
- ID は `newId()`（`src/core/id.ts`）を使う。`crypto.randomUUID()` を直接使わない
- **jsdom は導入しない**。DOM を要するコードの自動テストは書かず、私（コントローラ）が
  ブラウザで実測して担保する

## 進め方

各タスク: ブリーフ抽出 → 実装者に投げる → レビュー資料生成 → レビュー → 必要なら修正周回 → 台帳に記録。
スクリプトは `C:\Users\reond\.claude\plugins\cache\claude-plugins-official\superpowers\6.2.0\skills\subagent-driven-development\scripts\` の `task-brief` / `review-package` / `sdd-workspace` を bash で使う。

**モデル**: 実装者は計画にコードが全部あるタスクなら haiku、統合や判断が要るタスクは sonnet。
レビュアーは sonnet 以上（haiku は出力言語が混線した実績あり）。

**全サブエージェントのプロンプトに必ず入れる一文**:
「あなた自身が Read/Edit/Write/Bash で作業すること。他のエージェントに委譲しないこと（Agent ツールを呼ばないこと）」
← これを入れないと、実装せずに入れ子の `Agent(...)` をテキスト出力して終了する事故が起きた。

**レビュアーへの指示のコツ**: 数式は手で展開させ、境界値はテストではなく実装の比較演算子から
直接トレースさせる。テストが渡していない入力を自分で考えさせる。これで「テストが全部緑なのに
間違っている」バグが複数見つかっている。ただし**判定基準を明示すること** —
「個人用ツールで悪意ある攻撃者は想定しない。手編集や別バージョンのファイルによる事故を防げれば十分」
と書かないと、指摘が無限に深掘りされて修正周回が終わらない。

**UI タスクの実装者プロンプトに必ず入れる**:
- Step のうち「ブラウザで検証する」は**やらせない**（開発サーバも起動させない）。私が行う
- **保存ハンドラで送信ボタンを `disabled` にしないこと**。同期完結なら二重送信は起こりえず、
  `disabled` はフォーカスを body に落とすだけ（`false` に戻しても復帰しない）。
  非同期を挟む場合のみ可、その際は再有効化後に `focus()` で戻す
- 入力要素の `font-size` は16px以上（iOS の自動ズーム防止）、タップ領域は44x44以上
- `src/main.ts` の既存配線（`tokens.css` の import、`setSaveErrorHandler(showToast)`、
  `renderScreen` の分岐、`onRouteChange(render)`、`renderNav` 併置）を消させない

## ブラウザ検証の手順（コントローラが毎回やる）

`preview_start` の `name` は **`baseline-dev`**。
注意: プレビューツールが読む launch.json は**ワークスペース root**
（`C:\Users\reond\OneDrive\Antigravity\.claude\launch.json`）で、fatigue-app 配下のものではない。
root には既存の `static`（python http.server、静的配信なので main.ts が動かず白画面になる）が
あるので、必ず `baseline-dev` を名指しすること。

毎回見る項目: 全ルートが例外なく描画されるか / 下タブが5項目のままか / コンソールエラー0件 /
横スクロールなし / font-size 16px未満なし / タップ44px未満なし / 保存→再読み込みで値が残るか /
保存後にフォーカスを失わないか（`focus()` してから `click()` しないと観測できない）。

## 私に聞くべきこと / 聞かなくていいこと

- 計画自体が矛盾している指摘（plan-mandated）は私に判断を仰ぐ
- 計画の単なる誤記や、テストとコードの食い違いでテスト側が正しい場合は、あなたの判断で直して台帳に記録
- タスクの合間に「続けていいですか」は不要。最後まで進めてよい
- 応答は日本語で

## 残り

Task 17 でようやく Task 13 のグラフが画面に出る（「線の高さの比がそのまま ACWR」が
実際に見えるところなので実測を厚めに）。Task 22 の公開前に、記録データが git に混入して
いないことの確認と、リポジトリ作成・push は私がやる。
