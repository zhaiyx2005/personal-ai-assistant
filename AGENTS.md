# 协作约定

2026-10-23 用户明确决定：**全仓统一由 Codex 负责**，覆盖此前的 WorkBuddy 独占归属。
以下提交、数据安全和修改纪律继续有效；既有未提交改动不得被静默覆盖。

## 提交纪律（最重要）

1. **开工第一步**：`git status --short`。
   如果输出不为空，说明上一轮留下了未提交改动 —— 先提交它，或者停下来报告，**不要往上叠加新改动**。
2. **收工最后一步**：`git commit`。
   不允许"改完就报告、把提交留给用户"。
3. **一次任务一次提交**。不要攒多个功能到一个 commit 里。
4. commit 正文里必须写清：动了哪几个共享文件、动了哪几个 action / 常量。

## 文件归属

**Codex 统一维护**：仓库内全部既有与新增业务代码、页面、样式、测试和文档。

- 包含此前 WorkBuddy 负责的 `src/LearnPage.jsx`、`src/TodayPage.jsx`、`desktop/learn.cjs` 及学习样式。
- 包含存储模块、晨报模块与本期新增的 `desktop/contracts.cjs`、`desktop/office/**`、`desktop/bot/**`、员工页面/渲染器及相关测试。
- 已有 `.workbuddy/` 记忆文件保留，不擅自删除、覆盖或混入功能提交。

## 高影响文件的修改纪律

适用于 `desktop/service.cjs`、`desktop/main.cjs`、`desktop/core.cjs`、`desktop/schemas.cjs`、`src/App.jsx`、`src/styles.css`，也适用于其他业务文件。

1. 不做与任务无关的重构，不重排 import、不调整无关顺序、不顺便美化。
2. 改动前先读当前内容，不基于旧版本行号和缩进修改。
3. 不重命名既有导出；新增可以，改名须确认兼容方案。
4. `TodayPage` 已抽取到 `src/TodayPage.jsx`，不要在 App.jsx 里重复定义。
5. 按 `docs/agent/06-规格对齐与实施方案.md` 的修订依赖逐卡测试、验收、提交，保留现有业务能力。

## 数据版本

- `desktop/core.cjs` 的 `SCHEMA_VERSION` **当前为 4**，由 Codex 维护（用户已授权本期 v3→v4）。T1 已与迁移函数和迁移测试在同一次提交中升级；后续升级继续遵守同提交纪律。
- `core.cjs` 有一处校验：`data.schemaVersion > SCHEMA_VERSION` 会直接拒绝加载数据库。
  把常量改小会导致已有用户数据打不开，属于不可逆事故。
- 新增状态集合时，三件事一起做一次提交：升版本号 + 写迁移函数 + 写迁移测试。

## 提交前必须通过

```bash
npm run verify     # format:check + lint + test
```

- 改 `desktop/*.cjs`（主进程、数据层）时，**必须**跑 `npm test`，不能只跑 lint。
  主进程代码不进 Vite 构建，语法错误只有测试和冒烟测试能发现。
- 改 `src/*.jsx` 时必须跑 `npm run build`。

## 禁止

- 不许使用 `git checkout --`、`git reset --hard`、`git stash` 处理**对方的**改动。
- 不许把业务源码加进 `.gitignore`。
- 不许修改 `desktop/preload.cjs` 的暴露面而没有对应说明（contextBridge 的接口是安全边界）。
