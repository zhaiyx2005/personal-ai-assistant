# 协作约定

这个仓库同时有两个智能体在改：**Codex** 与 **WorkBuddy**。
以下是硬性规则，任何一方都必须遵守。违反规则的代价是另一方的改动被静默覆盖。

## 提交纪律（最重要）

1. **开工第一步**：`git status --short`。
   如果输出不为空，说明上一轮留下了未提交改动 —— 先提交它，或者停下来报告，**不要往上叠加新改动**。
2. **收工最后一步**：`git commit`。
   不允许"改完就报告、把提交留给用户"。
3. **一次任务一次提交**。不要攒多个功能到一个 commit 里。
4. commit 正文里必须写清：动了哪几个共享文件、动了哪几个 action / 常量。

## 文件归属

**WorkBuddy 独占**（Codex 不要修改）：

- `src/LearnPage.jsx`
- `src/TodayPage.jsx`
- `desktop/learn.cjs`

**Codex 独占**（WorkBuddy 不要修改）：

- `desktop/storage.cjs`
- `desktop/store.cjs`
- `tests/storage.test.cjs`
- `tests/regressions.test.cjs`

**共享文件**（双方都可以改，但必须遵守下一节）：

- `desktop/service.cjs`
- `desktop/main.cjs`
- `desktop/core.cjs`
- `desktop/schemas.cjs`
- `src/App.jsx`
- `src/styles.css`

## 共享文件的附加规则

1. **不做与本任务无关的重构**。不重排 import、不调整顺序、不"顺便美化"。
   共享文件里的每一行无关改动，都会在合并时变成冲突。
2. **改动前先读当前内容**，不要基于记忆里的旧版本写 `old_string`。
   本项目在 2026-10-20 之后被全量格式化过，行号和缩进与旧版本不同。
3. **不重命名既有导出**。新增可以，改名要先确认。
4. `src/App.jsx` 里的 `TodayPage` 已抽取到 `src/TodayPage.jsx`，不要在 App.jsx 里重新定义。

## 数据版本

- `desktop/core.cjs` 的 `SCHEMA_VERSION` **当前为 3**，由 WorkBuddy 维护，Codex 不得修改。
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
