# 2027冬·东京北海道行程助手 — Antigravity 交接文档（HANDOVER）

> 面向 **Antigravity**（AI 编程 Agent）的总入口交接文档。所有数据均基于最新版 [`src/app.js`](./src/app.js)（`167` 个函数）与双端产物 `index.html`（`704,310` 字节）/ `friend.html`（`701,946` 字节，预设 `2027.02.v26.6`）**实测核查**。

## 1. 文档索引（配套 4 件套）

| 文档 | 用途 |
|---|---|
| [`README.md`](./README.md) | 项目总览、在线地址、技术栈、本地验证与 GitHub Pages 部署 |
| [`TRIP_RULES.md`](./TRIP_RULES.md) | 行程规划规则、硬性节点定义、交通支付规范、已核实交通/营业/停运约束 |
| [`COMPONENT_DESIGN.md`](./COMPONENT_DESIGN.md) | 全部组件、DOM ID、数据 Schema、167 个函数索引、Firebase 与 Gemini 架构 |
| [`HANDOVER.md`](./HANDOVER.md) | 环境坑点、安全红线、验收清单、后续路线图与开场指令（本文件） |

---

## 2. 环境与已知坑点（必读）

1. **单源双产原则**：修改行程数据统一改 [`data/trip-presets.json`](./data/trip-presets.json)，修改交互逻辑统一改 [`src/app.js`](./src/app.js)，然后运行 `node tools/build_and_sync.mjs`（加 `--sync-firebase` 同步预设到 Firebase `/presets`），**严禁直接手改 `index.html` 的 JS 逻辑**，否则下次构建会被 `src/app.js` 覆盖。
2. **常量命名纠偏**：交通监测走廊的真实顶层变量名是 **`CORRIDORS`**（不是 `TRAFFIC_ROUTES`；主页面含 3 座机场 + 11 段地面走廊共 14 项，朋友版含 2 座机场 + 10 段地面走廊共 12 项）；全局弹性备选池的顶层变量名是 **`BACKUP_POOL`**（来自 `presets.backupPool`，全量底稿 123 项，含 12 项默认折叠的已排除项）。
3. **滚动跳顶坑点**：严禁在任何地方恢复 `scrollIntoView()`；日期条必须使用纯横向 `strip.scrollTo()`；背景 `pullAllFromCloud()` 必须保留 `JSON.stringify` diff 判断。
4. **Gemini 联网与氦模型坑点**：启用 `tools: [{ google_search: {} }]` 时**严禁同时传 `responseMimeType` 或 `responseSchema`**（会直接报 HTTP 400）；默认模型为 `gemini-helium`（API 默认 `thinkingLevel=high`），需维持 `:streamGenerateContent?alt=sse` 流式传输 + `thinkingLevel: "low"/"medium"` + 过滤 `part.thought` + `Load failed` 自动重试，防止移动端 Safari 联网长等待断流。
5. **维基菜图坑点**：英文维基 `gsrnamespace=6` 文件搜索对 `jingisukan`/`kaisendon` 返回 0 图；必须维持 `prop=pageimages&gsrnamespace=0` + `DISH_JA_MAP` + `referrerpolicy="no-referrer"`，且不永久缓存失败结果。
6. **双端同步隔离坑点**：朋友端的 AI 当日贴士/明日提醒、勾选状态与个人日程写入 `friend/` 子路径；衔接日（`02/11`、`02/24`）仅共同段写入 `timelines/{date}`，绝不覆盖对方个人航班段；14 处二选一方案切换状态统一写入共享路径 `altChoices/{date}_{idx}`。
7. **二选一连续节点与重绘坑点**：`selectTimelineAlternative()` 必须调用顶层 `render()`（不可直接无参调 `renderItinerary()`）；当相邻两个节点均为二选一时（如 `2/17` `[5]→[6]`），须在后一节点的 `alternatives[j].transitByPrevAlt[prevAltIdx]` 中定义全部 `2×2` 组合的中间交通。
8. **Google Maps 路线跳转坑点**：官方 `maps/dir/?api=1` 不支持 `departure_time`（勿拼接非官方 `data=` 参数以免手机端失效）；`buildTransitRouteUrl()` 中须优先判定公交关键词（且用 `巴士(?!站|总站|停)` 防止“步行至巴士站”误判为 `transit`）。
9. **PR-3 动态屏蔽语料坑点**：`collectActiveItineraryCorpus()` 严禁把 `item.detail` 纳入匹配语料（`detail` 常在备注中提及 `Suage+`、`旭川拉面村` 等平替，纳入会导致误屏蔽真正未入排程的备选）；仅扫描活跃时间轴的 `title`、`mapsQuery`、`aiMealDetail.name` 及 `walkFoodGuide.stops` 中 `!s.isBackup` 的主点位。`CITIES` 经度字段名为 `lon` 而非 `lng`，且美瑛富良野的 `cityKey` 为 `BieiFurano`。

---

## 3. 安全与隐私红线

- **加密凭据**：`src/encrypted-accounts.json`（仅用户名 `9Kami` 的 AES-GCM 密文）仅注入 `index.html`，采用 Web Crypto `PBKDF2`（120,000 次 SHA-256）+ `AES-GCM 256-bit` 解密；`friend.html` 隐藏登录入口且不注入密文。
- **严禁提交或硬编码**：
  - 任何航班/酒店确认号、票号、预约番号、乘客真实姓名/拼音、证件号
  - 任何个人邮箱、手机号、家庭住址或 GitHub PAT
  - 将 `state.geminiApiKey` 或 `state.unlockedAuth`（解密明文）同步至 Firebase

---

## 4. 修改与验收 Checklist

每次修改源码或预设并重新生成 `index.html` & `friend.html` 后，交付前必须逐项打钩确认：

- [ ] `index.html` 与 `friend.html` 首行均严格以 `<!DOCTYPE html>` 开头
- [ ] 提取两文件主 `<script>` 执行 `node --check` 通过（0 语法错误）
- [ ] Node VM 全量渲染 `index.html`（22 天 + 3 Tab）与 `friend.html`（16 天 + 3 Tab）0 报错，且朋友端隐藏退改检查器与登录按钮
- [ ] `grep -En "scrollIntoView|responseMimeType|responseSchema"` 无命中
- [ ] 敏感信息/密钥扫描无命中（无姓名、无确认号、无邮箱/电话、无 `ghp_` / `AIza`）
- [ ] `callGeminiApi` 默认参数保持 `useSearchGrounding = true`
- [ ] 餐厅配图 `<img>` 保留 `referrerpolicy="no-referrer"` 与 `onerror` 优雅回退
- [ ] AI 行程重排保留对比预览、3 按钮（替换 / 追问 / 取消）及中高危 Risk Tag
- [ ] 新增/修改非航班交通时，已核实支付方式（`transitPay` / 子节点括号）与 `发车~到达` 时刻，并检查 Google Maps 起终点与 `travelmode`
- [ ] 若改动了 `data/trip-presets.json`，已运行 `node tools/build_and_sync.mjs --sync-firebase` 同步至 Firebase `/presets`

---

## 5. 后续迭代路线图

1. **定稿暂定行程与关键抢票日（已全部录入票务页 `stationJp` 与 `buyGuide`）**：
   - `2027-01-03 14:00` 事前受付 / `01-10 10:00` 正式：`2/10` JR 富士回游（无票特急券 + Suica）；
   - `2027-01-06~08 14:00` 事前受付 / `01-13~15 10:00` 正式：`2/13` 北斗 5 号、`2/14` 北斗 7 号、`2/15` 铃兰 5 号（线上勾选 `乗車券（紙のきっぷ）を申込む`，**第一批在 JR 函馆站一次取齐**，已于 `2/11` 抵站前与 `2/12` 朝市加提醒）；
   - `2027-01-11 14:00` 事前受付 / `01-18 10:00` 正式：`2/18` 丁香 5 号（优先抢 `その他のきっぷ → 紙のきっぷ · トクだ値 45%OFF` `¥2,980` 含乘车券+特急券套票，比无票 35%OFF `¥1,530` + Suica `¥3,080` 省 `¥1,630`/人，**第二批在 JR 札幌站与流冰物语号一次取齐**，已于 `2/15` 首次抵 JR 札幌站加提醒；售罄再切无票 35%OFF + 刷 Suica）；
   - `2027-01-16 14:00` 事前受付 / `01-23 10:00` 正式：`2/23`（天皇诞生日公休）流冰物语号 1 号全车指定席（强推事前受付保底，一并勾选 `乗車券（紙のきっぷ）を申込む` 并于**第二批在 JR 札幌站**一并取齐纸质乗車券）；
   - `2027-02-01` 前：确认退掉知床第一酒店多订的 `2/24` 房晚；
   - `2027-02-22` 前：视流冰接岸情况确认 `2/24` 知床流冰漫步（`2/25` 已改跳过湿原展望台、睡懒觉 `10:25` 搭阿寒巴士 20 路直赴鹤居伊藤丹顶鹤保护区/备选鹤见台，`2/26` 暂定早班机 `AIR DO ADO72` `09:50~11:40` 飞羽田，随时可订）。
2. **东京段细化（可选）**：按需对 `2/07–2/10` 及 `2/27–2/28` 东京段补齐精确支付标签与餐厅/二选一方案。
3. **工程化自动化**：添加 GitHub Actions CI 工作流，在推送 `main` 分支时自动运行 `node --check`、`<!DOCTYPE html>` 断言与敏感词扫描。
4. **多账号加密预设**：按需使用 [`tools/encryptor.html`](./tools/encryptor.html) 新增朋友专属的 `ENCRYPTED_ACCOUNTS` 条目。

---

## 6. 给 Antigravity 的开场指令模板（Copy-Paste）

```text
请先完整阅读仓库根目录的 4 份文档：README.md、TRIP_RULES.md、COMPONENT_DESIGN.md、HANDOVER.md，以及权威单文件应用 index.html（部署于 GitHub Pages main 分支）。

修改任何代码时请严格遵守以下约束：
1. 严禁写入任何明文确认号、票号、预约号、个人联系方式或 Token；保留 ENCRYPTED_ACCOUNTS（9Kami）与本地 Key 机制，绝不同步 API Key 或解密明文到 Firebase。
2. 严禁恢复 scrollIntoView()；保持日期条纯横向 scrollTo 与 pullAllFromCloud() JSON diff 防抖。
3. 全部 7 个 Gemini API 主调用保持默认开启 tools: [{ google_search: {} }]，严禁与 responseMimeType/responseSchema 混传。
4. 保持维基百科词条主图（prop=pageimages + DISH_JA_MAP + referrerpolicy="no-referrer"）与 AI 行程重排 3 按钮对比弹窗。
5. 每次改动后按 HANDOVER.md 验收 Checklist 运行 node --check、Node VM 22天+3Tab渲染验证及敏感词检查，确保 index.html 以 <!DOCTYPE html> 开头。

确认已理解上述文档与约束后，请告诉我你已准备好，等待我的下一项修改指令。
```
