# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.4] - 2026-08-25

### Added

- 在“设置 → 技能”提供当前会话可用 Skill 的只读目录，以及管理器拥有用户 Skill 的独立生命周期管理区。

### Changed

- 当前会话目录直接复用 Harness 官方 `skill.list(sessionId)`，项目、预设、用户与 `.agents` Skill 的发现和优先级仍完全由官方提供器决定。
- 安装文件夹、安装 ZIP 与刷新使用中性操作按钮样式；“技能”设置入口使用常驻的技能书专属图标。

### Fixed

- 安装、更新、启用、停用或卸载成功后立即重新读取当前会话的官方 Skill 目录，不再需要关闭并重新打开设置页面。
- 技能书图标在设置导航中常驻显示，不再只在“技能”栏目被选中时替换齿轮回退图标。
- 没有选中会话时显示明确空状态，不再把“文件已启用”误报成“当前会话可用”。

## [0.1.0] - 2026-08-24

### Added

- 新增独立的 DeepSeek Harness Skill 管理器 Bundle 与“设置 → 技能”页面。
- 支持从本地文件夹或 ZIP 安装 Skill，并校验路径、文件数量、大小与官方 frontmatter。
- 支持管理器自有 Skill 的备份式更新、启用、停用和回收式卸载。
- 合并官方全局目录快照与用户 Skill 目录的只读扫描，展示来源、提供器与调用策略，非管理器 Skill 保持只读。
- 添加生命周期、安全边界与外部 Skill 不受影响的自动化测试。

[Unreleased]: https://github.com/mhdfy1988/dsh-skill-manager/compare/v0.1.4...HEAD
[0.1.4]: https://github.com/mhdfy1988/dsh-skill-manager/compare/v0.1.0...v0.1.4
[0.1.0]: https://github.com/mhdfy1988/dsh-skill-manager/releases/tag/v0.1.0
