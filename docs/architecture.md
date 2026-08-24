# 架构说明

## 目标

在不修改 DeepSeek Harness 源码、不替代官方 Skill 能力的前提下，为文件型 Skill 提供可安装、更新、启用、停用和卸载的管理入口。

## 组成

```text
设置页 Client UI
        ├─ 当前 sessionId ──> 官方 skill.list RPC ──> 会话 Agent Skill 目录（只读）
        │
        └─ 同源 HTTP ──> dsh-skill-manager Host
                              │ 只操作管理器拥有的目录
                              ▼
                    <DSH_HOME>/skills ── watcher ──> 官方 dsh-skill-filesystem
```

管理器 Bundle 只插入一个 Host 插件行。清单中的 `dsh.client` 让同一个 npm 包贡献设置页 Client 模块。Host 只注入 `webServer`，提供管理器自有目录的同源生命周期 API；它不读取或重建官方 Skill 注册表。

设置页通过运行时的 `useSessions` 标准状态获得当前 `sessionId`，再调用与官方斜杠菜单相同的 `skill.list({ sessionId })` RPC。Harness Host 根据会话头解析工作区和 Agent 预设，并由官方 Skill 提供器完成发现、优先级与过滤。管理器只渲染返回结果，不扫描 `.agents`、项目目录或预设私有目录。

## 所有权

管理器安装成功前会在 Skill 根目录写入 `.dsh-skill-manager.json`：

```json
{
  "schemaVersion": 1,
  "owner": "dsh-skill-manager",
  "name": "my-skill",
  "installedAt": "2026-08-24T00:00:00.000Z",
  "updatedAt": "2026-08-24T00:00:00.000Z",
  "sourceKind": "zip",
  "contentHash": "sha256"
}
```

启用、停用、更新和卸载都必须重新读取并验证该记录。缺少记录、记录字段无效或记录名称与目录不一致时，操作立即失败。这个检查同时存在于 UI 可操作状态和 Host 文件操作边界，UI 不是安全边界。

## 状态变化

```text
本地文件夹/ZIP
   │ 暂存、校验
   ▼
已启用 <DSH_HOME>/skills/<name>
   │ 停用                    │ 卸载
   ▼                         ▼
已停用 manager/disabled   manager/trash
   │ 启用
   └──────────────> 已启用
```

更新不改变启用状态：已启用 Skill 在原目录替换，已停用 Skill 在停用目录替换。旧版先移到 `manager/backups`；只有旧版备份成功后才移动新版，第二次移动失败会恢复旧版并显式报告失败。

## 安装包不变式

- 原始压缩包最大 12 MiB，解压后最大 24 MiB。
- 最多 256 个普通文件，单文件最大 6 MiB。
- 拒绝绝对路径、盘符、反斜杠、`.`、`..`、空字节和符号链接。
- ZIP 只能包含一个 Skill 根；允许一层包装目录。
- `SKILL.md` 必须包含官方要求的 `name` 与 `description`。
- `name` 必须是小写 kebab-case；安装目标目录由解析后的 `name` 决定。
- 安装永不覆盖现有活动目录或停用目录。

`fflate` 只负责 ZIP 编解码。路径、配额、所有权、状态和原子文件操作属于管理器自己的适配层，不把第三方库对象泄漏到生命周期模型。

## 不影响其他插件的原因

- 不编辑 Harness 仓库或 `agent-loop`。
- 不注册新的 SkillProvider；官方文件系统提供器仍是唯一的本地文件提供器。
- 不修改 Profile `package.json` 或运行 `dsh plugin` 管理其他插件。
- 不写入其他插件目录，不向全局 DOM 注入无作用域选择器。
- 移除管理器插件后，已启用 Skill 仍是官方用户 Skill 目录中的普通文件，继续正常加载。

## 作用域边界

设置页本身仍是 Root 作用域，但运行时向所有 Root 页面提供当前会话选择状态。管理器只用 `sessionId` 地址官方 RPC，不向 Host 提交原始工作区路径，也不自行创建或恢复 Agent。没有选中会话时，当前会话区保持空状态；它不会退回全局扫描或把用户目录误称为“当前可用”。

官方 `skill.list` 返回当前会话可由用户手动调用的目录，并标明其中哪些也可由模型调用。它不等价于扫描全部历史工作区，也不承诺展示仅供模型内部使用而禁止用户调用的条目。斜杠菜单、提示词加载和最终同名胜出项始终由官方 `dsh-skill`、`dsh-skill-filesystem` 与 Agent 预设决定。

## 第一版后续项

- GitHub/URL 安装来源和签名或校验值。
- 备份、回收区的恢复与保留策略 UI。
- 跨历史会话的批量目录审计。
- 更细的安装包预检报告和差异预览。
