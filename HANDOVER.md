# 2027冬·东京北海道行程助手 — Antigravity 交接文档（HANDOVER）

> 面向 **Antigravity**（AI 编程 Agent）的总入口交接文档。所有数据均基于最新版 `index.html`（`249,885` 字节 / `94` 个函数）**实测核查**。

## 1. 文档索引（配套 4 件套）

| 文档 | 用途 |
|---|---|
| [`README.md`](./README.md) | 项目总览、在线地址、技术栈、本地验证与 GitHub Pages 部署 |
| [`TRIP_RULES.md`](./TRIP_RULES.md) | 行程规划规则、硬性节点定义、已核实交通/营业/停运约束 |
| [`COMPONENT_DESIGN.md`](./COMPONENT_DESIGN.md) | 全部组件、DOM ID、数据 Schema、94 个函数索引、Firebase 与 Gemini 架构 |
| [`HANDOVER.md`](./HANDOVER.md) | 环境坑点、安全红线、验收清单、后续路线图与开场指令（本文件） |

---

## 2. 环境与已知坑点（必读）

1. **权威构建产物原则**：Gemini 桌面端 Canvas 预览存在白屏与导出丢失 `<!DOCTYPE html>` 的平台问题，**始终以 zip 包内的 `index.html` 为唯一权威源码**。
2. **代码压缩格式**：`index.html` 内的主 `<script>` 经过 `terser --compress`（未 `--mangle`）压缩，全部函数名与全局变量名保持原样，可直接检索修改。
3. **常量命名纠偏**：11 段交通监测走廊的真实顶层常量名是 **`CORRIDORS`**（不是 `TRAFFIC_ROUTES`）。
4. **滚动跳顶坑点**：严禁在任何地方恢复 `scrollIntoView()`；日期条必须使用纯横向 `strip.scrollTo()`；背景 `pullAllFromCloud()` 必须保留 `JSON.stringify` diff 判断。
5. **Gemini 联网冲突坑点**：启用 `tools: [{ google_search: {} }]` 时**严禁同时传 `responseMimeType` 或 `responseSchema`**（会直接报 HTTP 400）。
6. **维基菜图坑点**：英文维基 `gsrnamespace=6` 文件搜索对 `jingisukan`/`kaisendon` 返回 0 图；必须维持 `prop=pageimages&gsrnamespace=0` + `DISH_JA_MAP` + `referrerpolicy="no-referrer"`，且不永久缓存失败结果。

---

## 3. 安全与隐私红线

- **加密凭据**：`ENCRYPTED_ACCOUNTS`（用户名 `9Kami`）采用 Web Crypto `PBKDF2`（120,000 次 SHA-256）+ `AES-GCM 256-bit` 解密，仅用于保护预约号/会员号。
- **严禁提交或硬编码**：
  - 任何航班/酒店确认号、票号、预约番号、证件号
  - 任何个人邮箱、手机号、家庭住址或 GitHub PAT
  - 将 `state.geminiApiKey` 或 `state.unlockedAuth`（解密明文）同步至 Firebase

---

## 4. 修改与验收 Checklist

每次修改 `index.html` 后，交付前必须逐项打钩确认：

- [ ] 文件首行严格以 `<!DOCTYPE html>` 开头
- [ ] 提取主 `<script>` 执行 `node --check` 通过（0 语法错误）
- [ ] Node VM 全量渲染 `DAYS`（22 天）与 3 个 Tab（`itinerary` / `bookings` / `transit`）0 报错
- [ ] `grep -En "scrollIntoView|responseMimeType|responseSchema"` 无命中
- [ ] 敏感信息/密钥扫描无命中（无确认号、无邮箱/电话、无 `ghp_` / `AIza`）
- [ ] `callGeminiApi` 默认参数保持 `useSearchGrounding = true`
- [ ] 餐厅配图 `<img>` 保留 `referrerpolicy="no-referrer"` 与 `onerror` 优雅回退
- [ ] AI 行程重排保留对比预览与 3 按钮（替换 / 追问 / 取消）
- [ ] `hokkaido-trip.zip` 内 `index.html` 与部署根目录文件字节完全一致

---

## 5. 后续迭代路线图

1. **修正 `t-jr-noboribetsu` 卡片标题**：`TICKETS` 中 `2027-02-15` 卡片标题仍沿用原表格“札幌 → 登别”（备注已提醒实际方向为登别→札幌 `14:49 北斗11号`），待确认后统一。
2. **定稿暂定行程**：`2027-02-25`（钏路湿原独木舟）与 `2027-02-26`（SL 冬季湿原号，预计 `2027-01-19` 开售）待预订确认后更新状态。
3. **可选景点评估**：确认是否将 Lake Hill Farm 加入 `2027-02-13` 下午洞爷湖行程。
4. **工程化自动化**：添加 GitHub Actions CI 工作流，在推送 `main` 分支时自动运行 `node --check`、`<!DOCTYPE html>` 断言与敏感词扫描。
5. **餐厅数据增强**：若后续希望获取更精准的餐厅实拍图与实时营业状态，可评估接入 Google Places API（注意在 Google Cloud 控制台限制 HTTP Referrer 域名白名单）。
6. **多账号加密预设**：按需使用 `trip_crypto_generator.html` 新增朋友专属的 `ENCRYPTED_ACCOUNTS` 条目。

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
