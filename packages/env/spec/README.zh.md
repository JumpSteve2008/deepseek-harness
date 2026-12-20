# @deepseek-ai/dsh-envpack-spec

[English](README.md) | 中文

envpack 的对象模型与 schema：导出只读类型、`validateEnvpackSpec` / `validateEnvpackLock`、解析/序列化、具名错误码、预算常量和 SHA-256 digest。它不实现运行时、存储、网络或 UI，也不修改 DSH Session。
`env.yaml` / `env.lock` 当前采用规范化 JSON（YAML 1.2 的 JSON 子集）：保留键序无关的紧凑 JSON 与末尾换行，不解析完整 YAML 语法。

## 对象字段

| 类型 | 字段（均为 readonly） |
|---|---|
| `CapabilityPackRef` | `id, version, digest`；按字段角色引用 base、依赖、工具链缓存、MCP 共享层，不复制层内容。 |
| `EnvironmentSpec` | `id, version, base: CapabilityPackRef, dependencies[], toolchainCache[], mcp[], skills[{name,index,body}], prompts{l0,l1}, selfCheck[{name,script}], tools[{name,schema}]`。 |
| `EnvLock` | `id, version, digest, state, lifecycle, zone:'env'`；`digest` 固定该版本的 `EnvironmentSpec`。 |
| `WorkspaceRef` | `id, environment: {id,version,digest}, zone:'workspace'`；COW 派生，可写且持久，一个环境对应 N 个工作区。 |
| `EnvpackConversationRef` / `EnvpackSubsessionRef` | 前者仅引用 DSH `sessionId` 和 `workspaceId`；后者记录父会话、`context:'fresh'`、`zone:'ephemeral'`。 |
| `FailureCard` | `env{id,version,digest}, commit, repro, observed, log_artifact, failing[{id,assert}], tried[], constraints[], done_when, write_scope[]`。 |

状态 `EnvpackEnvironmentState = 'building' | 'ready' | 'failed'`；生命周期 `EnvpackEnvironmentLifecycle = 'draft' | 'published' | 'deprecated'`（已弃用仍永久可读）；存储区 `EnvpackStorageZone = 'env' | 'workspace' | 'ephemeral'`。

预算：L0 ≤ `ENVPACK_L0_MAX_LINES`=10 行；L1 ≤ `ENVPACK_L1_MAX_TOKENS`=150；L2 每条 `ENVPACK_L2_MIN_TOKENS`=30 到 `ENVPACK_L2_MAX_TOKENS`=60；每环境暴露工具 ≤ `ENVPACK_MAX_EXPOSED_TOOLS`=16，全部工具 schema 合计 ≤ `ENVPACK_MAX_TOOL_SCHEMA_TOKENS`=2048。token 一律按 Unicode 字符数估算，不引入 tokenizer 依赖。L3 `body` 只按需加载，不计入初始上下文预算。

Digest：`canonicalEnvpackJson` 递归按键的 UTF-16 码元顺序排序、去空白并保留数组顺序与字符串内容，`envpackDigest` 对 UTF-8 结果做 SHA-256，返回 64 位小写十六进制；同一对象任意字段顺序得到同一 digest。

## 错误码

| 错误码 | 触发条件 |
|---|---|
| `env_invalid` | 缺字段、未知字段、类型/格式错误、非法状态/枚举，或语法不是受支持的 JSON/YAML 子集。 |
| `env_not_ready` | `EnvLock.state` 为 `building` 或 `failed`；只有 `ready` 可锁定。 |
| `digest_mismatch` | 提供 `spec` 时，`envpackDigest(spec)` 与 `EnvLock.digest` 不一致。 |
| `skill_conflict` | 同一环境内两个 skill 的 `name` 重复。 |
| `prompt_budget_exceeded` | L0/L1/L2 超出上下界（L2 过短也算），或工具数量、schema 合计越界。 |

## 未定事项

- 工具面的 16 个、2048 token 是待确认的保守初值，设计上下文未给定数值；schema 计入其 canonical JSON 的字符数，不另计工具名。
- `done_when` 暂按单段字符串；若需多条验收条件，应改为数组并同步 `FailureCard`。
- `state`、`lifecycle`、`zone` 暂作为 `env.lock` 快照字段；环境状态是否应拆为独立记录、`env.lock` 是否还应列出全部解析后的层引用，待确认。
- 完整 YAML（块映射、列表、注释、锚点）及 `env.yaml` 的字段级演进/版本号尚未定义；当前拒绝未知字段。
