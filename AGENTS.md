# DSH Skill Manager collaboration rules

- This repository is an external DeepSeek Harness plugin. Do not edit the Harness source checkout to implement manager behavior.
- The manager may mutate only directories carrying a valid `.dsh-skill-manager.json` ownership record.
- Other Skill providers and manual Skill files are read-only. Never add a fallback that deletes or overwrites them.
- Ordinary Skill lifecycle operations must not modify Profile manifests or run `dsh plugin` commands.
- Keep Host file operations contained under the configured DSH home and preserve explicit collision failures.
- Run isolated Web verification on a non-formal port with `--no-open`; state the formal and temporary URLs before starting or replacing a service.
- Update README, CHANGELOG, architecture, and usage documentation with user-visible behavior changes.
