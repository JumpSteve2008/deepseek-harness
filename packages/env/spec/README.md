# @deepseek-ai/dsh-envpack-spec

English | [中文](README.zh.md)

Object model and schema for envpack: read-only types, `validateEnvpackSpec` / `validateEnvpackLock`, parsing/serialization, named error codes, budget constants, and SHA-256 digests. It implements no runtime, storage, network, or UI, and does not modify DSH Sessions.
`env.yaml` / `env.lock` currently use canonical JSON, the JSON subset of YAML 1.2: compact key-order-independent JSON with a trailing newline. Full YAML syntax is not parsed.

## Object fields

| Type | Fields (all readonly) |
|---|---|
| `CapabilityPackRef` | `id, version, digest`; references shared base, dependency, toolchain-cache, and MCP layers by their field role, without copying layer contents. |
| `EnvironmentSpec` | `id, version, base: CapabilityPackRef, dependencies[], toolchainCache[], mcp[], skills[{name,index,body}], prompts{l0,l1}, selfCheck[{name,script}], tools[{name,schema}]`. |
| `EnvLock` | `id, version, digest, state, lifecycle, zone:'env'`; `digest` fixes that version's `EnvironmentSpec`. |
| `WorkspaceRef` | `id, environment: {id,version,digest}, zone:'workspace'`; COW-derived, writable, persistent; one environment maps to N workspaces. |
| `EnvpackConversationRef` / `EnvpackSubsessionRef` | The former references only DSH `sessionId` and `workspaceId`; the latter records its parent session, `context:'fresh'`, and `zone:'ephemeral'`. |
| `FailureCard` | `env{id,version,digest}, commit, repro, observed, log_artifact, failing[{id,assert}], tried[], constraints[], done_when, write_scope[]`. |

States `EnvpackEnvironmentState = 'building' | 'ready' | 'failed'`; lifecycle `EnvpackEnvironmentLifecycle = 'draft' | 'published' | 'deprecated'` (deprecated versions remain readable forever); storage zones `EnvpackStorageZone = 'env' | 'workspace' | 'ephemeral'`.

Budgets: L0 ≤ `ENVPACK_L0_MAX_LINES`=10 lines; L1 ≤ `ENVPACK_L1_MAX_TOKENS`=150; each L2 index `ENVPACK_L2_MIN_TOKENS`=30 through `ENVPACK_L2_MAX_TOKENS`=60; per-environment exposed tools ≤ `ENVPACK_MAX_EXPOSED_TOOLS`=16 and their schemas combined ≤ `ENVPACK_MAX_TOOL_SCHEMA_TOKENS`=2048. Tokens are always estimated from Unicode character counts without a tokenizer dependency. L3 `body` loads only on demand and counts toward no initial-context budget.

Digest: `canonicalEnvpackJson` recursively sorts keys by UTF-16 code-unit order, removes insignificant whitespace, and preserves array order and string contents; `envpackDigest` computes SHA-256 over the UTF-8 result as 64 lowercase hexadecimal characters. Any field order of one object yields one digest.

## Error codes

| Error code | Trigger |
|---|---|
| `env_invalid` | Missing or unknown fields, wrong type/format, invalid state/enum, or syntax outside the supported JSON/YAML subset. |
| `env_not_ready` | `EnvLock.state` is `building` or `failed`; only `ready` can be locked. |
| `digest_mismatch` | With `spec` supplied, `envpackDigest(spec)` differs from `EnvLock.digest`. |
| `skill_conflict` | Two skills in one environment repeat the same `name`. |
| `prompt_budget_exceeded` | L0/L1/L2 falls outside its bounds (too-short L2 included), or tool count or total schema size exceeds its bound. |

## Open questions

- The tool-surface bounds of 16 tools and 2048 schema tokens are conservative provisional values because the design context supplied no numbers; a schema counts its canonical JSON characters, excluding the tool name.
- `done_when` is provisionally one string; multiple acceptance conditions would require an array and a `FailureCard` update.
- `state`, `lifecycle`, and `zone` are provisional `env.lock` snapshot fields; whether environment status belongs in a separate record, and whether `env.lock` should list all resolved layer references, remains open.
- Full YAML (block mappings, sequences, comments, anchors) and field-level `env.yaml` evolution/versioning are undefined; unknown fields are currently rejected.
