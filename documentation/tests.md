# 测试覆盖与验收记录

## v0.9.8 模型窗口对齐 models.dev

2026-12-20，本地 Windows / Node 24 对本版执行 `node --test`：342 项通过，失败、取消、跳过均为 0；`npm run check` exit 0；`npm pack --dry-run` 为 31 个预期文件、版本 0.9.8。新增覆盖：

- `test/modelsdev.test.mjs`：openai 条目优先；没有 openai 条目时必须至少两个 provider 的 limit 一致才采用，冲突即丢弃；`limit.context` 缺失时由 input+output 推导；没有任何窗口的模型不入索引；24 小时缓存命中、并发单飞与过期重取；请求失败清空在途 promise 以便重试。
- `test/limits.test.mjs`：models.dev 取不到时仍回落到家族兜底表（gpt-6 → 920,000 / 128,000）。

**未端到端验证**：尚未在真实 Magpie 宿主里验证 discovery 注入后的 `limit`、`capabilities`、`cost` 是否被宿主完整采用；models.dev 是社区维护的库，个别值与上游实际窗口可能不一致，显式模型配置仍优先。

## v0.9.7 模型推理强度自动同步

2026-12-07，本地 Windows / Node 24 对本版执行 `node --test`：335 项通过，失败、取消、跳过均为 0；`npm run check` exit 0；`npm pack --dry-run` 为 30 个预期文件、版本 0.9.7。新增覆盖：

- `test/platforms.test.mjs`：推理模型按平台生成档位；分组 `max_reasoning_effort` 只截断上限，不会把 embedding 或 `gpt-4o` 误标为推理模型；`reasoning_effort_mappings` 的 exact/prefix 规则可声明新模型；`x-magpie-effort` 在 Responses、Chat Completions 与 Anthropic Messages 请求体中的注入路径。
- `test/discovery.test.mjs`：托管目录里 `max_reasoning_effort: high` 的分组只让 `gpt-5.6` 暴露 minimal/low/medium/high 四档，`gpt-4o` 保持不支持推理。
- `test/plugin.test.mjs`：`provider.models` 为推理模型输出 `capabilities.reasoning: true` 与非空 `variants`，普通模型输出 false 与空对象。
- `test/hall.test.mjs`：分组行解析 `max_reasoning_effort` / `reasoning_effort_mappings` 并保留到目录库存。

**未端到端验证**：尚未在真实 Magpie 宿主中用真实 AIHub 分组验证推理档位选择与上游请求；宿主 `m.reasoning` / `m.variants` 契约与 `X-Magpie-Effort` 请求头只按 Magpie v0.1.4840 公开源码核对。各平台实际是否接受某个档位仍由上游决定，测试不证明上游计费或真实推理行为。

## v0.9.6 平台自动发现

2026-11-30，本地 Windows / Node 24 对本版执行 `node --test`：330 项通过，失败、取消、跳过均为 0；`npm run check` exit 0；`npm pack --dry-run` 为 30 个预期文件、版本 0.9.6。新增覆盖：

- `test/platforms.test.mjs`：`anthropic` / `claude` 固定映射到 Anthropic Messages 与 `@ai-sdk/anthropic`；`antigravity` 的 Claude 模型走 Anthropic、Gemini 模型走原生 Gemini；未知平台按模型前缀推断；`autoPlatforms` 关闭时不启用目录外平台。
- `test/discovery.test.mjs`：分组目录出现 `platform: 'anthropic'` 时不再被丢弃，模型以 `anthropic::MODEL_ID` 暴露；`autoPlatforms: false` 时保持原有六平台过滤。
- `test/platforms.test.mjs` 原有 Gemini Responses/原生 Gemini、同平台同模型 failover 与模型命名空间校验继续通过。

**未端到端验证**：尚未在真实 Magpie 宿主里用真实 AIHub Anthropic/Claude 分组发起 `/v1/messages` 请求；宿主 `@ai-sdk/anthropic` 的鉴权与转发链路只按 v0.1.4840 公开源码核对，真实计费推理仍需单独验收。`README` 已说明 `anthropic::` / `claude::` 模型写法。

## v0.9.5 账户会话过期恢复

2026-11-27，本地 Windows / Node 24 对本版执行 `node --test`：324 项通过，失败、取消、跳过均为 0；`npm run check` exit 0；`npm pack --dry-run` 为 30 个预期文件、版本 0.9.5。新增/改动测试：

- `test/plugin.test.mjs`：账户续期 401 时 `provider.models` 钩子抛带 `signIn: 'expired'` 的结构化错误，宿主据此保留上次模型列表并标记该账号；非过期失败仍回退旧目录。
- `test/usage.test.mjs`：`billingError === 'billing_session_expired'` 时即使仍有缓存余额也发送 `signIn: 'expired'`；仅缓存、中性失败或已替换账号的旧实例记为 `kept`，不误标。
- `test/account.test.mjs`：`a delayed account 401 takes priority over an earlier billing endpoint failure`——`/api/v1/auth/me` 慢 401 与更快的额度接口 503 并发时，结果定为 `billing_session_expired`，不被 `billing_unavailable` 掩盖。
- `test/ui.test.mjs`：监控页按账号显示过期提示，即使该账号仍有缓存余额。

**未端到端验证**：官方 Magpie v0.1.4840 源码已核对 `auth.usage` 的 `signIn: 'expired'` 标记、`provider.models` 错误分类与账号行原生「Sign in again」按钮链路；但隔离宿主激活被 Bun 运行时阻塞（`Bun runtime not ready: downloading Bun 1.4.2`，官方归档 GET 30s 超时、系统 PATH Bun 与 Windows 不兼容），故真实宿主 UI、同邮箱写入与第二账号保留均未实测，合成测试不能代替这一步。

## v0.7.5 用量卡片（Magpie auth.usage）

2026-11-18 05:50 +08，本地 Windows / Node 对本版执行 `node --test`：278 项通过，失败、取消、跳过均为 0；`npm run check`（含新增 `src/usage.mjs`）exit 0。新增 `src/usage.mjs` 与 `test/usage.test.mjs`，覆盖两类证据：

- 纯函数：账户模式把两个平台公布的 daily/weekly/monthly 限额与用量分别求和为「今日/本周/本月」三行（`amount`/`limit`/`unit: "USD"`，`used` 保留一位小数）；只公布用量的平台既不进分子也不进分母；有限额而用量缺失时 `used` 为 0（宿主画 0%，不会落到「未报告」）；超支保留 >100%；没有任何平台限额时退回「本次运行」文本行，设置 `dailyBudget` 时改为「今日预算」；读失败按 `billing_sign_in_required` 等映射为中文原因并保留本地计数；导入 Key 模式根本不调用 `billingInfo`。
- 端到端：用合成 fetch 从 `entry.server({client:{}}) → hooks.auth.usage(...)` 走真实钩子，断言宿主会看到且只会看到 `/api/v1/auth/me`、`/api/v1/usage/stats`、`/api/v1/user/platform-quotas` 三个 GET（Bearer 令牌、15 秒超时沿用 `api.mjs`），并核对卡片内容。

**未在生产 Magpie 上验证**：本版是否出现在「用量 → 概览」需先把已装插件更新到含该钩子的提交（宿主按 `auth.usage` 函数存在与否决定是否显示卡片），再用真实账户读取一次余额与配额；合成测试不能代替这一步。

## 当前证据

2026-11-17 19:20 +08，本地 Windows / Node 24.22.1 对 v0.3.1 执行 `node --test`：192 项测试通过，失败、取消、跳过均为 0（含嵌套计数）。路由与账号测试使用模拟 fetch、模拟宿主和内存流；页面服务测试启动真实回环 HTTP 服务并提供合成快照。不含真实凭据或付费模型调用。`npm run check` 对入口、服务端模块与 UI 脚本逐个做语法检查，exit 0。`npm pack --dry-run` 包含 24 个预期文件、109.3 kB，未包含测试凭据或隔离宿主目录。

## v0.3.1 页面令牌自愈与 403 诊断

2026-11-17 19:30–19:45 +08，生产插件页在保存设置后的监控标签显示「读取快照失败：快照接口返回 403」。HTML 能渲染说明 `Host` 门禁已通过；服务端 403 只可能来自 `TOKEN_REJECTED`（页面令牌过期）、`ORIGIN_REJECTED`（非本页来源）或 `PREFLIGHT_REJECTED`（预检请求头不符）。又因为只有 `TOKEN_REJECTED` 与快照成功一样带 `Access-Control-Allow-Origin: null`，其余 403 会被沙箱内的不透明来源当成网络错误，所以实际读到状态码基本就是令牌过期：保存设置可能触发宿主重载插件，`VIEW_TOKEN` 随之更新，而旧文档的 meta 仍是旧值。

本轮变更都在页面侧，无服务端行为变化：`ui/app.js` 的 `loadSnapshot()` 解析嵌套的 `error.code`；遇 `TOKEN_REJECTED` 时每 15 秒最多自动重载一次（`sessionStorage` 键 `aihub-service-reload`；不透明来源下存储不可用也照常重载），先显示「插件刚重载过，页面令牌已过期，正在重新加载…」；其余 403 附带中文提示，分别指向令牌、`Origin`、`Host` 重写与 CORS 预检；非插件 JSON 的 403 保留原状态码，不再让人只看到「403」三个字。

新增 VM 测试三例：过期令牌只重载一次且不会循环请求；`ORIGIN_REJECTED` 会指名门禁且不重载；非 JSON 403 保留状态码且不重载。`node --test` 共 192 项通过，0 失败。**未在生产 Magpie 上复测自动重载是否真的换到新令牌**，该行为需登录浏览器点一次监控确认；若仍失败，页面现在会显示具体 code，可直接区分令牌、入口代理与预检问题。

## v0.3.0 余额卡与 Key 保护

2026-11-17 18:40–19:20 +08，余额/消耗/平台限额接口的字段形状来自已登录 AIHub 页面的实际响应（`/api/v1/auth/me`、`/api/v1/usage/stats`、`/api/v1/user/platform-quotas`，用 CDP 在页面内挂 fetch 钩子采集），但**没有在生产 Magpie 中运行本插件读取真实余额**。服务端行为由合成 fetch 断言：达到 `maxKeysPerAccount` 时在 POST 前返回 `key_cap_reached`；余额低于 `minBalance` 时返回 `balance_too_low` 且不发建 Key 请求；`/usage/stats`、`/platform-quotas` 返回 404 时保留 `auth/me` 已读值、缺失字段为 null，第二次读取命中缓存不重复请求；`snapshotView` 对 billing 平台行截断为 12、Key 事件保留、`billing_unavailable` 原样透出安全 code。UI 侧（余额卡、今日/本月、平台限额、Key 事件）只经 Edge 合成快照渲染检查，未接真实账户。

新增/改动测试：`test/account.test.mjs` 三例（上限、余额门限、计费容错与缓存）、`test/telemetry.test.mjs` 一例（billing/keyEvents/keyState 投影）、`test/service.test.mjs` 断言 billing 截断与错误 code；`src/billing.mjs` 加入静态检查。不含推理、建 Key 或计费调用。

## v0.2.2 真实宿主页面服务联调与主题

2026-11-17 02:30–02:55 +08，用固定官方 CLI（0.1.3250，SHA256 `1991382e…2ae4`）在独立 `.local-validation/webcheck-*` 目录以 `.portable` 方式启动 `magpie web --no-open --addr 127.0.0.1:34568 --gateway`，插件以本地文件夹加入，关闭真实账号发现。HTTP 层证据：`/api/plugin-pages` 返回 `service: "_magpie/service/"`；经 `/_magpie/plugin/<token>/_magpie/service/` 取到的页面由插件服务生成（bridge 已改写为 `../bridge.js`，token 占位符已替换为 64 位随机值），代理把服务的 CSP `'self'` 展开为代理源；带 `x-aihub-service-token` 取 `/snapshot` 返回 200 且带 `Access-Control-Allow-Origin: null`，无 token 返回 403。

浏览器层证据：Edge（headless，DevTools 协议驱动）打开 `?k=…` 登录后点击侧栏「AIHub 路由」，Magpie 在 `iframe[sandbox="allow-scripts"]` 中加载本页，页面显示「已连接 Magpie」，主题 token 生效（`--magpie-bg: #1a1a1e`，深色）。点击「监控」后 iframe 导航到 `_magpie/service/#monitor`，在沙箱内读取快照并渲染 KPI（账户 0 / 分组 0 / 可用分组 0 / 路由记录 0，本次未登录真实账户）与空状态提示。该检查证明真实 Magpie web 的 service 代理、bridge、token 与页面跳转链路可用，不证明生产 Cloud 部署、真实账号数据或计费推理。

本轮发现并修复两处只在真实宿主暴露的问题：(1) 静态页的 token meta 是占位符 `__AIHUB_SERVICE_TOKEN__`，原校验只按字符集判断，导致「监控」把静态页误认成服务页、在 CSP `connect-src 'none'` 下直接读取失败；现显式把占位符视为无 token，并在跳转时带 `#monitor` 直接打开监控视图。(2) 页面原先只跟随 `prefers-color-scheme`，与 Magpie 窗口主题可能相反；现读取 `magpie.theme`（`dark` 与 `tokens`）写入 `documentElement` 并订阅 `onTheme`。两者各有 VM 回归（占位符跳转、主题 token）。

`/snapshot` 与页面的服务端断言、图片与 vm 覆盖见下一节；两项 Edge 合成代理回归仍保留在 CI。

生产入口 Caddy 探测（2026-11-17 03:15 +08，未登录、只发 GET）：`/_magpie/plugin/<32hex>/{index.html,app.js,style.css,_magpie/bridge.js}` 转发到 Magpie（无效 token 返回 Magpie 自己的 `404 page not found`），而同一前缀下的 `_magpie/service/`、`_magpie/service/snapshot`、`favicon.ico` 与其他路径返回 Caddy 兜底 `404 Not exposed by this Magpie entry.`。因此从 `magpie.abworks.cn` 打开时，点「监控」会被入口 404 截断；这是入口未放行 service 路径，不是插件渲染错误。

入口已于 2026-11-17 16:37 +08 放行：在 `magpie.abworks.cn` 的 `route` 中、兜底 404 之前新增 `@aihub_page_service` 转发（`path_regexp` 匹配 `/_magpie/plugin/[0-9a-f]{32}/_magpie/service(/.*)?`，原样保留前缀、不剥 `/_magpie/service/`），原配置备份为 `Caddyfile.pre-aihub-service-20261117T163704+0800`，`caddy validate` 通过后 reload。复测该前缀（`/`、`/snapshot`、OPTIONS 预检、HEAD）不再命中 Caddy 兜底，而是到达 Magpie 并返回 `404 page not found`（32 个 0 是无效 token）；`/` 仍 401，其他站点不受影响。真实页面 token 的「监控」点检由登录浏览器确认，处理方式见[安装说明](installation.md#页面服务与-cloud-边界)。

CI 于提交 `65e1869`（tag `v0.2.2`）的 [运行 43935911151](https://github.com/abworks-dev/magpie-aihub/actions/runs/43935911151) 中 `node`、`bun`、`magpie-host` 三个任务均通过；本机未安装 Bun，Bun 路径只由 CI 证明。

## v0.2.1 单页监控、页面服务与 Key 错误

设置与监控合并为一份页面，由 page.service 在 127.0.0.1 提供，Magpie 的静态页只保留 bridge。测试覆盖：服务的精确 Host、Origin 缺省或 `null`、GET/HEAD-only、无 body、端口冲突与参数校验；`/snapshot` 的进程级 token（缺失/错误 403）、预检只放行 GET + 该头、`Access-Control-Allow-Origin: null`、响应体上限与端口占用拒绝；服务提供的 HTML 带 token 占位替换和 `../bridge.js` 重写，且不落盘。服务的监听失败统一包装为 `page service cannot listen on 127.0.0.1:<port>: <message>`，端口冲突断言不依赖各运行时错误文案——Bun 1.4.4 的报错是 "Failed to start server. Is port N in use?" 且不带 `code`，旧断言按 Node 的 `EADDRINUSE` 编写曾在 CI 的 bun 任务失败。同一进程内对同一端口再次启动会复用已有监听并改指向最新快照供应者，关闭后释放，避免每个插件工厂各起一份监听。

VM 测试覆盖设置页的六平台、模型限制与端口保存，监控标签在静态页跳转服务、在服务页同源读取快照、无 token 时不猜 URL、桌面版提示回环地址。

2026-11-17 01:40 +08 与本轮修改后，真实 Edge 经合成 Magpie service 代理加载合并页：`passed: true`、`rows: 1`、`filters: 2`、`kpis: 4`、`reads: 1`、`error: false`。同轮 Edge 设置页回归：`saves: 1`，成功状态为“已保存。”，控件恢复，exit 0。桥接与快照为合成对象，未登录用户实例；这不是生产 Cloud service 授权或真实 Magpie 浏览器代理验收。

截图检查使用本机 Edge headless 1200×1500 对服务页 `/` 与 `/#monitor` 各拍一张，人工核对布局、表格、筛选与状态标签；视觉检查不替代真实数据与宿主主题验收。

Key 错误测试验证稳定本地错误码不反射管理端响应，并覆盖创建结果不完整、同名重复、错误组、停用 Key 和重载后的 pending；未知创建不再次 POST。

## 官方宿主隔离检查

2026-11-16 20:18–20:21 +08，本机 Windows 执行官方 `v0.1.3250` CLI，文件 SHA256 为 `1991382e8e0fefee01c20b256d6be53efc3118f527b0579fd850f601b51d2ae4`，与官方 `SHA256SUMS` 一致。可执行文件旁 `.portable` 与独立 HOME/config/cache 隔离；关闭账号发现，未修改真实 Magpie 实例。

实际通过：从本地包加载插件、识别配置页权限、读取非秘密 options、合成分组 Key 表单登录、显示已连接账户，以及为两个模型分别注册 `@ai-sdk/openai` / `@ai-sdk/openai-compatible`。初次真实检查发现 API 表单完成后还会索要额外 Key；已给两个认证方法补 `keyless: true`，复验通过，并加入回归断言。

2026-11-17 01:12–01:13 +08，使用同一固定官方 CLI、摘要和隔离环境，对 v0.2.0 复验通过：本地插件加载、合成分组 Key 登录、六个平台共 8 个模型注册，以及 `@ai-sdk/openai`、`@ai-sdk/openai-compatible`、`@ai-sdk/google` 三种 SDK 选择。检查不设置全局 loader baseURL，模型配置各自携带协议 URL。注册成功不证明实际 SDK 生成的推理请求端到端可用。

可重复脚本为 [magpie-host-smoke.ps1](../test/magpie-host-smoke.ps1)。2026-11-17 01:23–01:25 +08，提交 `5795e41`（tag `v0.2.0`）的 [验证运行](https://github.com/abworks-dev/magpie-aihub/actions/runs/43917943251) 中 `node`、`bun`、`magpie-host` 三个任务均通过；`magpie-host` 在 Windows 上执行固定官方宿主、两个浏览器检查与上述八模型注册。旧提交的 CI 成功不能替代本版记录；后续提交须以各自 Actions 结果为准。v0.2.1 的宿主检查在发布前以同一脚本复验，结果随发布提交记录更新。所有隔离宿主检查均未发送推理或真实 AIHub 登录，不覆盖 Go 网关完整请求链、浏览器渲染或生产容器部署。

## 浏览器沙箱保存回归

2026-11-16，用户在页面已打开后报告点击保存无反应。旧版的 VM 测试直接触发表单 submit 处理器，遗漏浏览器对沙箱表单的限制。用真实 Edge、独立临时用户目录、实际 UI 文件和模拟 bridge，在 `sandbox="allow-scripts"`、`form-action 'none'` 下复现：点击后保存调用0次，状态仍为“选项已载入”。

0.1.2 移除原生 form 提交，改为普通按钮显式调用 options bridge；不放宽 iframe 或 CSP。0.2.1 起页面没有原生 `form`，保存按钮为 `type=button`。[browser-ui-smoke.mjs](../tooling/browser-ui-smoke.mjs) 在本机回环临时端口加载隔离页面、实际点击按钮，断言恰好保存一次、输入值正确、出现成功状态且控件恢复；结束后关闭浏览器进程树和 HTTP 服务。测试不登录实际 Magpie，不调用 AIHub，不证明宿主 options 的真实持久化或完整视觉质量。

## 新账户模型发现与站点图标

0.1.3 修复刚登录账户的认证包中 `keys: []` 导致旧发现逻辑永远返回空列表的问题。新逻辑读取账号可用分组、实际倍率与大厅模型卡片；仅在缺少卡片时使用已启用且合法的有限模型限制作为候选。所有候选继续应用倍率、允许/排除、平台、健康、检测与模型限制；可用的已有专用 Key 仅补充所属合格分组。没有证据时给出明确错误，与合法筛选后为空区分。

新增 [discovery.test.mjs](../test/discovery.test.mjs) 与入口级 provider hook 回归：零 Key 新账户取得模型时仅发三个目录 GET，没有创建/枚举 Key 或推理请求；覆盖无效限制、失败卡片、缺少证据、目录失败、冷却、已有专用 Key 和手工模式。401 后既有认证刷新机制仍可能 POST refresh；不把刷新写操作称为纯 GET。

官方图像从 `https://aihub.top/favicon.ico` 返回的站点 HTML 的 PNG favicon 取得，而非将 HTML 当图像。20448 bytes、1182×1182，SHA256 `4ca27ef38578050dbf72af67769efd77fd3cba146916f60bcb6f1198b93793f0`。元数据与设置页内嵌同一 data URI，测试核对一致及摘要；[update-branding.mjs](../tooling/update-branding.mjs) 仅在图像仍匹配已审核摘要时更新。无需增加 Cloud 静态路径。宿主加载通过，生产 UI 的实际图标展示尚未确认。

## 行为 → 测试映射

| 行为与边界 | 测试文件 | 验证方式与限制 |
| --- | --- | --- |
| 倍率上限、零倍率、允许 / 排除、检测与模型筛选 | [router.test.mjs](../test/router.test.mjs)、[account.test.mjs](../test/account.test.mjs) | 模拟候选、异常倍率与目录；不证明实际账号倍率 |
| 会话亲和、容量边界、新会话选组、冷却与 Retry-After | [router.test.mjs](../test/router.test.mjs)、[review.test.mjs](../test/review.test.mjs) | 模拟时间 / 响应头，验证候选顺序与尝试次数；不证明提供方缓存命中 |
| 401 / 403 / 429 / 5xx 与网络、首块超时 | [router.test.mjs](../test/router.test.mjs) | 模拟推理；检查有限切换、普通调用错误不重试 |
| 首块后中断不重放、调用方取消 | [router.test.mjs](../test/router.test.mjs) | 可控制 Web Streams；未测试真实 SSE 代理、网络和 SDK 完整链路 |
| 固定 origin / 方法 / 路径、请求头白名单、body 上限 | [router.test.mjs](../test/router.test.mjs) | 检查出站请求，拒绝未支持路由和服务端状态续接 |
| 入站 body 阻塞、共享任务等待方取消 | [review.test.mjs](../test/review.test.mjs) | 卡住的流 / Promise 与 AbortSignal；验证等待期限和取消 |
| 新账户无 Key 模型发现、目录证据与策略过滤 | [discovery.test.mjs](../test/discovery.test.mjs)、[plugin.test.mjs](../test/plugin.test.mjs) | 模拟管理目录与实际 provider hook，核对只读发现；不证明在线目录结构永不变化 |
| 模型发现故障换候选 | [review.test.mjs](../test/review.test.mjs) | 撤销 Key 的模型读取失败后只在备用 Key 发推理 |
| 用户 API 包装、目录 v2 回退和倍率校验 | [account.test.mjs](../test/account.test.mjs) | MIT 公开适配器观察的字段形状；不能保证 AIHub 接口不变 |
| 令牌刷新与保存 | [account.test.mjs](../test/account.test.mjs)、[review.test.mjs](../test/review.test.mjs) | 模拟 401、持久化失败、重叠保存与账号更换；无宿主 CAS，检查后写入前的窄竞态未消除 |
| 创建前持久化、并发只建一次、未知结果不重建 | [account.test.mjs](../test/account.test.mjs) | 检查事件顺序和 POST 次数；不证明远端落实幂等键 |
| 精确实例 Key 恢复、池上限、不修改其他 Key | [account.test.mjs](../test/account.test.mjs) | 模拟 Key 列表和不完整响应；没有 DELETE / PUT 路径 |
| 插件导出、config / loader / models / chat.headers、keyless 声明 | [plugin.test.mjs](../test/plugin.test.mjs) | 模拟 hook；另用官方固定宿主核插件加载、表单认证与每模型 SDK，不覆盖完整推理 |
| 六平台命名空间、平台内精确模型 failover、Gemini 原生协议 | [platforms.test.mjs](../test/platforms.test.mjs)、[plugin.test.mjs](../test/plugin.test.mjs) | 合成目录及出站请求断言；未进行六平台真实计费调用 |
| 稳定 Key 错误码、管理响应脱敏、不完整创建和精确恢复 | [key-errors.test.mjs](../test/key-errors.test.mjs) | 模拟管理响应、重载和冲突，验证不重放创建 |
| 页面服务访问约束、token / CORS、只读快照、端口冲突 | [service.test.mjs](../test/service.test.mjs)、[telemetry.test.mjs](../test/telemetry.test.mjs) | 真实回环 HTTP + 合成快照；不覆盖生产 Cloud 路由或 Magpie 真实代理 |
| 合并页导航、同源快照渲染、六平台设置保存 | [ui.test.mjs](../test/ui.test.mjs)、[browser-monitor-smoke.mjs](../tooling/browser-monitor-smoke.mjs)、[browser-ui-smoke.mjs](../tooling/browser-ui-smoke.mjs) | VM 加真实 Edge 合成代理；不替代生产页面与真实数据 |
| 官方品牌图像一致与摘要 | [plugin.test.mjs](../test/plugin.test.mjs) | 比对元数据与页面图像；不代替生产渲染检查 |
| UI 配置保存、保留高级配置、bridge 缺失 / 保存失败 | [ui.test.mjs](../test/ui.test.mjs)、[browser-ui-smoke.mjs](../tooling/browser-ui-smoke.mjs) | VM 验校验和反馈；真实 Edge 验沙箱内点击保存，bridge 为模拟；未做生产持久化与完整视觉验收 |

## 可重复执行

```sh
npm run check
npm test
npm pack --dry-run
node tooling/browser-ui-smoke.mjs
node tooling/browser-monitor-smoke.mjs
```

没有外部测试依赖，不需要 `.env`、真实 Key、账号或联网模型。CI 的 Bun 任务执行 `bun test`；Windows 任务另跑两个 Edge 回归与官方宿主检查。

## 尚未验证

- 生产 Magpie 实例的安装、页面展示、浏览器密码提示和 UI bridge 保存；官方隔离 CLI 的识别 / 认证 / SDK 注册已经通过，不代表生产验收。实际会话 ID、完整 SDK 请求与 Go 网关链仍未验证。
- 页面服务在生产宿主的端口占用、宿主 service 代理与 `magpie web` 的真实转发；本地回环代理检查只证明对应路径。
- Magpie 多账号上下文及认证存储的加密、CAS、备份和重载行为。
- AIHub 真实登录 / 验证码 / 2FA、管理接口字段、模型目录、专属倍率和 Key 创建 / 列表返回完整 Key 的能力。
- 六平台的 Responses / Chat Completions、Gemini 原生协议的真实流、工具调用、长会话、取消与缓存行为。
- 生产监控端口分配、宿主 service 代理与 Cloud 路由；默认 19871 仅是候选，未因本地临时端口检查成为已分配端口。
- 实际费用、上游幂等、首块前重试是否产生重复计费、AIHub 后台自动改组的影响。
- 宿主重载会清空内存亲和；多进程共享同一认证包没有并发去重保证。共享目录 / 令牌刷新仍可能受首先发起者取消影响。

## 后续真实验收顺序

1. 在目标 Magpie 安装固定 ref `#v0.2.2`，先核对插件页面、合并后的监控标签与非敏感设置。
2. 导入两把已在 AIHub 设置有限额度、固定分组的测试 Key，关闭 `requirePassed`，填写准确倍率 / 模型。
3. 分别验证所用平台的 Responses / Chat / Gemini 原生协议与完整历史请求。少量真实推理可能计费，应在用户授权的费用范围内执行。
4. 核对会话保持、取消和受控故障。检查 AIHub 用量，不将模拟测试当作真实费用证明。
5. 账户模式先验证只读目录；如用户接受自动建 Key，再启用开关，检查专用名称、保存与恢复。没有确认远端状态时不要绕过 pending。

相关：[架构](architecture.md)、[流程](flows.md)、[权限](permissions.md)、[配置与凭据](variables.md)、[自动化](automation.md)。
