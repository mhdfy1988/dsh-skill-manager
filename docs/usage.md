# 使用手册

## 1. 安装管理器插件

管理器本身是一个 DSH Bundle，必须通过正式 Profile 插件流程安装：

```powershell
dsh plugin --profile web add <dsh-skill-manager-版本.tgz>
```

安装完成后重启 Harness。重启只用于让 Profile 装入或更新管理器插件；安装、更新、停用、启用普通 Skill 时不需要重启。

## 2. 安装 Skill

打开“设置 → 技能”：

- “当前会话可用技能”读取当前选中会话的 Harness 官方 Skill 目录，只读展示预设、用户和项目来源合成后的可手动调用结果。
- “管理器拥有的用户技能”只列出带管理器所有权标记的目录，并提供安装、更新、启停和卸载操作。
- 没有选中会话时，页面明确提示先选择会话；这不影响管理器技能的生命周期操作。

1. 点击“安装文件夹”，选择一个 Skill 文件夹；或点击“安装 ZIP”，选择压缩包。
2. 管理器先在私有暂存目录解压并校验文件数量、大小、路径和 `SKILL.md` frontmatter。
3. 校验通过后，Skill 被移动到 `<DSH_HOME>\skills\<name>`。
4. 官方 `dsh-skill-filesystem` watcher 自动刷新目录，Skill 随后进入官方目录；新建或继续使用会话时，斜杠菜单和模型加载链路仍由该会话的官方 Agent 预设决定。

同名目录已经存在时，安装会明确失败，不会覆盖手工文件或另一个来源。

## 3. 更新 Skill

只有标记为“管理器拥有”的卡片提供更新按钮：

1. 点击“文件夹更新”或“ZIP 更新”。
2. 新包必须保持相同的 `name`。
3. 新包先在暂存目录完整校验。
4. 旧目录移动到 `<DSH_HOME>\skill-manager\backups`。
5. 新目录原子替换到原位置；替换失败时恢复旧目录并报告错误。

更新不会碰触其他 Skill，也不会修改 Profile 清单。

## 4. 启用和停用

- 停用：管理器把目录从 `<DSH_HOME>\skills` 移到 `<DSH_HOME>\skill-manager\disabled`，官方扫描器随后不再发现它。
- 启用：管理器把自己的停用目录移回 `<DSH_HOME>\skills`。如果目标处已经出现同名目录，启用失败，不会覆盖。

“用户目录已启用”只说明文件已经回到官方用户 Skill 根目录。项目级或 Agent 预设 Skill 可能在某个会话中以更高优先级覆盖同名用户 Skill。切换到目标会话后，查看页面的“当前会话可用技能”区；它与 Harness 斜杠菜单使用同一个官方 `skill.list(sessionId)` 目录接口。

安装、更新、启用、停用或卸载成功后，页面会同时刷新管理器清单和当前会话的官方目录，不需要退出设置页面。

## 5. 卸载 Skill

点击管理器拥有卡片上的“卸载”，确认后目录会移入 `<DSH_HOME>\skill-manager\trash`。第一版不提供图形化恢复；需要恢复时，先退出 Harness，检查所有权标记和同名冲突，再手工移回用户 Skill 目录。

管理器不会为只读外部 Skill 显示卸载按钮，Host 端也会再次检查所有权标记，绕过界面直接调用 API 仍不能删除外部 Skill。

## 6. 更新管理器插件

先构建或下载新版 `.tgz`，然后仍使用官方流程：

每次发布必须递增 `package.json` 版本号。同版本号的 tarball 可能被 pnpm 锁文件判定为已经安装，无法可靠替换旧内容。

```powershell
dsh plugin --profile web add <新版-dsh-skill-manager.tgz>
```

重启 Harness 后，在“设置 → 技能”刷新确认版本功能。更新管理器不会删除已启用、已停用、备份或回收区中的 Skill 文件。

## 7. 卸载管理器插件

```powershell
dsh plugin --profile web remove dsh-skill-manager
```

重启 Harness 后管理页面消失。已启用的管理器 Skill 仍位于官方 `<DSH_HOME>\skills`，因此继续由官方文件系统提供器加载；已停用的 Skill 留在管理器私有目录中，不会被官方加载。若希望一并移除某个 Skill，应在卸载管理器之前先从页面卸载该 Skill。

## 8. 故障定位

- “目录名必须与 Skill name 一致”：安装后的 Skill 目录需要使用 frontmatter 的 `name`；ZIP 根目录直接放 `SKILL.md` 时不受外层压缩包文件名影响。
- “已存在；安装不会覆盖”：检查用户 Skill 目录和停用目录，选择更新已有的管理器 Skill，或手工处理不属于管理器的同名目录。
- 页面没有出现：确认 Profile 的 `dsh.profile.bundles` 中有 `dsh-skill-manager`，然后重启对应 Profile。
- Skill 没有进入斜杠菜单：检查 `user-invocable` 是否为 `false`，并确认没有更高优先级的项目 Skill 覆盖同名条目。
- “当前会话可用技能”是空白：先确认侧栏已经选中普通会话；子 Agent 会话不直接查询 Skill 目录，切回其父会话检查。
- 页面没有列出某个项目 Skill：确认当前会话属于对应工作区，并检查该 Skill 是否允许用户调用；页面与斜杠菜单都只显示官方可手动调用目录。
