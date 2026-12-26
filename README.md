# 2027冬·东京北海道行程助手

纯单文件离线友好型 Web 行程助手，服务于 **2027 年 2 月 5 日 – 2 月 28 日** 的东京 + 北海道自由行（含 `02/11–02/24` 朋友同行阶段）。无需构建工具，打开即用，并通过 GitHub Pages 部署与 Firebase Realtime Database 实时多端同步。

- **在线地址**：<https://9kamisama.github.io/hokkaido-trip-2027/>
- **GitHub 仓库**：<https://github.com/9KamiSama/hokkaido-trip-2027>（`main` 分支根目录部署 `index.html`）
- **权威行程数据源**：Google Sheet `北海道之旅` → `春节出发行程（小姜）` 标签页
- **当前构建产物**：`index.html`（`249,885` 字节 / `94` 个 JS 函数，首行 `<!DOCTYPE html>`）

## 核心特性

- **22 天双层时间轴（`2027-02-07`–`2027-02-28`）**：126 个一级节点（景点/活动/交通/餐食）+ 二级紧凑缩进交通接驳连线，支持 `64` 个多地点 `mapsLocations` 显式地图按钮与 `28` 个 `isHard` 硬性节点标注。
- **票务与住宿双币种管理**：13 项 `TICKETS`（含 `AC 572` / `UA 875` / `ZG 022`、JR 特急、观光巴士、破冰船、流冰漫步、SL 蒸汽火车）+ 10 家 `HOTELS`（`DoubleTree SFO` 独立计 `USD`，其余 9 家北海道酒店计 `CAD`）。
- **实时气象与流冰监测**：基于 Open-Meteo 免费气象接口提供今明 2 日天气与风速风险评估；`02/21–02/24` 自动嵌入 4 日流冰监测卡片。
- **11 段交通走廊预警（`CORRIDORS`）**：覆盖用户实际乘坐的 JR 与巴士路段，区分天气推理风险与 AI 实时停运状态。
- **全量联网 Gemini AI 管家（Tier 1）**：7 个主调用点默认开启 `tools: [{ google_search: {} }]`，覆盖交通预警、流冰监测、餐厅推荐、退改建议、行程重排、当日贴士与明日提醒，并展示 `grounding` 来源链接。
- **AI 餐厅推荐与菜品实图**：通过 `ja/en.wikipedia.org` 词条主图 API（`prop=pageimages`）+ `DISH_JA_MAP` 拉取高清菜品图，配置 `referrerpolicy="no-referrer"` 与弹窗内滚动位置保持。
- **AI 行程重排新旧对比弹窗**：提供“替换 / 追问重新生成 / 取消”三按钮流程，严禁直接静默覆盖。
- **多端实时云同步与本地加密**：Firebase RTDB（`asia-southeast1`）45 秒轮询 + `JSON.stringify` diff 防抖；敏感预约号/会员号采用 Web Crypto `PBKDF2` + `AES-GCM 256-bit` 加密（`ENCRYPTED_ACCOUNTS`）。

## 技术栈

| 层级 | 技术方案 | 说明 |
|---|---|---|
| 页面壳层 | HTML5（纯单文件） | 零构建步骤，权威产物始终为 zip 包内 `index.html` |
| 样式 | Tailwind CSS Play CDN `3.4.17` | 外加轻量自定义 CSS（如 `#toast`、`no-scrollbar`） |
| 图标 | Lucide Icons `0.460.0`（`defer`） | 延迟加载避免阻塞首屏渲染 |
| 逻辑与状态 | 原生 JavaScript（ES2020+） | 经 `terser --compress`（未 `--mangle`）压缩，保留全部函数名 |
| 实时同步 | Firebase Realtime Database REST API | `asia-southeast1` 节点，仅同步行程/AI/勾选状态 |
| AI 能力 | Gemini API `v1beta` | 默认 `gemini-3.5-flash-lite`，全量开启 `google_search` |
| 天气与配图 | Open-Meteo API / Wikipedia `pageimages` | 免费无需后端代理 |
| 凭据保护 | Web Crypto API | `PBKDF2`（120,000 次 SHA-256）+ `AES-GCM` 256-bit |

## 本地预览与验证命令

```bash
# 1. 本地静态服务器预览
python3 -m http.server 8080
# 浏览器打开 http://localhost:8080/index.html

# 2. 提取主 <script> 并执行语法检查
python3 -c 'import re; h=open("index.html").read(); s=max(re.findall(r"<script[^>]*>(.*?)</script>",h,re.S),key=len); open("/tmp/app.js","w").write(s)'
node --check /tmp/app.js

# 3. 关键底线检查（首行 DOCTYPE、无 scrollIntoView、无冲突 MIME/Schema、无泄露密钥）
head -c 20 index.html
grep -En "scrollIntoView|responseMimeType|responseSchema|ghp_[A-Za-z0-9]{20,}|AIza[A-Za-z0-9_-]{30,}" index.html || echo "CLEAN"
```

此外建议用 Node VM（模拟 DOM、`localStorage`、`fetch`）遍历 `DAYS`（22 天）与 3 个主 Tab（`itinerary` / `bookings` / `transit`），确认零运行时异常。

## GitHub Pages 部署步骤

1. 确保权威构建产物 `index.html` 位于仓库根目录且首行为 `<!DOCTYPE html>`。
2. 通过本地 Git 或 GitHub 网页上传提交至 `main` 分支根目录。
3. 确认仓库 Settings → Pages → Source 指向 `Deploy from a branch` → `main` / `/ (root)`。
4. 推送后约 1–2 分钟访问 `https://9kamisama.github.io/hokkaido-trip-2027/` 强刷验证。

## 文档导航

| 文档 | 内容范围 |
|---|---|
| [`README.md`](./README.md) | 项目总览、技术栈、本地验证与部署步骤（本文件） |
| [`TRIP_RULES.md`](./TRIP_RULES.md) | 行程规划规则、双层时间轴标准、已核实时间/停运硬约束 |
| [`COMPONENT_DESIGN.md`](./COMPONENT_DESIGN.md) | 页面组件、DOM ID、函数索引、数据结构、Firebase 与 Gemini 设计 |
| [`HANDOVER.md`](./HANDOVER.md) | Antigravity 交接清单、已知坑点、安全红线、后续路线图与开场指令 |
