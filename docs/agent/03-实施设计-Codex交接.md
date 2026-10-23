# 03 · 实施设计（Codex 交接用）

- 版本：v1.0 原稿，M0 修订索引见 06
- 日期：2026-10-23
- 状态：**M0 已发现冲突，须先读 `06-规格对齐与实施方案.md`**。本文保留原架构规格；06 对冲突条款的校订优先，D1–D3 已由人类确认（D1 改为全仓由 Codex 负责），按 06 执行 T0。00～02 仍为背景。
- 读者：Codex（实现方）。人类（boss）只做验收与决策。
- 任务卡：见 `04-任务卡-P0-P4.md`。本文给规格，任务卡给执行顺序与验收命令。**两份都要读，但先读本文。**

---

> M0 校订范围：现状数量、预算/结转/恢复、身份与副作用、价格结算、说明书编译、依赖及验收，以 06 第 2–8 节为准。下文相应 v1.0 示例作为历史对照，不能覆盖该校订。

## 0. 给 Codex 的开工说明

### 0.1 权威等级

| 层级 | 文件 | 冲突时 |
| --- | --- | --- |
| 1 | `AGENTS.md` | 提交纪律、文件归属，不可违反 |
| 2 | 本文 `03` | 设计规格 |
| 3 | `04` 任务卡 | 执行顺序与验收 |
| 4 | `00`/`01`/`02` | 背景与历史推演，**已作废的结论不要照做** |

`01-多Bot与入职说明书.md` 已标记为被取代；`02` 的组织模型保留，但账本细节以本文第 8 节为准（`02` 的 5.1 是六钱包，本文扩展为"六类钱包 + 每员工一个 `bot:<id>` 钱包"）。

### 0.2 三个必须先解决的前置阻塞

**阻塞一：`SCHEMA_VERSION` 的归属。**

`AGENTS.md:50` 写着"由 WorkBuddy 维护，Codex 不得修改"。但本期必须 3→4。**本期是否由 Codex 修改，须人类在 06 的 D1 明确确认**；确认后才可执行 T0 同步规则。不先改这条，后面所有任务都在违反仓库规则。

**阻塞二：`morning-news` 相关文件无人认领。**

`AGENTS.md` 归属表里没有 `desktop/morning-news.cjs`、`desktop/morning-runtime.cjs`、`src/MorningNewsPage.jsx`、`src/morning.css`、`tests/morning-news.test.cjs`。本期要改前两个和测试文件，必须在 T0 里补进归属表（归 Codex），否则下一轮 WorkBuddy 可能同时改它。

**阻塞三：`service.cjs` 是共享文件。**

本期会大幅改动 `service.cjs`（契约校验、dispatch 拆分、钱包参数）。开工前确认 WorkBuddy 当前没有未提交改动（`git status --short` 必须为空，除了 `.workbuddy/`）。

### 0.3 本期的纪律

1. **不重写任何现有业务 action 的内部逻辑。** 只允许在其外层加壳（校验、记账、闸门）。
2. **一次性只做一个任务卡。** 任务卡之间不合并提交。
3. 每个任务卡结束必须 `npm run verify` 通过再提交。
4. 涉及 `desktop/*.cjs` 的改动，`npm test` 必须真跑（不进 Vite 构建，lint 查不出语法错）。
5. 涉及 `src/*.jsx` 的改动，`npm run build` 必须通过。
6. 遇到本文没写清楚的，**停下来在 PR/提交说明里列出问题，不要自行发挥**。特别是权限与账本相关的分支，猜错等于安全事故。

---

## 1. 目标与非目标

### 1.1 目标（本期交付）

把现有的"单机 AI 工作台"改造成**"一个 boss + 若干有编制的员工"的最小可运行形态**：

1. 员工（bot）是一等对象：有说明书、有状态、有月薪、有产出、有考核。
2. 现有 `morning-news` 的定时流水线被泛化成**通用执行引擎**，情报员是它的第一个使用者，但引擎不认识"新闻"。
3. 每个员工一个钱包，超支只停自己；全局额度改为 ¥22 上限（区间 ¥10–50）。
4. 现有 56 个 action 全部有契约表，标明"是否可被员工调用 / 是否只读 / 是否花钱"，员工只能调白名单；本期新增的约 12 个 action 必须在同一张卡内登记契约。
5. 员工产出**不直接落库**，进收件箱等 boss 确认（复用现有 `suggestions → confirm` 语义）。
6. 三个界面：待我拍板 / 团队 / 账本。

### 1.2 非目标（本期明确不做）

| 不做 | 原因 |
| --- | --- |
| 多进程 / 常驻服务 / HTTP 服务端 | 单进程单写者是最重要的安全前提，见 §3.1 |
| 自由 agent 循环（"帮我把面试准备好"自主跑完） | 本期只做固定流水线；自由循环要先把护栏从 4/56 扩到多数，属下一期 |
| YAML 解析器 / 新 npm 依赖 | 说明书存 JSON，UI 用表单，零新依赖 |
| 云 VM、自动登录第三方网站操作 | 与本地优先原则冲突，且有封号风险 |
| 手机端 / IM 通道 | 独立议题，不在本期 |
| 修改 `src/LearnPage.jsx`、`src/TodayPage.jsx`、`desktop/learn.cjs` | WorkBuddy 独占 |
| `contents` 容量上限 / 归档 | 需要 boss 决定保留策略，本期只在风险表登记（§14 R6） |
| 招聘/学习/健身三个员工的完整业务实现 | 本期只交付**引擎 + 情报员 + 治理层**；其余员工在 P5 之后按同一 `kind` 接口逐个加 |

### 1.3 一句验收标准

> 装好之后，boss 在"团队"页点一次"试跑"，情报员按说明书搜索、筛选、生成，**产出出现在"待我拍板"**；boss 点"采纳"才写入数据库；账本页显示这次花了多少钱、从哪个钱包扣的；把某个员工月薪改成 0，它下次运行会明确说"没钱，已停"，而其他员工照常工作。

---

## 2. 现状锚点（写代码前必须核对的事实）

| 事实 | 位置 | 数值 |
| --- | --- | --- |
| action 总数 | `service.cjs` 36 + `main.cjs` 21，去重 | **56** |
| `SCHEMA_VERSION` | `core.cjs:11` | **3** |
| 状态集合 | `freshState()` | 20 个数组 + `settings`/`profile`/`newsMeta` |
| 主业务 dispatch | `service.cjs:88` `async action(name, p)` | 单个 `switch`，1310 行 |
| 桌面层 dispatch | `main.cjs:186` `desktopAction(name, p)` | 单个 `switch` |
| 唯一写者 | `store.cjs` sql.js + `persist()` 全量导出 | 无锁，靠单进程 |
| 写放大 | `store.cjs:50-59`：`db.export()` → tmp → **复制一份 .bak** → rename | 单次保存 = 3 倍 IO |
| 预算校验 | `store.cjs:77-97` `reserve()`，读 `settings.monthlyBudget` | 全局单池，0–10 元 |
| 预算上限硬编码 | `core.cjs:343` `['monthlyBudget', 0, 10]` | **必须改** |
| 晨报单例 | `morning-news.cjs` 213 行，`MORNING_CONTROLLER = 'morning-news'` | 写死一个 |
| 晨报调度 | `morning-runtime.cjs:79` `setInterval(30s)` + `unref()` + `powerMonitor.resume` | 单控制器 |
| 晨报事实核验 | `morning-news.cjs:150-167` 模型只回 `id`，正文按 id 关联 | **本仓库最有价值的设计，必须继承** |
| 晨报测试 | `tests/morning-news.test.cjs` 306 行 | 改造后**必须继续全绿** |
| 前端页面 | `src/App.jsx:30-38` `NAV` 7 项 | today/brief/morning/learn/career/plans/practice |
| preload 暴露面 | `preload.cjs` 只有 `invoke` + `onChange` | **不扩大** |
| 恢复路径 | `core.cjs:389` `safeRestore()` 只复制数组 + profile/settings/newsMeta | **新增的 `org` 会被丢掉**，见 §4.5 |

---

## 3. 目标架构

### 3.1 硬前提：保持单进程单写者

```
┌──────────────────────── Electron 主进程（唯一写者）────────────────────────┐
│  main.cjs             IPC 路由 / 托盘 / 通知 / 开机自启（结构不变，只加 action）│
│  ├─ service.cjs       56 action dispatch ── 外层加：契约校验 + 权限闸门 + 记账  │
│  ├─ contracts.cjs ★   56 条 action 契约（只读/写入/花钱/员工可调）            │
│  ├─ office/           ★ 治理层（不产生内容，只做规则）                        │
│  │   ├─ org.cjs       编制、钱包定义、额度换算                                │
│  │   ├─ instructions.cjs  说明书 schema + 校验器 + 编译（约束/判断分离）      │
│  │   ├─ ledger.cjs    钱包账本（包 store.reserve/settle）+ 真实余额           │
│  │   ├─ gate.cjs      权限闸门 + 审批队列（幂等）                             │
│  │   └─ roster.cjs    员工生命周期：draft→probation→active→paused            │
│  ├─ bot/              ★ 执行层（不产生内容，只跑流程）                        │
│  │   ├─ controller.cjs  通用执行引擎（由 morning-news 泛化）                  │
│  │   ├─ scheduler.cjs   多控制器调度（由 morning-runtime 泛化）               │
│  │   └─ kinds/news.cjs  情报员 kind 适配器                                    │
│  └─ morning-news.cjs  保留为薄兼容层（导出名与行为不变，内部委托 controller）  │
└───────────────────────────────────────────────────────────────────────────┘
        ↑ IPC（window.assistant.invoke）
┌──────────────────────── 渲染进程（无 node，无文件）──────────────────────────┐
│  App.jsx  NAV 增 3 项；旧 7 页保留为"员工工作区"                              │
│  新增 InboxPage / TeamPage / LedgerPage + team.css                            │
└───────────────────────────────────────────────────────────────────────────┘
```

★ = 本期新增。

**为什么坚持单进程**：`store.cjs` 是内存数据库全量覆盖写。第二进程 = 静默数据丢失，且不报错。所有"常驻""多端"的收益都不值得这个代价，直到存储层换成真正的服务端数据库。

### 3.2 新增模块职责边界

| 模块 | 做什么 | 明确不做 |
| --- | --- | --- |
| `contracts.cjs` | 声明 action 的形状与风险等级 | 不执行 |
| `gate.cjs` | 判断"这个员工能不能做这件事" | 不做业务校验 |
| `ledger.cjs` | 扣钱、查余额、算还剩多少 | 不决定给谁多少（那是财政员 + boss） |
| `instructions.cjs` | 说明书结构校验与编译 | 不生成说明书（那是培训员） |
| `controller.cjs` | 按 kind 跑一轮流水线、记 trace | 不认识任何业务字段（全部来自 spec + kind 适配器） |
| `kinds/news.cjs` | 把 spec 翻译成"搜什么、怎么筛、怎么核验" | 不写数据库、不算账 |
| `roster.cjs` | 状态机与考核 | 不做权限判定 |

---

## 4. 数据模型 v4

### 4.1 新增/变更总览

`SCHEMA_VERSION: 3 → 4`。新增 4 个集合、扩 2 个现有对象、`usage` 表加 2 列。

```js
// freshState() 新增键
org: {
  budgetTotal: 22,          // 月度总额度（元），区间 10–50
  month: '',                // 'YYYY-MM'，跨月时由 rollover 重置
  wallets: {                // 每类一个额度；bot:<id> 由财政员分配
    trainer: 0.5,           // 培训员
    finance: 0.2,           // 财政员
    secretary: 1.5,         // 秘书
    boss: 8.5,              // boss 自用（直接聊天）
    pool: 8.0,              // 专员配额池（未分配的员工的总额）
    reserve: 2.3,           // 备用金（加班申请从这里出）
  },
  realBalance: null,        // DeepSeek 真实余额（元）
  realBalanceAt: '',        // ISO 时间
  realBalanceError: '',     // 取余额失败的说明（不阻断）
  carryOver: {},            // { walletKey: amount } 上月结转
  feeRate: 0.0,             // 管理费不额外抽成，骨干走独立钱包（见 §8.2）
  version: 1,
},

bots: [],        // 员工
deliveries: [],  // 员工产出（收件箱）
reviews: [],     // 审批与签收（幂等令牌）
audit: [],       // 员工动作留痕（谁·何时·调了什么·结果）
```

**关键设计：钱包额度存 `org.wallets`，实际花费不存这里。** 花费永远从 `usage` 表按 `wallet` 列聚合。理由：两处记账必然不一致，`usage` 是唯一事实。`org.wallets[k]` 只是"本月这张卡的上限"。

### 4.2 `bots[]` 结构

```js
{
  id: 'bot_xxx',                 // 稳定 ID，勿改
  name: '情报官',                 // 1–24 字
  kind: 'news',                  // 见 KIND_REGISTRY，决定执行引擎走哪条适配器
  mission: '每天早上把昨天真正重要的事，压成 5 条给我。',
  status: 'draft'|'probation'|'active'|'paused',
  spec: { ... },                 // 说明书，见 §5
  permissions: 'read'|'propose'|'write',   // 只能由 boss 签（§7.3）
  salary: 3.0,                   // 月薪，与 org.wallets['bot:'+id] 必须一致
  createdAt, updatedAt,
  probation: { startedAt, days: 3, marks: [{ deliveryId, verdict: 'good'|'bad', at }] },
  stats: { runs: 0, accepted: 0, rejected: 0, lastRunAt: '', lastStatus: '', spentMonth: 0 },
  run: null,                     // 本轮 trace，结构见 §6.3
  archivedAt: '',                // 停用时间，不做删除
}
```

**没有删除接口。** 停用 = `status: 'paused'`，历史全留。见 `02` 文档 D3 的同源理由。

### 4.3 `deliveries[]` 结构

```js
{
  id: 'dlv_xxx',
  botId, botName, kind,
  day: '2026-10-23',             // 归属日（每日任务用于幂等）
  slot: 'morning',               // 同一 bot 同日可有多个 slot（如早报/晚报）
  title: '昨日新闻晨报 · 10-22',
  schema: 'news.items.v1',       // 决定前端渲染器
  payload: { items: [...] },     // 已通过 kind 的核验，模型只贡献文本
  status: 'pending'|'accepted'|'rejected'|'archived',  // archived = 秘书压缩掉
  visibility: 'show'|'archive',  // 秘书三档中的前两档（第三档也落成 archive，不真删）
  cost: 0.093,                   // 本轮真实花费
  createdAt, decidedAt, decidedBy: 'boss'|'auto',
}
```

**`visibility: 'archive'` 不是隐藏。** 前端"已归档"一栏默认折叠，但一次点击可见、可搜索。对应 D3"可压缩不可隐藏"。

### 4.4 `reviews[]`（幂等令牌）

```js
{
  id: 'rvw_xxx',
  token: 'sha256(deliveryId + ':' + action + ':' + decision)',  // 幂等键
  target: { type: 'delivery'|'bot'|'salary'|'overtime', id },
  decision: 'accept'|'reject'|'approve'|'deny',
  by: 'boss',
  at: ISO,
  result: { ok: true, appliedId: 'task_xxx' },  // 实际落了什么
}
```

**为什么需要 token**：bot 形态下确认靠"编号回复"，重复发送是常态。没有幂等键就会出现同一份晨报被采纳两次、同一份说明书被签两次。

**规则**：任何 `*.confirm` / `*.approve` 类动作，先查 `reviews` 里有没有同 token 记录；有则直接返回原 `result`，不重复执行（但必须真的重放原结果，不是返回空）。

### 4.5 `usage` 表扩展 + 恢复路径修正

```sql
ALTER TABLE usage ADD COLUMN wallet TEXT DEFAULT 'boss';
ALTER TABLE usage ADD COLUMN bot_id TEXT DEFAULT '';
```

在 `Store.open()` 里，建表语句之后、读取 state 之前执行；用 `PRAGMA table_info(usage)` 判断列是否已存在，避免二次 ALTER 报错。

**`safeRestore()` 必须同步改**（`core.cjs:389`）。它现在只复制数组键和 `profile/settings/newsMeta`，所以：

> `data.import` 导入一份 v4 备份后，`bots`/`deliveries`/`reviews`/`audit` 会正确恢复，**但 `org` 会悄悄回到默认值**——于是所有钱包变成默认额度，而 `usage` 流水还是旧的，界面上每个钱包瞬间显示"超支"。

修法：在 `safeRestore` 里显式 `s.org = { ...s.org, ...(object(migrated.org) ? migrated.org : {}) }`，并对 `budgetTotal`/`wallets` 做 `bounded` 与类型校验。**任务卡 T2 附带这条的测试。**

---

## 5. 说明书（spec）规格

### 5.1 为什么是 JSON 而不是 YAML

说明书对 boss 呈现为一份可读文档（前端渲染成分节卡片），存储为 JSON 对象。

- 不引入 YAML 解析依赖（本仓库依赖已 13 个，且新依赖会扩大攻击面与打包体积）
- 校验器直接对对象工作，不用先解析
- 需要"给别人看/贴出去"时，前端导出为格式化文本即可

如果 boss 未来坚持要手写 YAML，再单独做解析器，属独立任务。

### 5.2 结构

```js
spec = {
  version: 1,

  // 一、职责（人读，也进 prompt）
  duties: [ { id: 'd1', text: '每天 07:00 交一份昨日要闻，5–8 条。' } ],

  // 二、时间（代码执行，模型不可见）
  schedule: {
    type: 'daily' | 'weekly' | 'manual',
    at: '07:00',                  // HH:mm，24 小时制
    days: [1,2,3,4,5],            // weekly 必填，1=周一
    graceMinutes: 240,            // 允许补跑窗口（错过 at 后多久内仍执行）
  },

  // 三、输入（代码执行）
  inputs: {
    sources: [
      { type: 'search', value: '国内重要新闻' },
      { type: 'rss', value: 'cn-china' },        // 引用 newsSources[].id
    ],
    sinceHours: 24,               // 1–168，硬上限防烧钱
    maxCandidates: 32,            // 1–60
  },

  // 四、判断（进 prompt）
  judgment: {
    criteria: ['影响面大的政策或行业变化', '与 AI/软件/游戏相关'],
    exclude: ['融资快讯', '榜单与排行'],
    count: 6,                     // 1–20
    tone: '冷静、具体，不用形容词堆砌',
  },

  // 五、输出（代码执行）
  output: {
    schema: 'news.items.v1',      // 必须有渲染器，见 §10.3
    channel: 'inbox',             // 本期固定 inbox
  },

  // 六、成本（代码执行）
  budget: { monthly: 3.0, perRun: 0.4 },

  // 七、试岗（代码执行）
  probation: { enabled: true, days: 3, minAcceptRate: 0.6 },

  // 八、权限申请（只能"申请"，不能生效，见 §7.3）
  permissionsRequest: 'propose',
}
```

### 5.3 校验器（`instructions.validate(spec, ctx)`）

返回 `{ ok, errors: [{ code, field, message }] }`，**不抛异常**（要给 UI 逐条标红）。

| 错误码 | 触发条件 | 文案 |
| --- | --- | --- |
| `E_NAME` | `bot.name` 为空或 > 24 字 | 员工名字需 1–24 字 |
| `E_KIND` | `kind` 不在 `KIND_REGISTRY` | 暂不支持这类员工 |
| `E_DUTY_EMPTY` | `duties` 为空 | 至少要写一条职责 |
| `E_TIME` | `at` 不匹配 `/^([01]\d|2[0-3]):[0-5]\d$/` | 时间格式应为 HH:mm |
| `E_DAYS` | `weekly` 但 `days` 为空 | 每周任务需选择星期 |
| `E_SINCE` | `sinceHours` 不在 1–168 | 回溯时长限 1–168 小时（防单轮烧光预算） |
| `E_SOURCE` | `sources` 为空 / `rss` 引用不存在的 source id | 来源不存在或未启用 |
| `E_COUNT` | `count` 不在 1–20 | 条数限 1–20 |
| `E_SCHEMA` | `output.schema` 无渲染器 | 输出格式无对应渲染器 |
| `E_PERM` | `permissionsRequest` 不是 `read`/`propose` | 员工权限只能申请只读或提议 |
| `E_BUDGET` | `monthly > 该员工已分配额度` 或 `perRun > monthly` 或 `perRun > 1` | 单轮上限不能超过月薪；单轮上限 ≤ ¥1 |
| `E_BUDGET_TOTAL` | 所有 active bot 的 monthly 之和 > `org.wallets.pool` + 结转 | 专员配额池不够分 |

**`E_BUDGET` 是本设计里最重要的防线。** 一份把 `sinceHours` 写成 720 的说明书，能让一个员工在一天内烧掉一周额度。所以 `sinceHours`、`count`、`perRun` 三个数都必须双向夹紧：**说明书写了也夹，UI 填了也夹**。

### 5.4 编译（`instructions.compile(spec)`）

产出两个东西，分开喂：

```js
{
  constraint: {                    // 代码执行，绝不进 prompt
    due: { type, at, days, graceMinutes },
    window: { start, end },        // 由 at + sinceHours 算出绝对时间
    limit: { candidates: maxCandidates, items: count, perRun },
    sources: [...],                // 已解析成可执行描述
    schema, probation,
  },
  judgment: {                      // 进 prompt
    text: '职责：…\n判断标准：…\n排除：…\n语气：…\n条数：6',
  },
}
```

**不可协商的规则：`constraint` 里的任何字段都不能出现在 prompt 里。** 模型无法执行"7 点"，把它写进 prompt 只会让它编造"我会在 7 点推送"。这条在 P2 的验收里要检查：抓取 prompt 文本，断言不含 `07:00` / `sinceHours` 等字样。

---

## 6. 执行引擎

### 6.1 从 `morning-news.cjs` 继承什么（不许丢）

| 能力 | 现有位置 | 泛化后 |
| --- | --- | --- |
| 时区安全窗口（固定 UTC+8，不看系统时区） | `morningWindow` | `bot/window.cjs`，按 `spec.schedule` 算 |
| 幂等（当天已生成跳过） | `:86` | 按 `(botId, day, slot)` 查 `deliveries` |
| 重试 3 次 / 间隔 15 分钟 | `:89-90` | 不变，计数在 `bot.run.attempts` |
| 硬超时 10 分钟 | `:119` | 不变，`AbortController` |
| 阶段进度 + `changed()` | `run.stage` | 保留，`stage` 项变成 `执行器` 通用字段 |
| **事实核验（模型只回 id）** | `:150-167` | 变成 kind 适配器的**强制契约**，见 §6.4 |
| 去重 + 双黑名单 | `:46-58` | 搬到 `kinds/news.cjs`，黑名单来自 settings（暂不按 bot 分） |
| 中断标记（重启后 running→interrupted） | `service.cjs:37-40` + `store.cjs:42-46` | 泛化到所有 bot 的 `run` |
| 通知 / 托盘 / 开机自启 | `morning-runtime.cjs:24-51` | 保留，托盘文案改为"有 N 位员工在编" |

### 6.2 接口

```js
// bot/controller.cjs
class BotController {
  constructor(service, bot, { kind, now = () => new Date() })
  get due()                      // 依据 compile(spec).constraint.due 与 now
  async tick()                   // 幂等入口：due 且今天没跑过才 start()
  async start(trigger)           // trigger: 'timer'|'manual'|'resume'
  async execute()                // 阶段机，见 §6.3
  cancel(reason)                 // abort
}
```

`service.controllers: Map<controllerId, AbortController>` **键从固定 `'morning-news'` 改成 `bot:<id>`**。`run.cancel` action 已按 `p.id` 取控制器，不需要改签名。

### 6.3 阶段机（固定六段，任何 kind 都走同样六段）

```
①collect   按 constraint.sources 取候选（search / rss）
②filter    本地去重、时间窗过滤、黑名单、上限截断（零 token）
③judge     一次模型调用：从候选里选 + 写理由/摘要（只回 id）
④verify    ★ 代码按 id 关联原件；任何 id 对不上、任何文本无 evidence → 整轮作废
⑤render    按 output.schema 组装 payload
⑥deliver   写 deliveries（status=pending）+ 通知；不写业务表
```

`bot.run` 的 trace：

```js
run = {
  id: 'run_xxx', botId, slot,
  status: 'queued'|'running'|'complete'|'partial'|'failed'|'timeout'|'cancelled'|'interrupted',
  stage: '①采集：搜索「国内重要新闻」',
  startedAt, finishedAt, attempts, retryAt,
  errors: [{ stage, message }],
  steps: [ { stage, tool, ms, ok } ],     // 粗粒度，不存 prompt/响应正文
  cost: 0.0, wallet: 'bot:xxx',
}
```

**`steps` 不存 prompt 与模型原文。** 理由：数据库是全量 JSON 落盘，存原文会让库以每天几十 KB 的速度膨胀；排障只需要"哪一段失败、耗时多少"。

### 6.4 kind 适配器契约（`bot/kinds/*.cjs`）

```js
module.exports = {
  id: 'news',
  schemas: ['news.items.v1'],
  estimate(spec) { return { calls: 1 + spec.inputs.sources.length, tokens: ... } },  // 给预算预估
  plan(spec, ctx) { return { queries: [...], rssIds: [...] } },                     // ①collect 用
  filter(candidates, constraint) { return { items, dropped: {...} } },              // ②filter 用
  prompt(spec, candidates) { return { kind: '昨日新闻晨报', text: '...' } },        // ③judge 用
  verify(raw, candidates) { return { items } },  // ④ 必须抛错而不是返回空
  render(items, spec) { return { title, payload } },                                // ⑤
};
```

**`verify` 的实现约束（照抄 `morning-news.cjs:155-167` 的精神）**：

1. 模型返回的每个 `id` 必须能在候选里找到，否则 `throw Error('产出包含无效条目')`
2. 同一条目不得重复
3. 任何需要展示的文本必须有对应 `evidence` 非空，否则 `throw`
4. 标题/链接/来源**永远取自候选，不取自模型**
5. 抛错后由 controller 计入 `attempts` 并按重试策略处理，**不允许"过滤掉坏条目后继续"**

第 5 条是故意保守的：宁可整轮失败重试，也不要产出"少了三条、你还以为今天就三条"的东西。

### 6.5 调度（`bot/scheduler.cjs`）

由 `morning-runtime.cjs` 泛化，保留外部行为：

- 30 秒 `setInterval`，`unref()`
- `powerMonitor.resume` → `tick()`
- `storageBusy()` 时跳过
- 托盘与开机自启：只有"至少一个 active 员工"时才创建托盘

**多员工不排队、不并发限制。** 同一进程内 `store.persist()` 是同步的，不会交错。真实的并发风险是"同时跑三个员工的 AI 调用把月度额度一次性吃光"——这由 `perRun` 预算和 `E_BUDGET` 挡住，不需要调度队列。**不要实现队列/优先级/错峰**，那是跨进程才需要的东西，会在本期引入无收益复杂度。

---

## 7. 工具契约与权限闸门

### 7.1 `contracts.cjs`

56 个 action 全部登记。结构：

```js
// 键 = action 全名
'task.add': {
  effect: 'write',          // read | write | spend | native
  botAllow: false,          // 员工能否直接调用
  params: { title: 'string!', minutes: 'number', today: 'boolean' },
  desc: '新增一条任务',
},
'snapshot': { effect: 'read', botAllow: true, params: {}, desc: '读取全量状态' },
'job.search': { effect: 'spend', botAllow: true, params: { keyword: 'string!' }, desc: '搜索岗位' },
'task.confirm': { effect: 'write', botAllow: false, neverBot: true, ... },
```

字段语义：

| 字段 | 含义 |
| --- | --- |
| `effect: 'read'` | 不改状态、不花钱 |
| `effect: 'write'` | 改 state |
| `effect: 'spend'` | 会产生 API 费用（包括所有 `ai.*` 间接调用） |
| `effect: 'native'` | 系统级（对话框、打印机、外部浏览器），**员工永不可调** |
| `botAllow` | 员工可直接调用 |
| `neverBot` | 显式禁止（确认类、删除类、迁移类），优先级高于 `botAllow` |
| `params` | `'type!'` 表示必填；仅做类型与必填检查，不做业务校验 |

**范围控制**：本期只给"员工白名单"（约 14 条）写完整 `params`；其余写 `{ effect, botAllow: false }` 即可，但 56 条必须一条不漏地出现——漏一条就等于运行期拒绝，功能直接挂。

**契约表的完备性不靠人记，靠测试动态比对**：`tests/contracts.test.cjs` 读取 `service.cjs` 与 `main.cjs` 源码，正则抽出全部 `case 'x.y'`，与 `ACTIONS` 的键做集合比对，两边差集必须为空。这样新增 action 忘了登记会立刻红。

**本期新增的 action**（登记在对应任务卡里，不要提前写）：

| 新增 | 用途 | effect | botAllow |
| --- | --- | --- | --- |
| `bot.list` | 读花名册 | read | true |
| `bot.run` | 手动触发一轮 | spend | true |
| `bot.save` | 存说明书（草案态） | write | false |
| `bot.approve` | 签权限 + 录用 | write | false（`neverBot`） |
| `bot.pause` / `bot.resume` | 停用 / 复职 | write | false |
| `delivery.decide` | 采纳 / 不要 | write | false（`neverBot`） |
| `delivery.archive` | 展开已归档 | read | true |
| `salary.plan` | 生成分配方案 | spend | false |
| `overtime.request` / `overtime.approve` | 加班申请 / 批准 | write | false |
| `balance.refresh` | 读真实余额 | read | false |

### 7.2 `service.action()` 入口加壳

```js
async action(name, p = {}) {
  const c = contracts[name];
  if (!c) throw Error(`未知操作：${name}`);          // 从"静默走 default"变成"明确拒绝"
  contracts.checkParams(c, p);                        // 类型/必填
  const ctx = { actor: p.__actor || 'boss' };          // '__actor' 由内部调用方注入，IPC 层剥离
  if (ctx.actor !== 'boss') gate.assertCan(ctx.actor, name, c);
  return this.dispatch(name, p, ctx);
}
```

- `__actor` 只能由主进程内部设置（`gate.runAs(botId, fn)`），**IPC 传入的 `__actor` 必须被剥离并忽略**，否则前端一行代码就能冒充员工。
- `dispatch()` 就是现在那个 `switch`，**case 内容一行不改**。允许把 `switch` 原样搬进 `dispatch` 私有方法，不算重构（这是加壳的必要前提）。

### 7.3 权限三档与实际边界

| 档 | 员工能做什么 | 落地方式 |
| --- | --- | --- |
| `read` | 只能调 `effect: 'read'` 且 `botAllow` 的 action | `gate` 拦截 |
| `propose` | 可以调 `spend`（在预算内），产出只进 `deliveries` | `gate` 拦截 + controller 只写 deliveries |
| `write` | 可调部分 `write` action，但**确认类永远不行** | 白名单 + `neverBot` |

**`write` 档本期不开放。** `boss` 在界面上能看到这一档并可以勾，但保存时校验器返回 `E_PERM_WRITE_DISABLED`（文案："本期只能授予只读或提议，写入权限待护栏覆盖率提升后开放"）。

原因：56 个 action 里只有 4 个做事实核验。让员工直接写库，幻觉的破坏面会从"摘要写错一句"变成"它自己确认了一个不存在的面试"。

**培训员永远不能设置 `permissions`。** 它只能填 `permissionsRequest`，且只能是 `read`/`propose`。真正生效的 `bot.permissions` 只有 `bot.approve` 这一个 action 能写，而 `bot.approve` 的 `botAllow` 是 `false`、`neverBot` 是 `true`。

### 7.4 确认类动作清单（`neverBot`）

```
task.confirm  plan.confirm  notice.confirm  practice.answer
bot.approve   bot.save     salary.plan     overtime.approve  delivery.decide
storage.*     data.*       settings.save   key.save
learn.pdf     external.open file.*          media.install
```

判定标准一句话：**凡是"把别人的判断变成事实"或"改变程序自身配置"的动作，员工永远不能调。**

---

## 8. 账本与预算

### 8.1 钱包模型

```
org.wallets = {
  trainer: 0.5,      finance: 0.2,     secretary: 1.5,
  boss: 8.5,         pool: 8.0,        reserve: 2.3,
  'bot:bot_news': 3.0,                  // 每个 active 员工一个
}
```

- `pool` 是"专员配额池"，不是钱包。财政员从 `pool` 划给 `bot:<id>`，划完 `pool` 减少、员工钱包增加，**总额不变**。
- 骨干三个钱包的额度由 boss 在账本页直接填（培训员 0.5 / 财政员 0.2 / 秘书 1.5），不由财政员定。原因见 `02` §D4：管钱的人不能给自己发工资。
- 结转：月末 `rollover` 时，每个钱包的余额取 `min(余额, 一个月额度)` 进 `org.carryOver`，超出部分回 `pool`。

### 8.2 扣费路径

`store.reserve(kind, amount, { wallet = 'boss', botId = '' })`：

1. 取 `quota = org.wallets[wallet] + (org.carryOver[wallet] || 0)`；钱包不存在 → 抛 `钱包未配置`
2. `usage(wallet)` 聚合本月该钱包 `spent + reserved`
3. `spent + reserved + amount > quota` → 抛 `本月该员工额度不足：上限 ¥X，已用 ¥Y。本地功能不受影响。`
4. **真实余额守门**：若 `org.realBalance !== null` 且 `org.realBalance < amount` → 抛 `DeepSeek 账户余额不足（¥X），请充值后再试。`
5. 插 `usage` 行（带 `wallet`、`bot_id`），`persist()`

`settle()` 不变，只多写 `wallet`。

**预留价必须修正。** 现在 `ai.cjs:18-23` 按 `settings.inputPrice/outputPrice`（默认 2 / 8，即高峰价）预留。空闲时段真实价是它的一半，于是**账本会比真实账单高一倍**，¥10 上限会明显误报。改法：

- `settings` 增加 `peakHours: [[9,12],[14,18]]`（本地时间，仅工作日）
- 新增 `core.priceAt(now)` 返回 `{ input, output, peak: boolean }`
- `ai.request` 用 `priceAt()` 算预留；`settle` 仍用接口返回的真实 usage 算实际费用

这是纯增量改动，不改任何业务逻辑，但能让账本可信。**任务卡 T6。**

### 8.3 真实余额

```
GET https://api.deepseek.com/user/balance
Authorization: Bearer <key>
```

- 界面刷新时**不**调；每天最多一次（`org.realBalanceAt` 距今 > 24h 才调）
- 失败只写 `org.realBalanceError`，**不阻断任何功能**（无网络时软件必须照常可用）
- 实现前请先用真实 Key 验证返回结构；字段对不上就按"取不到"处理，不要猜字段名
- 真实余额 < ¥10 → 账本页提示；< ¥3 → 调度器跳过所有定时任务（`tick()` 直接 return），但手动触发仍允许

最后一条的理由：**别让员工在你没钱的时候还在后台烧钱**，但也别把 boss 手动试跑的权利一起掐掉。

---

## 9. 三个骨干的行为规格

骨干也是 bot（`kind: 'staff'`），但它们**不产出业务内容**，只产出"决定"，且决定必须过 `schemas.cjs` 校验。

### 9.1 培训员（`office/trainer`）

| 项 | 规格 |
| --- | --- |
| 输入 | boss 的一段自然语言需求 + 现有编制（名字/kind/职责，不含钱包细节） |
| 输出 schema | `员工草案`：`{ name, kind, mission, duties[], schedule, inputs, judgment, output, permissionsRequest, budgetSuggestion, questions[] }` |
| 校验 | `E_NAME/E_KIND/E_DUTY_EMPTY/E_TIME/E_DAYS/E_SINCE/E_SOURCE/E_COUNT/E_SCHEMA/E_PERM/E_BUDGET` 全部适用；`budgetSuggestion` 不得超过 `pool` 剩余 |
| 落库 | **不落库**。产出进 `rosterDrafts`（写进 `deliveries`，`schema: 'staff.draft.v1'`），等 boss 在"待我拍板"里签 |
| 失败处理 | `questions` 非空时**不生成草案**，只把问题推给 boss（"我还需要知道：你想要几条、几点要"）。禁止在信息不足时硬编一份 |
| 不能做 | 设 `permissions`、设 `salary`、直接创建 bot、修改已有 bot 的说明书 |

### 9.2 财政员（`office/finance`）

| 项 | 规格 |
| --- | --- |
| 触发 | 每月 1 日 + boss 点"重算分配" + 员工申请加班 |
| 输入 | 总额度、各员工上月花费与产出采纳率、当前 `pool` 余额 |
| 输出 schema | `预算方案`：`{ month, allocations:[{botId, monthly, reason}], reserve, rationale }` |
| 校验 | Σ allocations + reserve + boss + 骨干三钱包 == budgetTotal（容差 ¥0.01），否则拒绝 |
| 落库 | 不直接落。生成 `deliveries(schema:'org.budget.v1')` 等 boss 一键确认 |
| 加班审批 | boss 申请 → 财政员给建议（批/不批 + 理由）→ **boss 点确认才生效**。单次上限 = `reserve` 的 30% |
| 不能做 | 改骨干自己的钱包额度、改说明书、改权限 |

### 9.3 秘书（`office/secretary`）

| 项 | 规格 |
| --- | --- |
| 触发 | 每天 `at` 时间一次（默认 21:30），汇总当日所有 `deliveries` |
| 输入 | 当日全部 deliveries（含 pending/rejected）、各员工花费、`capacity` 与任务完成情况 |
| 输出 schema | `日报`：`{ headline, show:[deliveryId], archive:[deliveryId], conflicts:[{type, text, evidence}], spend:{...}, nextActions:[...] }` |
| 约束 | `show ∪ archive` 必须覆盖当日全部 deliveries（**不许丢**）；`show` 最多 8 条 |
| 冲突检测 | 至少实现三类：①总时长 > `settings.dailyMinutes` ②同一岗位被两个来源给出不同截止日 ③某员工连续 3 天零产出 |
| 不能做 | 删除任何 delivery、改任何员工状态、代替 boss 做 `accept` |

**秘书是唯一有全局视野的角色，也是最容易被不信任的角色。** 所以它的输出必须可机械核验：`show ∪ archive` 覆盖全集这条规则，由代码断言，不靠 prompt 自觉。

---

## 10. 界面规格

### 10.1 导航变更（`src/App.jsx:30-38`）

```js
const NAV = [
  ['inbox', '待我拍板', Inbox],        // ★ 新，放最前，作为默认页
  ['team', '团队', Users],             // ★ 新
  ['ledger', '账本', Wallet],          // ★ 新
  ['today', '今日', Home],
  ['brief', '信息简报', FileText],
  ['morning', '昨日晨报', FileText],   // 保留，P3 后转为"情报官工作区"
  ['learn', '学习', BookOpen],
  ['career', '求职中心', Briefcase],
  ['plans', '目标与计划', Target],
  ['practice', '面试练习', MessagesSquare],
];
```

默认页从 `today` 改为 `inbox`。`main.cjs:98` 的 `navigate` 白名单要同步加 `inbox/team/ledger`，否则通知点击跳不过去。

**旧页面全部保留。** 不删、不改结构，它们是"某个员工的详细工作区"。本期只新增三个页面。

### 10.2 三个新页面

**InboxPage（待我拍板）** — 唯一需要 boss 做决定的清单，按类型分组：

| 分组 | 来源 | 操作 |
| --- | --- | --- |
| 员工产出 | `deliveries.status='pending'` 且 `visibility='show'` | 采纳 / 不要 / 稍后 |
| 员工草案 | `deliveries.schema='staff.draft.v1'` | 签权限并录用 / 退回修改 |
| 加班申请 | `overtime` 类 delivery | 批准 / 拒绝 |
| 已归档 | `visibility='archive'` | 默认折叠，点击展开（**必须一步可达**） |

**TeamPage（团队）** — 花名册：名字、kind、状态、月薪、本月花费/额度、上次运行结果、采纳率。行内动作：试跑 / 编辑说明书 / 停用 / 复职。顶部一个"招人"按钮（进培训员对话）。

**LedgerPage（账本）** — 顶部一行：`DeepSeek 余额 ¥__ ｜ 本月已花 ¥__ ｜ 总额度 ¥22（剩 ¥__）`；下面六类钱包条形图；再下面本月流水（时间、员工、action、金额、状态）。**必须显示"这个数字是账本估算还是接口真实值"**，别让人误以为本地账本就是账单。

### 10.3 渲染器注册表

`src/renderers.jsx`：

```js
export const RENDERERS = {
  'news.items.v1': NewsList,        // 标题 + 来源 + 时间 + 摘要 + 原文链接 + 采纳按钮
  'staff.draft.v1': StaffDraft,     // 说明书分节卡片 + 权限勾选（只有 boss 能勾）
  'org.budget.v1': BudgetPlan,      // 分配表 + 一键确认
  'sec.daily.v1': SecretaryDaily,   // 头条 + 待看 + 已归档 + 冲突 + 花费
};
```

`instructions.validate` 的 `E_SCHEMA` 直接读这个表的键——**前后端只有这一个注册点**，避免"说明书能存但界面渲染不出来"。

### 10.4 不扩大 preload 暴露面

`preload.cjs` 保持 `invoke` + `onChange` 两个方法。所有新能力都走 `invoke('xxx.yyy', payload)`。

`AGENTS.md:69` 明确要求：改 preload 暴露面必须有说明。本期**不需要改**，如果实现中觉得需要，先停下来报告。

---

## 11. 协作与文件归属

### 11.1 需要在 T0 应用 `AGENTS.md` 补丁

```diff
 ## 文件归属

+**Codex 独占**（本期新增，WorkBuddy 不要修改）：
+
+- `desktop/morning-news.cjs`
+- `desktop/morning-runtime.cjs`
+- `desktop/contracts.cjs`
+- `desktop/office/**`
+- `desktop/bot/**`
+- `src/InboxPage.jsx`
+- `src/TeamPage.jsx`
+- `src/LedgerPage.jsx`
+- `src/team.css`
+- `src/renderers.jsx`
+- `tests/bot-*.test.cjs`
+- `tests/contracts.test.cjs`
+- `tests/org.test.cjs`
+
 **WorkBuddy 独占**（Codex 不要修改）：
```

```diff
 ## 数据版本

-- `desktop/core.cjs` 的 `SCHEMA_VERSION` **当前为 3**，由 WorkBuddy 维护，Codex 不得修改。
+- `desktop/core.cjs` 的 `SCHEMA_VERSION` **当前为 4**。版本号由"当期负责迁移的一方"修改，
+  但必须与"迁移函数 + 迁移测试"在同一次提交内完成。2026-10 起由 Codex 维护（v3→v4）。
+- 旧规则"由 WorkBuddy 维护、Codex 不得修改"已废止：它会让迁移无法落地。
```

以上为原稿补丁，不可直接照抄：先确认 06 的 D1；T0 保持当前版本为 3，T1 升级迁移时才同步写 4。规则冲突不能视为自动获得修改权限。

### 11.2 共享文件改动清单（本期会碰的）

| 文件 | 改动 | 风险 |
| --- | --- | --- |
| `desktop/service.cjs` | 加 `dispatch()` 包装、`controllers` 键改 `bot:<id>`、新增约 12 个 action | 高（1310 行，共享） |
| `desktop/core.cjs` | `SCHEMA_VERSION`、`freshState` 加键、`migrateState` 加 v4 分支、`safeRestore` 修 `org`、`priceAt` | 高（数据安全） |
| `desktop/main.cjs` | 新增 action 路由、`navigate` 白名单 | 中 |
| `desktop/store.cjs` | `usage` 加列、`reserve` 加钱包、`save` 节流 | 高（Codex 独占，但仍属高危） |
| `src/App.jsx` | NAV 三项 + 默认页 | 低 |
| `src/styles.css` | 只加不改 | 低（3928 行，改已有规则必冲突） |

**`service.cjs` 的改动必须分多次提交**（T4 契约壳、T7 引擎接入、T13 治理 action 各一次），不要一次改完。这样 WorkBuddy 的冲突窗口最小。

---

## 12. 分期、验收、估时

| 阶段 | 内容 | 估时 | 完成判据（可执行） |
| --- | --- | --- | --- |
| **P0** | 迁移 v4 + 契约表 + 账本骨架 + 保存节流 | 3–4 天 | `npm test` 全绿；`tests/migrate-v4.test.cjs` 通过；账本页能显示六类钱包；连续 20 次 `changed()` 只触发 ≤3 次 `persist` |
| **P1** | 执行引擎泛化 + 情报员（1 个 bot） | 2–3 天 | `tests/bot-controller.test.cjs` 覆盖六段与三类失败；情报员手动试跑产出进 inbox；现有 `morning-news.test.cjs` 306 行**全绿** |
| **P2** | 说明书校验器 + 花名册 + 招人流程 + 试岗 | 4 天 | 培训员产出草案 → boss 签权限 → 员工 `active`；试岗 3 天后按采纳率给出转正/退回建议；11 条错误码各有单测 |
| **P3** | 财政员 + 加班申请 + 真实余额 | 2–3 天 | 分配总和校验；钱包超支只停该员工（另一员工照跑）；真实余额取不到时软件完全可用 |
| **P4** | 秘书（日报 + 冲突检测） | 4 天 | `show ∪ archive` 覆盖全集有断言；三类冲突各有一个 fixture 触发 |
| 合计 | | **2.5–3 周** | |

**为什么 P1 只要 2–3 天**：执行引擎的十项能力已存在于 `morning-news.cjs`，P1 是"把固定值换成 spec 读取 + 键换成 botId"，不是新建。**如果 P1 超过 4 天，说明实现方式错了（在重写而不是泛化），停下来重新评估。**

### 12.1 P0 里最容易做错的三处

1. **迁移函数必须幂等**：`migrateState` 在 `safeRestore`、`Store.open` 两处被调用。对已经是 v4 的数据再跑一次不能报错、不能重置。
2. **`freshState()` 里 `org.month` 初始化为空**，在 `rollover()` 里补 `month !== 当月` 时重算结转。不要用 `new Date()` 在 `freshState` 里取值（会被测试固定时钟打乱）。
3. **`usage` 加列必须判存在**：`PRAGMA table_info(usage)`。sql.js 的 `ALTER TABLE ADD COLUMN` 对已存在列会抛错，而 `Store.open` 每次启动都跑。

---

## 13. 测试计划

现有 9 个测试文件、约 64 项必须继续全绿。新增：

| 文件 | 覆盖 | 关键断言 |
| --- | --- | --- |
| `tests/migrate-v4.test.cjs` | v3→v4 | 构造 v3 全量 fixture（含 `morningReport`、`usage` 行）→ 迁移后 `bots.length===1`、`spec.inputs` 来自 `settings.morningNewsTopics`、`newsMeta` 未被改写、`org.budgetTotal` 沿用旧 `monthlyBudget` 但不低于 10 |
| `tests/contracts.test.cjs` | 契约完备性 | 源码里所有 `case 'x.y'` 与 `ACTIONS` 键集合无差集；`neverBot` 与 `botAllow` 不同时为 true；所有 `effect:'spend'` 的 action 在 `ai.cjs` 里能找到调用点（防漏标） |
| `tests/org.test.cjs` | 账本 | 钱包额度独立；超支只影响该钱包；结转上限 = 一个月额度；`__actor` 从 IPC 注入被剥离 |
| `tests/bot-controller.test.cjs` | 引擎 | 六段顺序；`verify` 失败 → `status='failed'` 且**不产生 delivery**；超时 → `timeout`；重启时 `running`→`interrupted`；同 `(botId, day, slot)` 只跑一次 |
| `tests/instructions.test.cjs` | 校验器 | 11 条错误码各一例；`sinceHours=720` 被拒；`permissionsRequest='write'` 被拒；编译产物 `constraint` 中的时间/条数**不出现在** `judgment.text` |
| `tests/secretary.test.cjs` | 秘书 | `show ∪ archive == 全集`；`show.length <= 8`；三类冲突各触发一次 |
| `tests/store-throttle.test.cjs` | 节流 | 20 次 `changed()` → `persist` 调用 ≤3；`flush()` 后必须已落盘；退出前 flush 被调用 |

**测试写法**：沿用 `tests/morning-news.test.cjs` 的 fixture 风格（假 store + 假 ai + 可注入时钟）。**不要为测试引入新依赖。**

**必须新增的一条"反向测试"**：把 `ai.json` 的返回改成含一个不存在的 `id`，断言整轮失败、`deliveries` 为空、`run.errors` 有记录。这是全系统最重要的不变量，必须有测试钉住。

---

## 14. 风险登记

| # | 风险 | 触发条件 | 缓解 | 归属 |
| --- | --- | --- | --- | --- |
| R1 | 写放大拖慢界面 | `contents` 累积 + 一次流程多次 `changed()` | P0 节流 400ms + 退出 flush；`.bak` 复制改 10 分钟最多一次 | Codex |
| R2 | 预算误报导致全员停摆 | 预留按高峰价、真实按时段 | §8.2 `priceAt()` | Codex |
| R3 | 员工幻觉写库 | 护栏只覆盖 4/56 | 本期 `write` 档不开放；确认类 `neverBot` | 设计已封 |
| R4 | `data.import` 丢 `org` | `safeRestore` 只复制数组 | §4.5 显式修 + 测试 | Codex |
| R5 | 迁移事故 | `SCHEMA_VERSION` 改动 | 迁移前自动备份（已有）+ v3 fixture 测试 + 幂等 | Codex |
| R6 | `contents` 无上限 | 每条正文可达 5 万字，`unshift` 无界 | **本期不解决**，登记待 boss 决定保留策略（建议 800 条 + 归档） | boss 决策 |
| R7 | 两个智能体冲突 | `service.cjs` 共享 | 分三次提交；T0 补归属表 | 双方 |
| R8 | 试岗流程被跳过 | 想快点看到效果 | `status='probation'` 期间产出强制 `visibility='archive'`，不打扰 boss | 设计已封 |
| R9 | 秘书"藏了东西" | 压缩无边界 | 覆盖全集断言 + 归档一步可达 | Design |

---

## 15. 交付清单（Definition of Done）

**代码**

- [ ] `SCHEMA_VERSION = 4`，`migrateState` 有 v4 分支且幂等，`tests/migrate-v4.test.cjs` 通过
- [ ] `freshState()` 含 `org`/`bots`/`deliveries`/`reviews`/`audit`
- [ ] `contracts.cjs` 与源码中的 action 集合完全一致（有动态比对测试）；`service.action` 未登记即拒绝
- [ ] `__actor` 无法从 IPC 注入（有测试）
- [ ] `store.reserve` 支持钱包；`usage` 有 `wallet`/`bot_id` 列
- [ ] `core.priceAt()` 按高峰/空闲返回不同单价
- [ ] `changed()` 节流 + `flush()`，退出前 flush
- [ ] `bot/controller.cjs` 六段可跑；情报员 `kind` 跑通
- [ ] `morning-news.cjs` 导出名与行为不变，306 行测试全绿
- [ ] `instructions.validate` 11 条错误码
- [ ] `gate.assertCan` + `neverBot` 生效
- [ ] 三个新页面可用，`renderers.jsx` 注册 4 种 schema
- [ ] 账本页显示真实余额（取不到时显示"未知"而不是 0）

**工程**

- [ ] `npm run verify` 通过；`npm run build` 通过
- [ ] 每个阶段一次提交，commit 正文写明动了哪些共享文件与 action
- [ ] `AGENTS.md` 归属表与版本规则已按 §11.1 更新
- [ ] 没有新增 npm 依赖
- [ ] `preload.cjs` 未改

**文档**

- [ ] `docs/agent/03` 末尾追加"实现偏差记录"一节，列出与本文不一致的实现与原因

---

## 16. 待 boss 决策（开发时可以先用默认值前进，但上线前必须回答）

| # | 问题 | 默认值（已写入本文） | 影响 |
| --- | --- | --- | --- |
| Q1 | 总额度定多少 | **¥22** | 低于 ¥15 只能养 2 个员工 |
| Q2 | 情报员推几条、几点 | 7:00 / 6 条 | `spec` 可改，不影响代码 |
| Q3 | 试岗 3 天是否要 | **要**，`minAcceptRate 0.6` | 关掉则新员工产出直接进 inbox 主列 |
| Q4 | `contents` 保留策略 | 本期不动 | 三个月后库会到几十 MB |
| Q5 | 第二个员工是谁 | 建议求职教练（秋招在跑） | 决定 P5 的 kind 适配器顺序 |

---

## 附录 A：实现偏差记录

> 实现过程中凡与本文不一致处，在此追加一行，写清"哪一条 / 实际怎么做的 / 为什么"。**不要静默偏离。**

（待 Codex 填写）


### 2026-10-23 · T0 开始

用户已确认全仓由 Codex 负责，旧预算保留、新建22元且结转受总限，新员工签权后接管。按06执行；T0仅同步规则，当前数据版本仍为3。

## 2026-10-24 实施偏差与验收索引

T0～T18已按06修订依赖落地，最终源码与验收详见 `07-实施与验收-2026-10-24.md`。保留旧预算、签权后接管、仅进度节流、请求价格快照、多维动作契约、无JSX后端注册表、审计不自动删除为本期明确实现。T19单轮真实账号验收已获本期0.20元授权并通过，保守估算0.019582元；实际账单差额和整日后台/开机自启仍待观察，不用模拟通过代替。
