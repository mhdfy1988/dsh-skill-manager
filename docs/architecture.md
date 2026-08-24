# 架构说明

## 目标

在不修改 DeepSeek Harness 源码、不替代官方 Skill 能力的前提下，为文件型 Skill 提供可安装、更新、启用、停用和卸载的管理入口。

## 组成

```text
设置页 Client UI
        │ 同源 HTTP
        ▼
dsh-skill-manager Host
        │ 只操作管理器拥有的目录
        ▼
<DSH_HOME>/skills  ── watcher ──> 官方 dsh-skill-filesystem
        │                              │
        └──────────────────────────────> 官方 ctx.skills / ui-skill / tool-skill
```

管理器 Bundle 只插入一个 Host 插件行。清单中的 `dsh.client` 让同一个 npm 包贡献设置页 Client 模块。Host 注入官方 `skills` 与 `webServer` 服务：`skills` 用于读取当前官方全局作用域快照，`webServer` 提供同源管理 API。Web Profile 把文件系统 Skill 提供器挂在各 Agent 预设作用域中，设置页本身没有某个会话的作用域，因此管理器还会只读扫描 `<DSH_HOME>/skills`，确保手工安装的用户 Skill 仍可见；这只是目录展示适配，不注册或替代 SkillProvider。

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

设置页是 Host 全局页面，不绑定当前会话的 Cordis Agent 作用域。管理器可以准确展示和管理 `<DSH_HOME>/skills`，也会合并官方全局 `ctx.skills` 快照；它不会遍历所有工作区或伪造项目级优先级结论。活动目录中没有已知全局冲突的管理器 Skill 显示为“已启用”，但某个会话仍可能由官方优先级规则选中同名项目 Skill。会话目录、斜杠菜单、模型加载和最终胜出项始终由官方 `dsh-skill` 与 `dsh-skill-filesystem` 决定。

## 第一版后续项

- GitHub/URL 安装来源和签名或校验值。
- 备份、回收区的恢复与保留策略 UI。
- 按当前工作区查询项目级 Skill 的会话上下文。
- 更细的安装包预检报告和差异预览。
