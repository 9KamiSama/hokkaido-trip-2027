# 网页各组件与系统设计文档（COMPONENT_DESIGN）

本文档直接对照当前最新版 [`src/app.js`](./src/app.js)（`167` 个函数）及双端产物 `index.html`（`704,310` 字节）/ `friend.html`（`701,946` 字节，预设版本 `2027.02.v26.6`）源码编写，提供所有 DOM ID、常量 Schema、状态字段与关键函数索引。

## 1. 总体布局壳层与 3 个主 Tab

- **主容器**：`<main id="main-content" class="px-3.5 pt-3 space-y-3.5">`，初始化期间内嵌可见 loading 占位 `#init-loading-fallback`。
- **全局异常兜底**：`#fatal-error-banner` 捕获未处理 `error` / `unhandledrejection`，避免白屏静默失败。
- **底部/顶部提示与悬浮入口**：`#toast`（`showToast()`）；右下角居中限宽 `480px` 悬浮按钮 `#btn-nearby-backups`（`📍 附近备选`，触发 `openBackupDrawer()`）。
- **3 个主 Tab（`state.activeTab`）**：
  - `"itinerary"` → `renderItinerary()`（每日双层时间轴 + 天气 + 流冰 + 仅当日为酒店最晚可退日时显示退改提醒 + 当日/明日贴士）
  - `"bookings"` → `renderBookings()`（酒店最晚退订日天气检查器[仅主页面] + 航班总览 + `TICKETS` + `HOTELS`，含 `state.bookingFilter` 筛选及 CAD/USD/CNY 三币种显示）
  - `"transit"` → `renderTransit()`（函馆/女满别/钏路 3 座机场 + JR/巴士路段 `CORRIDORS` 天气与 AI 停运/起降监测，所有 AI 实况统一显示 `YYYY-MM-DD HH:mm` 上次更新日期与时间）
- **渲染总控**：`render(opts)` 支持 `{ preserveScroll, skipDateScroll }`。在 `preserveScroll && savedScrollY > 0` 时临时锁定 `main.style.minHeight = main.offsetHeight + "px"`，防止 DOM 重绘瞬间高度塌陷导致页面跳回顶部。

## 2. 顶部导航与日期条组件

- **关键 DOM ID**：`#header-subtitle`、`#header-friend-badge`（仅 `friend: true` 的 `02/11–02/24` 显示）、`#btn-jump-today` / `#btn-jump-label`、`#cloud-sync-dot` / `#btn-cloud-sync`、`#ai-key-dot` / `#btn-ai-settings`、`#auth-btn-label`、`#date-dropdown`、`#date-strip`。
- **日期条横向滚动**：`scrollActiveDateIntoView()` 仅计算 `#date-strip` 的水平 `scrollLeft` 并调用 `strip.scrollTo({ left, behavior })`。**严禁使用 `element.scrollIntoView()`**，否则会触发页面纵向回顶。

## 3. 天气卡片与流冰监测卡片

- **Open-Meteo 天气**：`getWeatherForCityDate(cityKey, dateStr)` 缓存至 `state.weatherCache`，使用 `weatherCodeToText()` 转换 WMO 天气代码，城市与机场坐标来自 `CITIES`。
- **流冰监测卡片（`#drift-ice-slot`）**：
  - 触发日期：`DRIFT_ICE_DATES = ["2027-02-21", "2027-02-22", "2027-02-23", "2027-02-24"]`。
  - 函数：`fetchDriftIceWeather()`、`assessDriftIceWind()`、`windDegToCompass()`、`runAiDriftIceCheck()`、`parseAiDriftIce4Day()`、`driftStatusBadge()`、`renderDriftIceCardHtml()`、`renderDriftIceCompactHtml()`、`updateDriftIceSlots()`。
  - 缓存：`DRIFT_ICE_CACHE_KEY`，同步到 Firebase `driftIce` 路径，时间戳统一采用 `formatDateTimeStamp()`（`YYYY-MM-DD HH:mm`）。

## 4. 交通与机场停运预警卡片（`CORRIDORS`）

- **注意实际常量名**：源码中为 **`CORRIDORS`**（预设共 15 项 = 3 座机场 + 12 段地面走廊；主页面显示 14 项，朋友版显示 12 项）：
  - **机场（`mode: "机场"`）**：`a-0211-hkd`（函馆机场 HKD，双端）、`a-0224-mmb`（女满别机场 MMB，双端）、`a-0226-kuh`（钏路机场 KUH · ADO72 09:50 起降，仅主页面），直链北海道空港官方实况页（`hokkaido-airports.com`）。
  - **JR / 巴士路段**：`l-0213-hokuto`、`l-0214-hokuto`、`l-0215-sapporo`、`l-0217-otaru`、`l-0218-asahikawa`、`l-0219-biei`、`l-0220-sunrise`、`l-0221-kushiro-shiretoko`、`l-0223-ryuhyo`、`l-0224-kushiro`（仅主页面）、`l-0225-tsurui`（仅主页面，阿寒巴士 20 路鹤居线）、`l-0224-mmb-bus`（仅朋友端）。
- **单段字段**：`{ id, date, dateLabel, title, mode, cityKey, refBasis, roadNote, airportCode?, statusUrl?, statusLabel?, profiles }`。
- **核心函数**：`fetchLiveCorridorWeather()`、`evaluateCancellationRisk()`、`runAiTransitStatus()`、`parseAiCorridorStatuses()`、`sortCorridorsByCurrentDate()`、`renderTransitItemCard()`、`renderTransit()`、`formatDateTimeStamp()`。
- **日期排序规则**：机场与 JR/巴士路段统一按日期升序排列，当日及未来日期置顶，已过日期按升序置底并标灰区分（同日先地面接驳后机场起降）。
- **刷新与时间戳**：`#btn-refresh-transit`；AI 总览卡片与每张机场/路段卡片的“AI 实况联动状态”均显示 `上次更新 YYYY-MM-DD HH:mm`；状态缓存至 `AI_TRANSIT_CACHE_KEY`（`"jp2027_ai_transit"`）并同步至 Firebase `trafficAi`。

## 5. 退改截止提醒与检查器（`#bookings-deadline-advisor-slot` / `#deadline-advisor-slot`）

- **函数**：`renderBookingsDeadlineChecker()`、`renderDeadlineAdvisor(matchingDeadlines)`、`refreshDeadlineAdvisorUi()`、`renderAiDeadlineBox()`、`runAiDeadlineAdvice(deadlineDate)`。
- **双位置分工（仅主页面，`friend.html` 全程隐藏）**：
  - **票务酒店页（`#bookings-deadline-advisor-slot`）**：常驻完整“酒店最晚退订日天气检查器”，下拉选择任意酒店最晚可退日并查看天气风险与 AI 退订建议。
  - **每日行程页（`#deadline-advisor-slot`）**：**仅当当前选中日期 `state.selectedDate` 本身是某家酒店的最晚可退日（`matchingDeadlines.length > 0`）时显示**今日截止强提示卡片；其余非截止日完全隐藏，保持每日行程页简洁。
- **多币种显示**：主页面 `DoubleTree SFO` 标注 `$153.58 USD` + 9 家北海道酒店 `$2,822.70 CAD`；朋友版 8 家共同北海道酒店 `$2,695.39 CAD` + `9h 成田 T2` `¥249.23 CNY`。

## 6. 双层时间轴、支付方式徽章与二选一切换组件

- **数据源**：由 `resolvePresetsForProfile(activePresets, APP_PROFILE)` 生成 `DAYS`（owner 22 天 / friend 16 天），经 `getEffectiveTimelineInfo(dateStr)` 合成云端覆盖层（衔接日 `02/11`、`02/24` 按 `scope` 拼接个人段 + 共同段），再通过 `applyAltChoicesToTimeline(dateStr, list)` 应用用户选中的二选一方案。
- **核心函数**：`renderItinerary()`、`renderTagBadge()`、`renderRiskBadge()`、`renderCashOnlyBadge()`、`renderTransitPayBadge()`、`formatTransitTextHtml()`、`renderRiskNoteHtml()`、`buildGoogleMapsUrl()`、`buildTransitRouteUrl()`、`renderMapButtons()`、`renderBookingButton()`、`isMealNode()`、`applyAltChoicesToTimeline()`、`selectTimelineAlternative()`、`extractTimeHHMM()`、`getEffectiveTimelineInfo()`、`saveTimelineOverride()`。
- **交通支付方式渲染规范**：
  - **大节点彩色徽章（`renderTransitPayBadge(item.transitPay)`）**：蓝底（`已预购·eticket` / `已预购·需换票`）、绿底（支持 `SUICA`）、黄底（支持 `非接触式支付` + `现金`，无 SUICA）、红底（仅 `现金` / `现金·整理券`）。
  - **子节点括号支付与现金加粗（`formatTransitTextHtml(item.transitFromPrev)`）**：括号仅列 `SUICA` / `非接触式支付` / `现金` / `现金·整理券`；仅 `(现金)` 或 `(现金·整理券)` 自动高亮渲染为红色粗体（`<strong class="font-bold text-rose-700">`）。
- **中高危风险与现金Only标注**：节点可选 `riskLevel`（`"high"` / `"medium"`）与 `riskNote`，以及 `cashOnly: true`（渲染 `💴 现金Only` 标签，同步显示于时间轴、逛吃攻略及 KML 导出备注中）。
- **二选一方案切换器（`alternatives` + `transitByPrevAlt`）**：
  - 含 `alternatives` 数组的 14 个节点在标题下方渲染 `🔀 切换方案` 胶囊按钮组，点击触发 `selectTimelineAlternative(dateStr, itemIdx, altIdx)`（持久化至 `ALT_CHOICES_KEY` 并同步至 Firebase `altChoices/{date}_{idx}`，调用 `render()` 重绘）。
  - 切换方案时同步替换当前节点标题/详情/坐标/`mapsQuery`/`cashOnly`/`riskLevel`/`riskNote`/`aiMealDetail`/进站交通（`transitFromPrev` + `transitOrigin`），并通过 `nextTransitFromPrev` / `nextTransitOrigin` 联动下一节点的出站交通；若前后连续两个节点均为二选一（如 `2/17` 天狗山/运河游船 → 桂苑/なると），由后一节点的 `transitByPrevAlt[prevAltIdx]` 二维数组精确解析全部 `2×2` 组合的中间交通与路线。
- **节点交互与 Google Maps 路线跳转规则**：
  - 一级普通节点标题为纯 `<div>`，**不可点击跳转 Google Maps**；中间交通子节点（`transitFromPrev` 胶囊）**均可点击**，通过 `buildTransitRouteUrl()` 打开精确起终点与出行模式路线（优先匹配公交/电车/巴士/缆车图标与关键词，避免步行+公交混合段误判为 `walking`，同时以负向前瞻 `巴士(?!站|总站|停)` 避免纯步行至站台误判为 `transit`）。
  - `renderMapButtons()` 为全部 `type === "transit"` 且含起终点 `mapsLocations` 的 JR/巴士大节点追加靛蓝色 **`🗺️ 线路导航↗`** 直达公交路线按钮。
  - **Google Maps URL 出发时间限制**：官方 `https://www.google.com/maps/dir/?api=1` 规范不支持预填 `departure_time`（传入会被忽略，非官方 `data=` 桌面参数在手机 App 会失效），故统一采用稳定兼容 iOS/Android/Web 的 `api=1` 链接。
  - **`🍽️ AI 推荐餐厅` 按钮严格过滤（`isMealNode(item)`）**：仅对真正的餐厅正餐显示；自动排除 `noAiMeal: true`、`type !== "food"`、带 `walkFoodGuide` 的节点、酒店含餐/自助晚餐、小吃/下午茶/冰淇淋/甜品/夜帕菲及机上餐食。
  - 若节点含 `aiMealDetail`，点击标题触发 `openSavedMealDetail(dateStr, idx)` 打开餐厅详情弹窗；若节点含 `walkFoodGuide`，点击标题触发 `openWalkFoodGuide(dateStr, idx)` 打开逛吃攻略弹窗（支持 `📋 列表模式` ↔ `🗺️ 地图模式` 切换）。
- **实时时间轴进度指示器（`updateTimelineNowIndicator()` / `toggleTimelineNowPill()`）**：
  - 按行程日时区（日本段 `Asia/Tokyo` JST，朋友 `02/10` 福州出发日 `Asia/Shanghai` CST）实时计算当前位置，在 `#timeline-container` 竖线上渲染脉冲红点（`#timeline-now-marker`）与位于节点图标下方的已走过红色进度线（`#timeline-progress-fill`，`z-index: 0`，所有节点/交通图标 `z-index: 1` 且保持不透明防止透线）。
  - **默认仅红点、点击展开胶囊**：默认不遮挡正文，点击红点后才展开右侧箭头与迷你倒计时进度条胶囊（再次点击收起）；模拟时间面板内同步显示当前倒计时状态。
  - **大节点 + 交通子节点双级插值**：通过 `parseTransitDurationMins()` 自动解析 `transitFromPrev` 耗时，将相邻大节点拆分为「停留段 → 交通子节点 → 下一大节点」两段分别插值；临近 `isHard` 硬性节点 ≤ 30 分钟时自动高亮警示；红点上方已过节点正文 `.tl-node-body` / `.tl-transit-pill` 轻微变暗（悬停/点击恢复清晰）。
  - **测试预览与零跳顶**：右上角提供 `⏱️ 模拟时间` 按钮（`toggleSimTime()` / `onSimTimeInput()` / `setSimTimePreset()`），可在任意日期拖动滑块预览；真实模式下每 30 秒仅更新红点位置与文案，绝不整页重绘。

## 7. 票务与酒店管理页（`bookings` Tab）

- **5 栏分类筛选**：顶部提供 `全部` / `酒店` / `机票` / `车票` / `活动` 五栏筛选（由 `getTicketCategory(t)` 按 `category` 分为 `flight` ✈️ / `transit` 🚆 / `activity` 🎯，三类使用不同色系日期徽章）。
- **主页面（`index.html`）**：**17 项 `TICKETS`**（5 机票 / 9 车票 / 3 活动；仅保留需提前预订/抢票或已购项目，排除现场购票/刷 Suica 项；每张卡均带 **`🚉 日文站名` 一键复制胶囊**（`t.stationJp`）、**`📌 购票/乘车指南`**（`t.buyGuide`，北海道全部 JR 均提前换取纸质票：`札幌 → 旭川` 丁香 5 号优先抢纸质「トクだ値 45%OFF」`¥2,980` 含乘车券+特急券套票，其余 JR 早鸟套票或勾选 `乗車券（紙のきっぷ）を申込む`）以及需换票时的玫红提示 tag `t.actionTags`：`🎟️ 需换票 / 需柜台换票 / 需扫码换票`）+ 10 家 `HOTELS`（总计 `$2,822.70 CAD` + `$153.58 USD (SFO)`）+ 登录解锁横幅与按钮；页面**底部**依次放置 **`#bookings-deadline-advisor-slot`（完整酒店最晚退订日天气检查器）** 与 **`🗺️ 批量导入 Google Maps（我的地图）`（`renderKmlExportCard()` / `generateTripKml()` / `exportGoogleMapsKml()`**，按类别分 7 个图层含 Google 原生图标、`<address>`/`<ExtendedData>` 地点信息；每日路线均从酒店起至酒店止、保留 JR/巴士地面跨城连线且仅在航班处断开、跳过酒店早晚餐重复打点；每日行程页已移除该卡片）。
- **朋友专属页（`friend.html`）**：**15 项 `TICKETS`**（4 机票含去程 `CX979 + CX524`、返程 `CX509 + CX990` / 8 车票[已删 Skyliner] / 3 活动含知床 Picchio 雪鞋徒步，排除现场购票项；均附日文站名一键复制、`actionTags` 与购票指南）+ 9 家 `HOTELS`（8 家共同北海道酒店总计 `$2,695.39 CAD` + **`9h 九小时 成田机场 T2` `¥249.23 CNY` 已预付**），页面**底部**放置朋友版 `🗺️ 批量导入 Google Maps（我的地图）`。**显示价格与实用备注，隐藏退改截止日、缩短天数警告、退改天气检查器及登录解锁按钮**。

## 8. 全部弹窗与抽屉组件

| 弹窗 DOM ID | 关键子元素与函数 | 核心设计说明 |
|---|---|---|
| `#backup-pool-drawer` | `#btn-nearby-backups`、`#backup-drawer-subtitle`、`#backup-drawer-controls`、`#backup-drawer-list`；`openBackupDrawer()` / `closeBackupDrawer()` / `locateBackupDrawer()` / `resolveBackupAnchor()` / `collectActiveItineraryCorpus()` / `isBackupInActiveSchedule()` / `getBackupEvalClock()` / `evaluateBackupOpenState()` / `setBackupFilter()` / `toggleBackupFilter()` / `setBackupAnchor()` / `insertBackupIntoReplan()` / `renderBackupDrawer()` | **PR-3 全局弹性备选定位抽屉（`v26` 扩充版，不做 PR-2）**：消费 `BACKUP_POOL`（**123 项**，全量收录底稿并仅剔除 3 家已永久闭店；12 项 `jiangIntent === "砍掉"` 的已排除底稿默认折叠并由底栏 `显示已排除项` 开关按需展开），优先 GPS 定位（无权限回退当日活跃节点/城市坐标，支持下拉切换任意今日节点或城市基准），Haversine 直线距离由近及远排序（无 500m 半径上限）；运行时动态屏蔽已在正式行程（含当前二选一与 AI 重排）中的点位；顶部提供 `全部/正餐/甜品咖啡/景点`、`🟢 此刻可能营业`（联动 JST 或模拟时间检验营业时段+定休日）、`❤️ 双方都感兴趣`、`⚡ 免预约`、`💳 刷卡可` 及 `仅当前城市/全道按距` 筛选；卡片渲染 `🚫 含贝类注意`、`🍷 含酒注意`、`❤️ 双方感兴趣`、片区与 `已排除底稿` 徽章，支持一键跳 Google Maps 导航或复用 `#replan-modal` 预填 `#replan-extra-spots` 插入今日行程 |
| `#restaurant-modal` | `#meal-modal-icon`、`#meal-modal-title`、`#meal-modal-subtitle`、`#meal-modal-body`、`#walk-guide-map`、`#walk-guide-pin-card`；`openMealModal()` / `openSavedMealDetail()` / `openWalkFoodGuide()` / `switchWalkGuideMode()` / `selectWalkGuidePin()` / `initWalkGuideMap()` / `destroyWalkGuideMap()` / `buildWalkRouteUrl()` / `runAiMealRecommend()` / `renderMealModal()` / `applySelectedMeal()` | 复用为 **AI 餐厅推荐**、**27 家预设/已选餐厅详情**与 **11 处逛吃攻略（51 点位含顺路景点，6 处标 `💴 现金Only`，新增 2/15 狸小路商店街含 Queen's Soft Cream Cafe）**三合一弹窗。餐厅详情含 `16` 个 `MEAL_TAGS`、维基菜图（`prop=pageimages&gsrnamespace=0` + `DISH_JA_MAP` + `referrerpolicy="no-referrer"`）与预约排队卡；逛吃攻略支持 **`📋 列表模式` ↔ `🗺️ 地图模式`**（Leaflet 1.9.4 + 免费免 Key OpenStreetMap / 日本国土地理院 GSI 兜底瓦片、蓝景点/橙推荐/灰备选编号标点、虚线步行路线、底部详情卡与 `🧭 在 Google Maps 打开串联步行路线`） |
| `#replan-modal` | `#replan-spots-list`、`#replan-result`、`#replan-followup-box`、`#replan-followup-input`、`#replan-hard-box`、`#replan-extra-spots`、`#btn-run-replan`；`openReplanModal()` / `runAiReplan()` / `applyAiReplan()` / `toggleReplanFollowup()` / `cancelAiReplan()` | 强制展示新旧时间轴对比预览 + 3 个操作按钮（替换 / 追问重新生成 / 取消），含 `riskLevel` / `riskNote` 展示；按 `scope` 拆分同步，禁止静默覆盖；支持从 `#backup-pool-drawer` 一键带入备选点位 |
| `#auth-modal` | `#auth-modal-body`、`#input-auth-user`、`#input-auth-pass`、`#btn-auth-unlock`、`#auth-error-msg`；`openAuthModal()` / `submitAuthLogin()` / `logoutAuth()` | 仅注入 `index.html`；Web Crypto `PBKDF2`（`120000` 次）+ `AES-GCM 256-bit` 前端解密 |
| `#ai-settings-modal` | `#input-gemini-key`、`#select-gemini-model`、`#btn-save-ai-key`、`#btn-clear-ai-key`、`#btn-toggle-key-vis`；`openAiSettingsModal()` | 仅保存至浏览器本地 `localStorage`（`jp2027_gemini_key` / `jp2027_gemini_model`），绝不同步云端 |
| `#cloud-sync-modal` | `#cloud-sync-status-bar`、`#input-fb-url`、`#input-fb-room`；`openCloudSyncModal()` / `saveAndTestCloudSync()` / `disconnectCloudSync()` | 配置与测试 Firebase RTDB 地址和 `roomId` |

## 9. Firebase Realtime Database 云同步与双端隔离架构

- **默认配置**：`DEFAULT_FIREBASE_CONFIG = { databaseURL: "https://hokkaido-trip-2fcb8-default-rtdb.asia-southeast1.firebasedatabase.app", roomId: "hokkaido-2027" }`。
- **共享路径**：
  - `presets`：全量脱敏预设（当前 `2027.02.v26.6`，含 123 项 `backupPool`，由 `tools/build_and_sync.mjs --sync-firebase` 上传，前端内嵌基线离线兜底，云端有更新时热刷新）
  - `timelines/{date}`：纯共同日（`02/12–02/23`）及衔接日（`02/11`、`02/24`）的共同行程段
  - `altChoices/{date}_{idx}`：14 处二选一方案切换状态（两端实时同步）
  - `driftIce`：4 日流冰 AI 情报
  - `trafficAi`：3 座机场 + 12 段地面交通走廊 AI 实况（含 `YYYY-MM-DD HH:mm` 时间戳）
- **双端隔离路径**：
  - 主页面（`owner`）：`ownerPrivateTimelines/{date}`、`aiNotes/{date}`、`aiTomorrow/{date}`、`checkedItems`
  - 朋友专属页（`friend`）：`friend/timelines/{date}`、`friend/aiNotes/{date}`、`friend/aiTomorrow/{date}`、`friend/checkedItems`
- **防抖防跳顶**：`pullAllFromCloud(silent = true)` 每 45 秒轮询一次，拉取后对比 `JSON.stringify`；**数据未变更直接跳过重绘**，有变更时传入 `{ preserveScroll: true, skipDateScroll: true }` 锁定 `window.scrollY`。

## 10. Gemini API 服务层（全量联网 + SSE 抗断流 + 朋友专属安全 Prompt）

- **统一函数**：`callGeminiApi(promptText, useSearchGrounding = true, opts = {})`
- **模型选项**：默认 **`gemini-helium`**（氦 · 高速全能，旧本地缓存自动一次性迁移至 `gemini-helium`）；下拉菜单可选 `gemini-3.5-flash-lite`、`gemini-3.8-flash`、`gemini-4-neon`。
- **联网与抗断流规范**：
  - 默认注入 `tools: [{ google_search: {} }]`；全文件 **`0` 处** `responseMimeType` / `responseSchema`。
  - 主通道采用 `:streamGenerateContent?alt=sse` 流式传输（过滤 `part.thought` 思考片段并去重汇总 `groundingChunks`），避免移动端 Safari/代理在联网检索长时间无首包时断开抛出 `Load failed`；遇瞬断或流不可用时自动保留 `google_search` 回退重试一次 `:generateContent`。
  - 对 Gemini Helium / 3.x / 4.x 按场景设置 `generationConfig.thinkingConfig.thinkingLevel`（查询/提醒用 `low`，行程重排用 `medium`），大幅降低默认 `high` 深度思考带来的联网检索延迟。
- **朋友端个性化 Prompt**：`friend.html` 的 `runAiDailyNotes` 与 `runAiTomorrowNotes` 自动注入轻度血友病出行安全上下文、当日/明日气温风雪与中高危节点，针对性提醒佩戴防滑冰爪与防摔防磕碰节奏控制（不提示携药或医疗证明）；`runAiReplan` 同样支持中高危活动风险评估与标注。

## 11. 前端加密模块

- **密文常量**：`ENCRYPTED_ACCOUNTS`（仅注入 `index.html`，当前用户名 `9Kami`；`friend.html` 中为空数组且隐藏登录入口）。
- **核心函数**：`authB64ToBuf()`、`decryptAccountPayload()`、`getSecretFor()`、`updateAuthHeaderBtn()`、`submitAuthLogin()`、`logoutAuth()`。
- **会话存储**：`AUTH_STORAGE_KEY = "jp2027_unlocked_auth"`（仅存本地浏览器，严禁同步至 Firebase）。
