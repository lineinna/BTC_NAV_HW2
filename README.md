# BTC NAV Tracker (GitHub Pages)

這是一個可直接部署到 GitHub Pages 的靜態網站，會用 CoinGecko API 取得 BTC/USD 價格，計算每日 NAV，並用「日頻率」折線圖觀察指標隨時間變化。

## NAV 計算式

\[
\text{NAV} = 717{,}131 \times \text{BTCPrice(USD)} + 2.25\text{B} - 10.6\text{B}
\]

- BTC 數量：717,131 BTC
- Cash：2.25B USD
- Liabilities：10.6B USD

## 使用的 API

- BTC/USD 現價（依題目指定）
  - `GET https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd`

## 本機預覽

直接用瀏覽器打開 `index.html` 即可（不需任何安裝）。

> 注意：若你的瀏覽器對 `file://` 取用外部資源有限制，建議用 VSCode / Cursor 的 Live Server 或任何簡單靜態伺服器開啟。

## 部署到 GitHub Pages

1. 在 GitHub 建立一個新 repo（例如 `btc-nav`）
2. 把這個資料夾的檔案全部 push 上去
3. 進入 GitHub repo 的 Settings → Pages
4. Build and deployment：
   - Source：Deploy from a branch
   - Branch：`main` / `master`（看你用哪個）與 `/ (root)`
5. 等待部署完成，GitHub 會給你一個 Pages 網址

## 資料儲存方式

- 每天首次（或你按下刷新）取得 BTC 價格後，會把當天的 NAV 記錄到瀏覽器的 `localStorage`
- 同一天多次更新會覆蓋同一天的資料點（維持 daily 粒度）
- 可用 UI 下載 CSV 或清空歷史資料

