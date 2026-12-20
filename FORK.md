# envpack fork change log

This fork adds the envpack specification and its Session integration. Every core edit carries an inline `// ENV-FORK: <reason>` comment; JSON manifests cannot carry comments, so their reasons are recorded here.

| ID | Location | Reason |
|---|---|---|
| ENV-FORK-01 | `packages/core/session/src/types.ts` import | Consume envpack specification types as the only source of environment and workspace identities. |
| ENV-FORK-02 | `packages/core/session/src/types.ts` `SessionEventMap` | Add the four required log-only facts for attachment, readiness, per-turn version, and workspace binding without changing existing events. |
| ENV-FORK-03 | `packages/core/session/src/envpack.ts` | Provide one pure log fold for SessionData and projection callers instead of private mutable bindings. |
| ENV-FORK-04 | `packages/core/session/src/index.ts` | Export the binding fold and required-event admission set to SessionData and projections. |
| ENV-FORK-05 | `packages/core/session/src/known-event-types.ts` and `scripts/gen-persistence-catalog.ts` | Recognize the new events in this build; the generator emits the required inline annotation into its generated output so `verify-persistence-catalog` stays clean. |
| ENV-FORK-06 | `packages/core/session/src/validation.ts` import | Identify required envpack names before stored-log admission. |
| ENV-FORK-07 | `packages/core/session/src/validation.ts` envelope check | Reject old unknown-ignorable records with envpack names rather than promoting them to authoritative facts. |
| ENV-FORK-08 | `packages/core/session-data/src/data.ts` import | Reuse envpack-owned public types for the optional SessionData fields. |
| ENV-FORK-09 | `packages/core/session-data/src/data.ts` `ReadonlySessionData` | Expose optional env/workspace bindings; missing or null means the legacy no-environment behavior. |
| ENV-FORK-10 | `packages/core/session-data/src/data.ts` `buildForkCreation` | Carry parent bindings across cuts and append child-owned environment attachment when missing plus workspace binding lineage after the inherited prefix. |
| ENV-FORK-11 | `packages/core/session-data/src/data-array.ts` fields | Derive bindings from the committed log, defaulting to null for legacy logs. |
| ENV-FORK-12 | `packages/core/session-data/src/data-array.ts` append | Advance bindings exactly as committed events enter the log; readonly views forward the same values. |
| ENV-FORK-13 | `packages/core/agent-loop/src/index.ts` initialize | For a seeded fork that did not already record lineage at creation, append its child-owned workspace/bound after the Session becomes writable and before setup. |
| ENV-FORK-14 | `packages/env/projection/src/projection.ts` | Optional pure projection folding attachment, readiness, and per-turn version facts without private state. |

## Manifest and configuration changes

- `packages/core/session/package.json` and `tsconfig.json` add the type-only envpack-spec peer/dev dependency and project reference required by the emitted declarations.
- `packages/core/session-data/package.json` and `tsconfig.json` add the same type dependency and project reference for the optional SessionData fields.
- `tsconfig.base.json` and `tsconfig.host.json` register the new optional `@deepseek-ai/dsh-envpack-projection` source alias and project reference; the spec registration was added in step 1.
- `packages/env/projection/**` is new envpack-owned optional projection code; it is not mounted into any default profile or application.
- `pnpm-lock.yaml` records the workspace links introduced by the manifest edits above when regenerated.
