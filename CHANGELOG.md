# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-08-24

### Added

- 新增独立的 DeepSeek Harness Skill 管理器 Bundle 与“设置 → 技能”页面。
- 支持从本地文件夹或 ZIP 安装 Skill，并校验路径、文件数量、大小与官方 frontmatter。
- 支持管理器自有 Skill 的备份式更新、启用、停用和回收式卸载。
- 合并官方全局目录快照与用户 Skill 目录的只读扫描，展示来源、提供器与调用策略，非管理器 Skill 保持只读。
- 添加生命周期、安全边界与外部 Skill 不受影响的自动化测试。

[Unreleased]: https://github.com/mhdfy1988/dsh-skill-manager/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/mhdfy1988/dsh-skill-manager/releases/tag/v0.1.0
