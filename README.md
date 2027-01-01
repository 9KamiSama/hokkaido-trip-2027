# 2027冬·东京北海道行程助手

纯单文件离线友好型 Web 行程助手，服务于 **2027 年 2 月 5 日 – 2 月 28 日** 的东京 + 北海道自由行（含 `02/11–02/24` 朋友同行阶段）。无需构建工具，打开即用，并通过 GitHub Pages 部署与 Firebase Realtime Database 实时多端同步。

- **在线地址（你的主页）**：<https://9kamisama.github.io/hokkaido-trip-2027/>
- **在线地址（朋友同行专属版）**：<https://9kamisama.github.io/hokkaido-trip-2027/friend.html>
- **GitHub 仓库**：<https://github.com/9KamiSama/hokkaido-trip-2027>（`main` 分支根目录同时托管 `index.html` 与 `friend.html`）
- **权威预设数据源**：[`data/trip-presets.json`](./data/trip-presets.json)（同时同步至 Firebase RTDB `/trips/hokkaido-2027/presets`）
- **双端静态产物**：`index.html`（22 天全行程）与 `friend.html`（16 天共同+个人往返行程），均由 [`src/app.js`](./src/app.js) + [`tools/build_and_sync.mjs`](./tools/build_and_sync.mjs) 单源生成，首行严格为 `<!DOCTYPE html>`

## 核心特性

- **双端独立入口 + 共同行程共享后端**：
  - `index.html`（22 天 `02/07–02/28`）：完整个人与共同行程、10 家酒店（`$2,822.70 CAD` + `$153.58 USD`）、17 项需预订/已订票务（分 `全部 / 酒店 / 机票 / 车票 / 活动` 5 栏筛选，含 5 机票 / 9 车票 / 3 活动；排除现场购票/刷 Suica 项；含一键复制日文站名、`🎟️ 需换票/需柜台换票/需扫码换票` 彩色 tag 与购票指南）、3 座起降机场（函馆 HKD / 女满别 MMB / 钏路 KUH）+ 11 段地面交通走廊、票务酒店页退改天气检查器（每日行程页仅当日为最晚可退日时提示）及 `9Kami` 加密编号解锁。
  - `friend.html`（16 天 `02/10–02/25`）：朋友专属往返航班（国泰 `CX979 + CX524 XMN→HKG→NRT T2` / `CX509 + CX990 NRT T2→HKG→FOC` + AIR DO `ADO59` / `ADO80`）+ 成田 T2 航站楼内 `9h 九小时`（CNY 249.23，已预付）+ `02/11–02/24` 共同行程；15 项需预订/已订票务（4 机票 / 8 车票 / 3 活动，均附日文站名、`需换票` tag 与购票指南）；交通预警含函馆 HKD / 女满别 MMB 机场及 10 段地面走廊；隐藏退改检查器与登录解锁按钮；保留酒店价格与实用备注；配备面向轻度血友病患者的个性化 AI 当日/明日防滑冰爪提醒（独立存储不同步，仅提醒防滑冰爪与稳妥节奏，不播报药物）。
- **交通支付方式彩色标签、大节点线路导航 & 二选一方案切换器**：
  - 全部非航班交通统一标注支付方式（仅含 `SUICA / 非接触式支付 / 现金(·整理券) / 已预购·eticket / 已预购·需换票`）与 `发车~到达` 时刻（频次 ≤ 20 分钟省略）；大节点渲染四色徽章，子节点仅现金自动红字加粗；JR/巴士大节点与全部交通子节点均可一键跳 Google Maps 精准起终点路线（`🗺️ 线路导航↗` / `🗺️↗`）；需要预定票的交通大节点备注仅保留发车/换乘/熔断与到站取票等实操信息，购票指南统一收敛至「票务与酒店」页。
  - 内置 **14 处二选一方案一键切换器**（`🔀 切换方案`，含 `2/17` 连续双二选一 `2×2` 组合矩阵及 `2/25` 伊藤丹顶鹤保护区↔鹤见台、泉屋↔河むら），同步切换前后交通、Google Maps 路线、`💴 现金Only` 标签与餐厅详情，并通过 Firebase `/altChoices` 双端同步。
- **PR-3 全局弹性备选池（`backupPool`）+ 悬浮「📍 附近备选」定位抽屉**：
  - 预设库内置底稿全量 **123 项**北海道吃玩点位（仅静态剔除 3 家永久闭店），运行时**动态扫描当前正式行程（联动实时二选一与 AI 重排结果）自动屏蔽已安排点位**，并将底稿“砍掉”项默认折叠（提供 `查看已安排项` / `显示已排除项` 独立开关）。
  - 右下角悬浮按钮「📍 附近备选」拉起抽屉，优先浏览器 GPS 定位（无权限回退当日活跃节点或城市坐标，支持手动切换任意今日节点/城市基准）按直线距离由近及远排序（不设 500m 半径上限）；支持 `全部 / 正餐 / 甜品咖啡 / 景点`、`🟢 此刻可能营业`、`⚡ 免预约`、`💳 刷卡可`、`❤️ 双方都感兴趣` 及 `仅当前城市 / 全道按距` 筛选；卡片附 **`🚫 含贝类注意` / `🍷 含酒注意` / `❤️ 双方感兴趣`** 徽章，一键跳 Google Maps 导航或复用 `#replan-modal` 临时插入当日行程。
- **共同行程中高危活动 Risk Tag & 实时时间轴进度指示器**：
  - 对双方可见的 2 项高危（知床 Picchio 雪鞋徒步、知床流冰漫步）与 10 项中危（函馆元町八幡坂、函馆山缆车夜景、登别地狱谷、藻岩山缆车、小樽钱函海岸[切至 alt1 时]、小樽船见坂、小樽天狗山缆车、あいすランド阿寒冰钓、阿寒湖冰上嘉年华、网走破冰船；已取消冬季不除雪的不动滝野雪林道，改直达白金温泉终点）标注风险徽章与防滑提示；低危与个人独行活动不标；AI 行程重排同样自动评估标注。
  - 时间轴内置脉冲红点实时进度指示器（默认仅红点、点击展开迷你倒计时胶囊，红线位于节点图标下方，支持右上角 `⏱️ 模拟时间` 滑块预览）。
- **实时气象、机场起降与流冰监测**：基于 Open-Meteo 提供今明 2 日天气与风速风险评估，覆盖函馆/女满别/钏路三座机场与地面 JR/巴士走廊；`02/21–02/24` 自动嵌入 4 日流冰监测卡片；所有 AI 实况统一展示 `YYYY-MM-DD HH:mm` 上次更新日期与时间。
- **全量联网 Gemini AI 管家（默认 `gemini-helium` 氦）**：主调用点默认开启 `tools: [{ google_search: {} }]`，采用 SSE 流式传输与轻量化 `thinkingLevel` 降低移动端联网超时断流风险，覆盖交通预警、流冰监测、餐厅推荐（仅正餐餐厅显示，排除酒店自助/小吃/下午茶/景点）、退改建议（仅主页面）、行程重排、当日贴士与明日提醒。
- **27 家预设餐厅详情、11 处逛吃攻略地图模式 & Google Maps KML 导出**：通过 `ja/en.wikipedia.org` 词条主图 API（`prop=pageimages`）+ `DISH_JA_MAP` 拉取高清菜品图（`referrerpolicy="no-referrer"`）；11 处逛吃攻略（51 点位，含 6 处 `💴 现金Only` 标注）支持列表/Leaflet 免费底图切换；支持导出分层 KML（酒店起止含地面跨城连线）。
- **AI 行程重排新旧对比弹窗**：提供“替换 / 追问重新生成 / 取消”三按钮流程，衔接日（`02/11`、`02/24`）按节点 `scope` 拆分同步，仅共同段双向同步、个人段严格隔离。
- **多端实时云同步与本地加密**：Firebase RTDB（`asia-southeast1`）45 秒轮询 + `JSON.stringify` diff 防抖；支持从 Firebase `/presets`（当前 `2027.02.v26.7`）热更新预设；敏感预约号/会员号采用 Web Crypto `PBKDF2` + `AES-GCM 256-bit` 加密（`ENCRYPTED_ACCOUNTS`）。

## 仓库目录结构

| 路径 | 说明 |
|---|---|
| `index.html` / `friend.html` | GitHub Pages 托管的双端独立单文件产物（可离线直接打开） |
| `data/trip-presets.json` | 权威脱敏预设数据（同步上传至 Firebase `/trips/hokkaido-2027/presets`） |
| `src/app.js` | 双端共享前端核心逻辑源码 |
| `src/encrypted-accounts.json` | 仅含 `9Kami` AES-GCM 密文（零明文），构建时仅注入 `index.html` |
| `tools/build_and_sync.mjs` | 单源构建脚本（生成 `index.html` & `friend.html`，加 `--sync-firebase` 推送预设） |
| `tools/encryptor.html` | 已脱敏纯前端加密生成器，用于本地生成/轮换密文 |

## 本地构建、预览与验证命令

```bash
# 1. 从 data/trip-presets.json + src/app.js 重新生成双端 HTML（可选 --sync-firebase 推送预设到后端）
node tools/build_and_sync.mjs
node tools/build_and_sync.mjs --sync-firebase

# 2. 本地静态服务器预览
python3 -m http.server 8080
# 浏览器打开 http://localhost:8080/index.html 与 http://localhost:8080/friend.html

# 3. 提取主 <script> 并执行语法检查（双文件）
for f in index.html friend.html; do
  python3 -c "import re; h=open('$f').read(); s=max(re.findall(r'<script[^>]*>(.*?)</script>',h,re.S),key=len); open('/tmp/app.js','w').write(s)"
  node --check /tmp/app.js
done

# 4. 关键底线检查（首行 DOCTYPE、无 scrollIntoView、无冲突 MIME/Schema、无泄露密钥）
head -c 20 index.html && echo "" && head -c 20 friend.html && echo ""
grep -En "scrollIntoView|responseMimeType|responseSchema|ghp_[A-Za-z0-9]{20,}|AIza[A-Za-z0-9_-]{30,}" index.html friend.html src/app.js data/trip-presets.json || echo "CLEAN"
```

## GitHub Pages 部署步骤

1. 修改 `data/trip-presets.json` 或 `src/app.js` 后运行 `node tools/build_and_sync.mjs --sync-firebase`。
2. 确认根目录 `index.html` 与 `friend.html` 首行均为 `<!DOCTYPE html>` 且验收通过。
3. 推送至 `main` 分支根目录，等待 1–2 分钟访问 `/`（主页）与 `/friend.html`（朋友版）强刷验证。

## 文档导航

| 文档 | 内容范围 |
|---|---|
| [`README.md`](./README.md) | 项目总览、目录结构、构建同步与部署步骤（本文件） |
| [`TRIP_RULES.md`](./TRIP_RULES.md) | 行程规划规则、风险标注标准、已核实航班/电车/巴士硬约束 |
| [`COMPONENT_DESIGN.md`](./COMPONENT_DESIGN.md) | 双端组件、数据 Schema、Firebase 隔离路径与 Gemini 架构 |
| [`HANDOVER.md`](./HANDOVER.md) | Antigravity 交接清单、已知坑点、安全红线与验收 Checklist |
