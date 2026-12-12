---
title: "#43 發布驗收（v4.7.6，ac37538）"
type: validation
status: shipped
updated: 2026-12-04
---

# #43 發布驗收（v4.7.6，ac37538）

## 路由檔案下載量

使用發布版 stats.json，從 main、polyfills、styles 及目標路由入口沿靜態匯入追蹤，同一檔案只計一次。在正式站同源瀏覽器分頁逐檔使用 fetch 的 no-store 模式讀完整回應，再加總 Resource Timing。兩組分別有 18/18、35/35 個檔案回報非零 transferSize。

| 路由 | JS/CSS 檔案數 | 建置原始 bytes | 瀏覽器壓縮內容 encodedBodySize | 瀏覽器傳輸 transferSize |
| --- | ---: | ---: | ---: | ---: |
| 登入 | 18 | 1,667,231 | 383,847 B | 389,247 B |
| 首頁 | 35 | 2,237,246 | 503,413 B | 513,913 B |

此測試量測兩組路由所需的靜態檔案。已登入首頁的真實導覽還會載入資料、圖片、字型等，表內未計入。另一次一般登入頁導覽觀察到同一組 18 個檔案全數命中快取。逐套件前後差異見同目錄 issue-43-bundle-comparison.json；initial 從 2,542,989 B 降到 1,667,231 B，預算設定無變動。

## 首次繪製

正式站未登入進入根路徑，自動轉至 /Login。兩筆主程式重新下載樣本的 FCP 為 700、1,340 ms，三筆暖快取為 232、88、88 ms。另由使用者在 Chrome 讀取根路徑導覽的 FCP 為 1,160 ms（初始與當前路徑皆為 /，未另記登入狀態變化與快取）。無舊版同條件時間基準。

## 登入與權限

在 ChromeHeadless、獨立 Auth 與 Firestore Emulator（demo-issue43）執行一次驗收案例。建立暫存使用者、銷毀並以同名 Firebase app 重新初始化，等待 authStateReady，確認回復相同 UID。實際呼叫應用程式 guards：已登入可進受保護頁、從登入頁導回首頁；一般角色被 adminGuard 導回首頁、admin 角色通過；signOut 後受保護頁導向 /Login。案例通過。測試期間 AngularFire 對既有 guard 內的 getDoc 呼叫印出 injection-context 警告。

## 推播

- 現有單元測試以替身驗證拒絕授權、允許後呼叫 getToken、已授權且已 opt-in 才恢復訂閱、明確停用後維持 opt-out。
- 以正式站下載的 firebase-messaging-sw.js 執行背景回呼，替代 Firebase 接收端與系統通知 API。一般 payload 與空 payload 均傳入預期的標題、內文至 showNotification。這是回呼驗證，尚無真實 FCM 到裝置的投遞結果。
- README 明定裝置通知與登入分離。UserService.logout 呼叫 signOut，保留裝置訂閱；明確停用才進入 disableNotifications 解除訂閱。v4.7.5 到 v4.7.6 的通知服務、登出服務與 worker 均無差異。若要求每次登出撤銷 token，須先確認是否變更現行產品行為。

## 自動驗證

單元測試 548 通過、87 跳過。evaluation Firestore Emulator 整合測試 77 通過。app 與 spec TypeScript 檢查通過。版本、lockfile、README 與 CHANGELOG 隨 v4.7.6 發布。正式瀏覽器發送及接收推播仍需有權限的測試裝置與接收者。
