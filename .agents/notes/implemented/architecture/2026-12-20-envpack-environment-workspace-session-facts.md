# Agent Note: envpack environment and workspace bindings are Session facts

Status: implemented

English | [中文](2026-12-20-envpack-environment-workspace-session-facts.zh.md)

## Problem

An envpack environment fixes which toolchain, skills, tools, and offline doctor result a turn may use, and a workspace names the writable copy-on-write storage bound to that environment. Keeping those facts only in an environment plugin would make the model-visible inputs depend on live process state rather than the Session log, so restart, replay, and a fork could disagree about which release a turn read. Keeping them in `SessionHeader` would instead make immutable creation metadata carry changing readiness and per-turn observations, and it would change the released V4 header schema.

## Decision

The append-only Session log owns four required, log-only events. `env/attached` fixes the environment reference, read-only mount, and epoch-millisecond attachment time; `env/ready` records the doctor result and check time for a digest; `env/version` records the environment identifier and digest read by a turn; and `workspace/bound` fixes the workspace identifier, complete parent environment reference, and the optional parent workspace of a fork. Their payload types consume `EnvpackEnvironmentRef` and `WorkspaceRef` from [the envpack specification](../../../../packages/env/spec/README.md) rather than redefining identifiers or digests.

[Session data](../../../../packages/core/session-data/README.md) derives optional `env` and `workspace` fields from those committed events. Before attachment, after reopening a legacy log, and in every consumer that sees an absent or null field, the Session behaves as it did before envpack existed. Events never rewrite one another: reattachment appends a new fact, readiness is digest-specific, and the environment-state projection in the optional [envpack projection package](../../../../packages/env/projection/README.md) exposes the current `{ id, version, digest, ready } | null`.

Adding these ordinary event types keeps Session format version 4 under the [persistence compatibility rules](../../../../docs/persistence-changes/README.md#compatibility-rules). They are required rather than `ignorable: true`: an older reader refuses the unfamiliar log before execution, and a new reader rejects a historical unknown-ignorable record that merely reused one of these names. No committed generation path is renamed, replaced, or deleted.

Forking inherits the parent's environment and workspace bindings through the inherited event prefix. A child whose cut precedes the original binding events receives the missing environment attachment it needs to carry the binding, then records its own `workspace/bound` with the inherited workspace identifier and `forkedFrom` naming the parent workspace. The child does not copy parent runtime caches, mount processes, or mutable workspace contents; the binding facts are log records, not copied state.

## Alternatives considered

**Plugin-private state.** A map in the environment runtime would avoid new event declarations, but restart would lose the binding and replay could not prove which environment digest produced a model request. A fork would inherit an opaque snapshot that never entered its own log, so exported logs and cold reads would silently disagree with live behavior.

**Session meta or header fields.** Creation metadata is immutable and predates readiness and turn-level observations. Storing changing values there would either rewrite history or add a second, unrelated lifecycle to the header; adding fields would also change the released V4 header schema and require a format version bump for no replay benefit.

**Optional ignorable events.** Marking env facts ignorable would let older readers continue, but they could then resume without the environment that shaped the conversation and present a false model history. Required events make that refusal explicit. Generic plugin records are likewise best-effort and cannot be the recovery authority.

**A separate envpack transcript.** A sidecar would duplicate ordering and durability rules already owned by the Session log, and it could not atomically describe which events preceded a model call. Folding the same facts from committed Session events keeps one sequence, one snapshot boundary, and the existing `deriveMessages()` path unchanged.

## Consequences

The four events round-trip through JSONL and project to no model message, so Sessions without envpack events retain their derived history. Legacy V4 fixtures open with null bindings. The optional projection has state version 1 and is not mounted by default because this change does not modify applications or write envpack events. Its `env/version` handling ignores matching observations and clears the state on an inconsistent identifier or digest, because that payload fixes no version from which to build a new complete identity; a new attachment restores it.

The pure [Session event tests](../../../../packages/core/session/tests/envpack-events.spec.ts), [binding and fork-construction tests](../../../../packages/core/session-data/tests/envpack-bindings.spec.ts), [real JSONL and agent-loop fork tests](../../../../packages/core/agent-loop/tests/envpack.spec.ts), and [projection tests](../../../../packages/env/projection/tests/projection.spec.ts) pin event admission, null legacy behavior, round-trip equality, fork lineage, and message derivation. No adjacent V4 migration is added, and the released V3-to-V4 migration is untouched.
