# 前端与窄屏交接

交接方：Codex；接收方：WorkBuddy；日期：2026-10-20。

后续进展：Codex 已补齐学习专项测试与桌面/PDF 验收，当前 64 项测试通过，0.1.3 安装包已生成。本文保留此前 49 项基线和 390px 原始失败记录；最新结果与新增待修复项请先读 `E:\agent_work\个人ai助手\docs\开发收尾与验收-0.1.3.md`。窄屏问题尚未修复。

## 0. 先读，再动手

请依次读取以下文件，所有路径均为本机绝对路径：

1. `E:\agent_work\个人ai助手\AGENTS.md`
2. `E:\agent_work\个人ai助手\docs\学习模块交接-2026-10-20.md`
3. `C:\Users\20601\.codex\skills\distinctive-ai-design\SKILL.md`
4. `C:\Users\20601\.codex\skills\distinctive-ai-design\references\review-and-media.md`
5. 本文档。

Skill 来源：<https://github.com/houxin0010/distinctive-ai-design>。已使用官方 skill-installer 安装到 `C:\Users\20601\.codex\skills\distinctive-ai-design`，Codex 已完整阅读上述 Skill 与评审参考。新的 Codex 会话可自动发现；WorkBuddy 请直接读取这个路径，本文不假定它会自动加载 Codex 的 Skill。

开始修复前仍须先执行 `git status --short`，遵守 AGENTS.md，不覆盖另一方未提交的工作。

## 1. 28 项历史改动已提交

按原交接文档第 0、5 节拆分完成：

| 提交 | 内容 |
| --- | --- |
| `65f998b` | 存储路径设置与回归修复，版本 0.1.3 |
| `a4a6597` | 学习模块、混合共享改动与已有设计/截图产物 |

两次提交后 `git status --short` 无输出。未修改 `.git` 权限；通过带提权参数的 Git 命令完成暂存与提交。

提交前的 `npm run verify` 通过，49 项测试通过；ESLint 有 5 条已有 Hooks 警告，无错误。`npm run build` 与 `git diff --check` 通过。为通过格式检查，仅格式化了 `desktop/main.cjs`、`desktop/storage.cjs`。

这些结果不代表学习模块专项测试、PDF 导出、所有导航及全部窄屏状态已经验收。390px 检查失败仍待修复，见下节。

本轮没有修改 `src/LearnPage.jsx`、`src/TodayPage.jsx`、`desktop/learn.cjs` 和学习样式。历史学习改动已包含在第二个基线提交中，不能理解为本轮重新实现。

## 2. 交给 WorkBuddy 的真实报错

### 原始失败

```text
AssertionError [ERR_ASSERTION]: overflow at 390

false !== true

    at file:///E:/agent_work/%E4%B8%AA%E4%BA%BAai%E5%8A%A9%E6%89%8B/work/verify-fusion.mjs:55:10
```

触发断言：

```js
assert.equal(
  await page.eval(() => document.documentElement.scrollWidth <= innerWidth),
  true,
  'overflow at ' + width,
);
```

### 本轮补充的只读诊断

页面为「今日」，样例数据为 6 个已确认任务、总计 300 分钟，深色主题。使用已构建的真实 React 界面、隔离数据库与本地 Service；没有调用 DeepSeek 或其他付费 API，也没有读写用户实际业务数据。

| 视口宽度 | document.scrollWidth | 结果 |
| --- | --- | --- |
| 980px | 980px | 未溢出 |
| 768px | 768px | 未溢出 |
| 390px | 478px | 横向溢出 88px |

390px 下的主要越界元素：

| 元素 | left | right | width |
| --- | --- | --- | --- |
| `.top-actions` | 154.77px | 477.77px | 323px |
| `.global-search` | 154.77px | 440.77px | 286px |
| 主题切换 `.icon-button` | 447.77px | 477.77px | 30px |

浏览器控制台未记录错误，但主题切换按钮已落到可视区域外。

定位到的样式覆盖关系：

- `src/styles.css` 的 `@media (max-width: 480px)` 内，`.global-search` 设为 `width: 32px`。
- `src/coordinate.css` 第 89 行附近，无媒体条件的 `.global-search` 设为 `width: 286px`。
- `src/main.jsx` 先导入 `styles.css`，后导入 `coordinate.css`。相同选择器优先级下，后者覆盖前者；本轮读取的实际计算宽度正是 286px。

这是公共顶栏的样式覆盖问题，不能据此归因为 LearnPage 的缺陷。建议修复对应窄屏宽度/收缩规则，保留搜索和主题切换入口；不要仅用 `overflow-x: hidden` 掩盖越界。按用户安排交由 WorkBuddy 处理，本轮 Codex 未修改这些页面或样式。

### 证据与复现

已纳入仓库：

- 截图：`E:\agent_work\个人ai助手\outputs\windows-v0.1.3\width-390-before-workbuddy.png`
- 元素测量：`E:\agent_work\个人ai助手\outputs\windows-v0.1.3\narrow-screen-diagnostic.json`
- 对照截图：同目录的 `today-dark.png`、`today-light.png`、`width-768.png`、`width-980.png`。

本机临时工具（`work/` 被 Git 忽略，仅此工作目录可直接使用）：

```powershell
Set-Location -LiteralPath 'E:\agent_work\个人ai助手'
$env:PATH = 'C:\Users\20601\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin;' + $env:PATH
npm.cmd run build
# 下面的预览服务若已运行，不要重复启动；所有数据只落在 work/fusion-0.1.3-data。
node work/fusion-preview.cjs
# 在另一个终端：
$env:TASTE_SKILL_TMP = 'E:\agent_work\个人ai助手\work\fusion-browser-tmp'
node work/diagnose-narrow.mjs
```

也可在本地应用的开发者工具中将视口设为 `390 × 844`，读取 `document.documentElement.scrollWidth` 与 `innerWidth`，检查搜索、主题切换入口是否均可见且可操作。临时脚本不作为新克隆环境的固定测试入口。

原完整 UI 检查在 390px 的断言处停止，之后的导航检查没有执行，不能标记为整套 UI 检查通过。当前诊断只覆盖今日页；学习页各 tab、长标题、空状态与弹窗仍需 WorkBuddy 验证。

## 3. 前端执行 brief

遵循用户已经选定的 A/B 融合方向，直接进入实现和截图评审，不重新提出三套视觉方案。

- **用户与任务**：求职中的软件工程大四学生。每天主动打开，确认今天要做的任务、预计耗时与优先级，日预算约 6 小时。
- **目标感受**：简约、安静、精确，有数学与几何秩序；任务和时间比装饰更显眼。
- **核心隐喻**：重要性为纵轴，紧急程度为横轴；向上更重要、向右更紧急。椭圆轨迹承载一天，时间环分段对应真实任务时长，不做无含义的图案。
- **层级**：今日任务与时间预算优先；下一个笔面试和本周重点其次；简报作为继续阅读入口。学习页承载科目、知识清单、计划、课程、错题；今日页只放与今天行动有关的学习摘要。
- **色彩、字体与线条**：沿用现有 Geist / Noto Sans SC；深浅两套主题同等完成度；单一克制强调色、细分割线、明确对齐和留白。小字号说明与边线在浅色模式也应可辨。
- **交互**：建议经用户确认才进入当天任务；手动调象限、时间环查看任务、主题切换、学习作答等主操作优先。轨迹动效可暂停，并尊重减少动态效果偏好。
- **避免**：为了数学风添加无意义公式/光效；重复装饰容器；多种强调色争夺注意；用裁切隐藏布局问题；将学习页的大段说明堆到今日页。
- **第一轮范围**：修复公共顶栏窄屏问题，随后只处理截图中最影响使用的 1–3 个视觉问题。保持既有业务功能和数据结构。

## 4. 当前截图自查与验收要求

这次为 Codex 自查，没有独立设计评审。已查看真实运行截图，不把主观审美评价当作功能验收。

优先关注三个具体问题：

1. **390px 顶栏操作不可达**：先修复上面的 88px 越界；搜索、菜单、主题切换均应位于视口内且有可点击面积。
2. **窄屏的坐标含义与时间反馈**：当前任务区在小屏堆叠，顶部不再显示完整坐标和时间环。保留清楚的象限含义，并让用户在阅读任务时能快速知道今日已安排/剩余时间；不要为了保留装饰轨迹挤压任务文字。
3. **首页文案与信息层级**：桌面截图中的大标题「把今天，放进坐标。」占主要位置。后续可优先呈现实际日期、今日重点与预算摘要，减少比实际行动更抢眼的口号；学习细节应留在学习页展开。

每轮修改后重新截取实际页面，最多先做两轮。至少覆盖：

- 深色、浅色的桌面今日页。
- 980 / 768 / 390px 的顶栏与任务区；390px 的搜索和主题切换真实点击。
- 学习页四个 tab、长科目名、课程长正文、空状态和相关弹窗。
- 已确认任务、空任务、超预算、建议确认、手动调整象限等相关状态。
- 无横向溢出；焦点和对比度；减少动态效果下的可用性。

按用户分工，`LearnPage.jsx`、`TodayPage.jsx`、`desktop/learn.cjs` 及学习样式由 WorkBuddy 修改。Codex 不越过该边界。涉及共享文件须先读取当前内容，只改必要段落；`SCHEMA_VERSION` 保持 3，仍由 WorkBuddy 维护。

按 AGENTS.md 跑 `npm run verify`，涉及 JSX 还须 `npm run build`；收尾提交，正文写清共享文件及 action / 常量的变化。PDF、教材抓取、学习逻辑的未验证项仍以原交接文档为准，本文不宣称已补齐。

## 5. 交接状态

本轮未找到可直接向 WorkBuddy 发消息的可用通道，因此本文件是已落盘、可供其读取的交接材料，不代表已通过聊天向它发送或已由它修复。请把本文件的绝对路径交给 WorkBuddy，并让它从第 0 节开始读取。
