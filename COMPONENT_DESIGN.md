# 网页各组件与系统设计文档（COMPONENT_DESIGN）

本文档直接对照当前最新版 `index.html`（`249,885` 字节 / `94` 个函数）源码编写，提供所有 DOM ID、常量 Schema、状态字段与关键函数索引。

## 1. 总体布局壳层与 3 个主 Tab

- **主容器**：`<main id="main-content" class="px-3.5 pt-3 space-y-3.5">`，初始化期间内嵌可见 loading 占位 `#init-loading-fallback`。
- **全局异常兜底**：`#fatal-error-banner` 捕获未处理 `error` / `unhandledrejection`，避免白屏静默失败。
- **底部/顶部提示**：`#toast`（`showToast()`）。
- **3 个主 Tab（`state.activeTab`）**：
  - `"itinerary"` → `renderItinerary()`（每日双层时间轴 + 天气 + 流冰 + 退改提醒 + 当日/明日贴士）
  - `"bookings"` → `renderBookings()`（航班总览 + `TICKETS` 13 项 + `HOTELS` 10 家，含 `state.bookingFilter` 筛选）
  - `"transit"` → `renderTransit()`（11 段 `CORRIDORS` 交通走廊天气与停运监测）
- **渲染总控**：`render(opts)` 支持 `{ preserveScroll, skipDateScroll }`。在 `preserveScroll && savedScrollY > 0` 时临时锁定 `main.style.minHeight = main.offsetHeight + "px"`，防止 DOM 重绘瞬间高度塌陷导致页面跳回顶部。

## 2. 顶部导航与日期条组件

- **关键 DOM ID**：`#header-subtitle`、`#header-friend-badge`（仅 `friend: true` 的 `02/11–02/24` 显示）、`#btn-jump-today` / `#btn-jump-label`、`#cloud-sync-dot` / `#btn-cloud-sync`、`#ai-key-dot` / `#btn-ai-settings`、`#auth-btn-label`、`#date-dropdown`、`#date-strip`。
- **日期条横向滚动**：`scrollActiveDateIntoView()` 仅计算 `#date-strip` 的水平 `scrollLeft` 并调用 `strip.scrollTo({ left, behavior })`。**严禁使用 `element.scrollIntoView()`**，否则会触发页面纵向回顶。

## 3. 天气卡片与流冰监测卡片

- **Open-Meteo 天气**：`getWeatherForCityDate(cityKey, dateStr)` 缓存至 `state.weatherCache`，使用 `weatherCodeToText()` 转换 WMO 天气代码，城市坐标来自 `CITIES`。
- **流冰监测卡片（`#drift-ice-slot`）**：
  - 触发日期：`DRIFT_ICE_DATES = ["2027-02-21", "2027-02-22", "2027-02-23", "2027-02-24"]`。
  - 函数：`fetchDriftIceWeather()`、`assessDriftIceWind()`、`windDegToCompass()`、`runAiDriftIceCheck()`、`parseAiDriftIce4Day()`、`driftStatusBadge()`、`renderDriftIceCardHtml()`、`renderDriftIceCompactHtml()`、`updateDriftIceSlots()`。
  - 缓存：`DRIFT_ICE_CACHE_KEY`，同步到 Firebase `driftIce` 路径。

## 4. 交通停运预警卡片（`CORRIDORS`）

- **注意实际常量名**：源码中为 **`CORRIDORS`**（11 段，并非 `TRAFFIC_ROUTES`）：
  `l-0213-hokuto`、`l-0214-hokuto`、`l-0215-sapporo`、`l-0217-otaru`、`l-0218-asahikawa`、`l-0219-biei`、`l-0220-sunrise`、`l-0221-kushiro-shiretoko`、`l-0223-ryuhyo`、`l-0224-kushiro`、`l-0226-sl`。
- **单段字段**：`{ id, date, dateLabel, title, mode, cityKey, refBasis, roadNote }`。
- **核心函数**：`fetchLiveCorridorWeather()`、`evaluateCancellationRisk()`、`runAiTransitStatus()`、`parseAiCorridorStatuses()`、`renderTransit()`。
- **刷新按钮**：`#btn-refresh-transit`；状态缓存至 `AI_TRANSIT_CACHE_KEY`（`"jp2027_ai_transit"`）并同步至 Firebase `trafficAi`。

## 5. 退改截止提醒卡片（`#deadline-advisor-slot`）

- **函数**：`renderDeadlineAdvisor(matchingDeadlines)`、`renderAiDeadlineBox()`、`runAiDeadlineAdvice(deadlineDate)`。
- **动态显隐规则**：
  ```js
  const remainingDeadlines = [...new Set(
    HOTELS.filter(h => h.cancelDeadline >= state.selectedDate).map(h => h.cancelDeadline)
  )].sort();
  if (remainingDeadlines.length === 0) { slot.innerHTML = ""; slot.classList.add("hidden"); return; }
  ```
- **双币种显示**：`DoubleTree SFO` 单独标注 `$153.58 USD`，其余 9 家北海道酒店以 `CAD` 汇总统计（`$2,822.70 CAD`）。

## 6. 双层时间轴组件

- **数据源**：`DAYS`（22 天，126 个节点）优先被 `state.aiTimelines[date]` 覆盖（仅在用户主动采纳重排或餐厅后写入）。
- **核心函数**：`renderItinerary()`、`renderTagBadge()`、`buildGoogleMapsUrl()`、`renderMapButtons()`、`isMealNode()`、`extractTimeHHMM()`。
- **节点交互分离**：
  - 一级节点标题为纯 `<div>`，**不可点击跳转 Google Maps**。
  - 地图按钮由 `renderMapButtons()` 依据 `mapsLocations`（优先，64 个节点）或 `mapsQuery` 渲染。
  - 若节点含 `aiMealDetail`，点击标题触发 `openSavedMealDetail(dateStr, idx)` 打开餐厅详情弹窗。

## 7. 票务与酒店管理页（`bookings` Tab）

- **`TICKETS`（13 项）**：覆盖 `AC 572`、`UA 875`、`ZG 022`、各段 JR 特急、巴士、破冰船、流冰漫步、独木舟及 SL 蒸汽火车。支持 `status`、`openDate`、`cancelDeadline`、`link`、`hasSecret` 字段。
- **`HOTELS`（10 家）**：覆盖 `2027-02-05` 至 `2027-02-26`，支持 `usd` / `cad` 双币种与 `cancelDeadline` 追踪。

## 8. 全部 5 个弹窗组件

| 弹窗 DOM ID | 关键子元素与函数 | 核心设计说明 |
|---|---|---|
| `#restaurant-modal` | `#meal-modal-body`、`#meal-time-input`、`#meal-location-input`、`#meal-custom-input`、`#btn-meal-locate`；`openMealModal()` / `runAiMealRecommend()` / `renderMealModal()` / `applySelectedMeal()` | 含 `16` 个 `MEAL_TAGS` 组合筛选；配图使用 `ja/en.wikipedia.org` `prop=pageimages&gsrnamespace=0` + `38` 项 `DISH_JA_MAP`；`<img>` 带 `referrerpolicy="no-referrer"` 与 `onerror="this.style.display='none'"`；异步图加载完成重绘时保留 `#meal-modal-body.scrollTop`；顶部展示 `mealSources` 外链与 Google Maps/官网说明 |
| `#replan-modal` | `#replan-spots-list`、`#replan-result`、`#replan-followup-box`、`#replan-followup-input`、`#replan-hard-box`、`#btn-run-replan`；`openReplanModal()` / `runAiReplan()` / `applyAiReplan()` / `toggleReplanFollowup()` / `cancelAiReplan()` | 强制展示新旧时间轴对比预览 + 3 个操作按钮（替换 / 追问重新生成 / 取消），禁止静默覆盖 |
| `#auth-modal` | `#auth-modal-body`、`#input-auth-user`、`#input-auth-pass`、`#btn-auth-unlock`、`#auth-error-msg`；`openAuthModal()` / `submitAuthLogin()` / `logoutAuth()` | Web Crypto `PBKDF2`（`AUTH_PBKDF2_ITERATIONS = 120000`）+ `AES-GCM 256-bit` 前端解密 |
| `#ai-settings-modal` | `#input-gemini-key`、`#select-gemini-model`、`#btn-save-ai-key`、`#btn-clear-ai-key`、`#btn-toggle-key-vis`；`openAiSettingsModal()` | 仅保存至浏览器本地 `localStorage`（`jp2027_gemini_key` / `jp2027_gemini_model`），绝不同步云端 |
| `#cloud-sync-modal` | `#cloud-sync-status-bar`、`#input-fb-url`、`#input-fb-room`；`openCloudSyncModal()` / `saveAndTestCloudSync()` / `disconnectCloudSync()` | 配置与测试 Firebase RTDB 地址和 `roomId` |

## 9. Firebase Realtime Database 云同步架构

- **默认配置**：`DEFAULT_FIREBASE_CONFIG = { databaseURL: "https://hokkaido-trip-2fcb8-default-rtdb.asia-southeast1.firebasedatabase.app", roomId: "hokkaido-2027" }`。
- **配置存储**：`localStorage["jp2027_firebase_config"]`。
- **同步子路径（`pushToCloud(subPath, data)`）**：`timelines/{date}`、`driftIce`、`trafficAi`、`aiNotes/{date}`、`aiTomorrow/{date}`、`checkedItems`。
- **防抖防跳顶**：`pullAllFromCloud(silent = true)` 每 45 秒轮询一次，拉取后对比 `JSON.stringify`；**数据未变更直接跳过重绘**，有变更时传入 `{ preserveScroll: true, skipDateScroll: true }` 锁定 `window.scrollY`。

## 10. Gemini API 服务层（7 个主调用全量联网）

- **统一函数**：`callGeminiApi(promptText, useSearchGrounding = true)`
- **模型选项**：默认 `gemini-3.5-flash-lite`；下拉菜单可选 `gemini-3.8-flash`、`gemini-3.1-pro-preview`。
- **联网规范**：默认注入 `tools: [{ google_search: {} }]`；全文件 **`0` 处** `responseMimeType` / `responseSchema`（避免 400 冲突）。统一通过提示词约束 JSON 输出 + 正则提取解析器，并从 `candidate?.groundingMetadata?.groundingChunks` 提取 `{ title, uri }` 到 `sources`。
- **7 个主调用点**：`runAiTransitStatus`、`runAiDriftIceCheck`、`runAiMealRecommend`、`runAiDeadlineAdvice`、`runAiReplan`、`runAiDailyNotes`、`runAiTomorrowNotes`（均默认传 `!0`；仅 3 个 `catch(searchErr)` 降级重试分支传 `!1` 并明确提示未联网，不永久缓存失败结果）。

## 11. 前端加密模块

- **密文常量**：`ENCRYPTED_ACCOUNTS`（当前用户名 `9Kami`）。
- **核心函数**：`authB64ToBuf()`、`decryptAccountPayload()`、`getSecretFor()`、`updateAuthHeaderBtn()`、`submitAuthLogin()`、`logoutAuth()`。
- **会话存储**：`AUTH_STORAGE_KEY = "jp2027_unlocked_auth"`（仅存本地浏览器，严禁同步至 Firebase，支持点击退出一键清除）。
