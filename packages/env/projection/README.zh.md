# @deepseek-ai/dsh-envpack-projection

[English](README.md) | 中文

可选的 envpack Session 投影插件。挂载到提供 `sessionProjections` 的组合后，它在 `envState` 键下把 `env/attached`、`env/ready`、`env/version` 折叠为 `{ id, version, digest, ready } | null`；没有这些事件的旧 Session 得到 `null`。

- `env/attached` 建立完整环境身份，并把 `ready` 重置为 false。
- `env/ready` 仅在 digest 与当前附件一致时把 `ready` 置为 true；迟到或不匹配的就绪状态被忽略。
- `env/version` 在环境标识和 digest 都与附件一致时保持状态不变。不一致会清空投影为 null，因为该事件不含可用于构造新完整身份的 `version`；需要新的 `env/attached` 才能恢复。
- 其他事件返回原状态引用。状态是纯 JSON，`stateVersion: 1`，投影缓存可持久化并回放它。

插件不注入提示词，不改变 `deriveMessages()`，也不会被任何默认 profile 自动挂载；组合方显式加载它。它只读取 Session 事实，不写入 `env/*` 事件，也不验证环境制品。
