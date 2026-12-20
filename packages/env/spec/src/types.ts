/**
 * envpack object model. These types describe immutable environment manifests,
 * their resolved locks, and references between environments, workspaces,
 * conversations, and temporary sub-sessions.
 * @module @deepseek-ai/dsh-envpack-spec/types
 */

/**
 * Build state of an environment artifact. Only `ready` authorizes offline use;
 * `building` and `failed` are not runnable.
 */
export type EnvpackEnvironmentState = 'building' | 'ready' | 'failed'

/**
 * Release lifecycle of an environment version. Published versions are never
 * re-tagged or deleted; `deprecated` remains readable and runnable.
 */
export type EnvpackEnvironmentLifecycle = 'draft' | 'published' | 'deprecated'

/**
 * Storage zones. `env` is read-only, `workspace` is persistent and writable
 * through copy-on-write, and `ephemeral` is cleared for every conversation.
 */
export type EnvpackStorageZone = 'env' | 'workspace' | 'ephemeral'

/** A JSON value accepted by the canonical digest input. */
export type EnvpackJsonValue =
  | null
  | boolean
  | number
  | string
  | readonly EnvpackJsonValue[]
  | EnvpackJsonObject

/** A JSON object accepted as an exposed tool's input schema. */
export type EnvpackJsonObject = { readonly [key: string]: EnvpackJsonValue }

/**
 * Exact identity of an environment artifact. `id@version` names the release;
 * `digest` is the lowercase SHA-256 hex digest of its canonical specification.
 */
export interface EnvpackEnvironmentRef {
  /** Stable lowercase environment identifier. */
  readonly id: string
  /** Exact semantic version; ranges and mutable tags are not versions. */
  readonly version: string
  /** 64 lowercase hexadecimal characters of the environment content digest. */
  readonly digest: string
}

/**
 * Reference to a content-addressed shared layer. The enclosing field gives its
 * role (base, dependency, toolchain cache, or MCP); layers are never copied.
 */
export interface CapabilityPackRef {
  /** Stable lowercase layer identifier. */
  readonly id: string
  /** Exact semantic version of the layer. */
  readonly version: string
  /** 64 lowercase hexadecimal characters fixing the layer content. */
  readonly digest: string
}

/**
 * One skill: L2 `index` is resident and budgeted, L3 `body` is loaded only on
 * demand and is never part of the initial context.
 */
export interface EnvpackSkill {
  /** Unique lowercase skill identifier within the environment. */
  readonly name: string
  /** L2 skill index text, estimated at 30–60 tokens. */
  readonly index: string
  /** L3 skill body text, excluded from the initial context and its budgets. */
  readonly body: string
}

/** Resident environment prompt text. L2 and L3 are carried by skills. */
export interface EnvpackPrompts {
  /** L0 routing table: trigger conditions, at most 10 logical lines. */
  readonly l0: string
  /** L1 environment contract, at most 150 estimated tokens. */
  readonly l1: string
}

/** One self-check script shipped inside the environment closure. */
export interface EnvpackSelfCheck {
  /** Stable lowercase check identifier. */
  readonly name: string
  /** Script or command text run by the future environment runtime. */
  readonly script: string
}

/** One tool exposed by the environment and its JSON input schema. */
export interface EnvpackTool {
  /** Unique lowercase tool name exposed to the model. */
  readonly name: string
  /** Schema object whose canonical JSON characters estimate its token cost. */
  readonly schema: EnvpackJsonObject
}

/**
 * Authored logical closure in env.yaml. Every referenced layer is pinned by
 * version and digest, so the specification describes content rather than host
 * paths or mutable package-manager state.
 */
export interface EnvironmentSpec {
  /** Stable lowercase environment identifier. */
  readonly id: string
  /** Exact semantic version being authored or reproduced. */
  readonly version: string
  /** Base layer every other environment layer extends. */
  readonly base: CapabilityPackRef
  /** Shared dependency layers, in declaration order. */
  readonly dependencies: readonly CapabilityPackRef[]
  /** Shared toolchain cache layers. */
  readonly toolchainCache: readonly CapabilityPackRef[]
  /** Shared MCP capability layers. */
  readonly mcp: readonly CapabilityPackRef[]
  /** Declared skills with their L2 index and on-demand L3 body. */
  readonly skills: readonly EnvpackSkill[]
  /** Resident L0 and L1 prompt text. */
  readonly prompts: EnvpackPrompts
  /** Self-check scripts contained in the logical closure. */
  readonly selfCheck: readonly EnvpackSelfCheck[]
  /** Tools exposed by this environment, counted against its surface budget. */
  readonly tools: readonly EnvpackTool[]
}

/**
 * Resolved environment release in env.lock. `digest` fixes the canonical
 * {@link EnvironmentSpec}; old locks stay readable forever.
 */
export interface EnvLock extends EnvpackEnvironmentRef {
  /** Artifact build state; an env.lock is usable only when `ready`. */
  readonly state: EnvpackEnvironmentState
  /** Release lifecycle; `deprecated` versions remain readable. */
  readonly lifecycle: EnvpackEnvironmentLifecycle
  /** Immutable environments live in the read-only `env` storage zone. */
  readonly zone: 'env'
}

/**
 * Writable persistent workspace derived from one environment by copy-on-write.
 * Many workspaces may reference the same exact environment release.
 */
export interface WorkspaceRef {
  /** Stable lowercase workspace identifier. */
  readonly id: string
  /** Exact environment release this workspace was derived from. */
  readonly environment: EnvpackEnvironmentRef
  /** The persistent copy-on-write `workspace` storage zone. */
  readonly zone: 'workspace'
}

/**
 * Reference to an existing DSH Session. envpack defines no conversation or
 * session format; it only associates the Session id with its workspace.
 */
export interface EnvpackConversationRef {
  /** Opaque identifier of an existing DSH Session. */
  readonly sessionId: string
  /** Workspace in which that DSH Session runs. */
  readonly workspaceId: WorkspaceRef['id']
}

/**
 * Temporary child Agent forked from a conversation. It receives fresh context
 * and lives in the per-conversation ephemeral zone, never in the environment.
 */
export interface EnvpackSubsessionRef {
  /** Opaque identifier of the forked child Session. */
  readonly sessionId: string
  /** Conversation Session from which the child Agent was forked. */
  readonly parentSessionId: EnvpackConversationRef['sessionId']
  /** Workspace shared with the parent conversation. */
  readonly workspaceId: WorkspaceRef['id']
  /** The child starts with new context rather than inheriting the parent's. */
  readonly context: 'fresh'
  /** Ephemeral storage cleared when the parent conversation ends. */
  readonly zone: 'ephemeral'
}

/** One failed assertion identified by its stable id and asserted condition. */
export interface EnvpackFailingAssertion {
  /** Stable lowercase assertion identifier. */
  readonly id: string
  /** Condition that was asserted but did not hold. */
  readonly assert: string
}

/**
 * Deterministic failure report for a reproducible environment problem. The
 * field names follow the FailureCard interface verbatim.
 */
export interface FailureCard {
  /** Environment release under which the failure occurred. */
  readonly env: EnvpackEnvironmentRef
  /** Repository commit used to reproduce the failure. */
  readonly commit: string
  /** Reproduction command or procedure. */
  readonly repro: string
  /** Observed result, distinct from the expected assertion. */
  readonly observed: string
  /** Reference to the retained failure log artifact. */
  readonly log_artifact: string
  /** Assertions that failed, with stable ids. */
  readonly failing: readonly EnvpackFailingAssertion[]
  /** Approaches already attempted, recorded without repeating them. */
  readonly tried: readonly string[]
  /** Constraints that a candidate repair must respect. */
  readonly constraints: readonly string[]
  /** Completion condition text that a repair must satisfy. */
  readonly done_when: string
  /** Paths or regions the repair is permitted to write. */
  readonly write_scope: readonly string[]
}
