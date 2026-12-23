# 立體五子棋

在瀏覽器裡玩的 3D 五子棋，與電腦對戰，共有 10 個難度。純靜態網頁，不需要建置步驟。

- 15×15 棋盤，先連成五子（含超過五子）獲勝，沒有禁手
- 可選黑子先手或白子後手，支援悔棋、自動存檔與各難度戰績
- 3D 狐狸對手會依棋局變換表情、說垃圾話（可關閉），台詞在 `js/taunts.js`
- 支援滑鼠、觸控與鍵盤（方向鍵移動，Enter 落子）

## 本機執行

    python3 -m http.server 8000

然後開啟 http://localhost:8000

## 測試

    node --test test/          # AI 與勝負判定
    node test/ladder.js 10 0.1 # 相鄰難度互相對打，檢查強度

## 發布

Settings → Pages → Deploy from a branch，選擇 `main` 與 `/ (root)`。

## 檔案

| 檔案 | 內容 |
| --- | --- |
| `js/ai.js` | 電腦棋力與難度參數（`LEVELS`） |
| `js/main.js` | 棋局流程、3D 場景與操作 |
| `js/rival.js` | 3D 狐狸頭像、表情與說話 |
| `js/taunts.js` | 垃圾話台詞 |
| `vendor/three.bundle.js` | [Three.js](https://threejs.org)（MIT 授權） |
