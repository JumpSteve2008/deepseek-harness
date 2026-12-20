// ENV-FORK: Provide a pure log fold for envpack bindings so SessionData never owns private environment state.
/**
 * Environment and workspace bindings materialized from committed Session events.
 * @module @deepseek-ai/dsh-session/envpack
 */

import type { EnvpackEnvironmentRef, WorkspaceRef } from '@deepseek-ai/dsh-envpack-spec'
import type { SessionEvent } from './types.ts'

/** Required envpack facts that an older build may have retained only as unknown ignorable records. */
export const ENVPACK_REQUIRED_EVENT_TYPES: ReadonlySet<string> = new Set([
  'env/attached',
  'env/ready',
  'env/version',
  'workspace/bound',
])

/** The current immutable environment reference and writable workspace binding, or null before attachment. */
export interface EnvpackSessionBindings {
  /** Last attached environment reference, or null for a Session with no `env/attached` event. */
  readonly env: EnvpackEnvironmentRef | null
  /** Last bound workspace reference, or null for a Session with no `workspace/bound` event. */
  readonly workspace: WorkspaceRef | null
}

/** Bindings of an empty or legacy Session: no environment and no workspace. */
export const EMPTY_ENVPACK_BINDINGS: EnvpackSessionBindings = Object.freeze({ env: null, workspace: null })

/**
 * Fold one committed event into envpack bindings. Only `env/attached` and
 * `workspace/bound` change the binding; every other event returns `state`
 * unchanged by identity. `env/ready` and `env/version` remain replay facts
 * for the environment-state projection and never rewrite the attached reference.
 * @param state - bindings before `event`.
 * @param event - next committed Session event.
 * @returns updated bindings, or the same object when the event does not bind.
 */
export function advanceEnvpackBindings(state: EnvpackSessionBindings, event: SessionEvent): EnvpackSessionBindings {
  if (event.type === 'env/attached') {
    const { envId: id, version, digest } = event.data
    return { env: { id, version, digest }, workspace: state.workspace }
  }
  if (event.type === 'workspace/bound') {
    const { workspaceId: id, parentEnv: environment } = event.data
    return { env: state.env, workspace: { id, environment, zone: 'workspace' } }
  }
  return state
}

/**
 * Fold envpack bindings over a complete Session log or any prefix. Legacy
 * logs with no envpack events produce the null/null default.
 * @param events - committed events in seq order.
 * @returns the environment and workspace bindings after the last event.
 */
export function envpackBindingsOf(events: readonly SessionEvent[]): EnvpackSessionBindings {
  let state = EMPTY_ENVPACK_BINDINGS
  for (const event of events) state = advanceEnvpackBindings(state, event)
  return state
}
