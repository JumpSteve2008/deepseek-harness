/**
 * Host and wire state for the optional envpack environment projection.
 * @module @deepseek-ai/dsh-envpack-projection/types
 */

import type { EnvpackEnvironmentRef } from '@deepseek-ai/dsh-envpack-spec'

/** Current attached environment identity and readiness derived only from the Session log. */
export interface EnvpackSessionEnvironmentState {
  /** Attached environment identifier. */
  readonly id: EnvpackEnvironmentRef['id']
  /** Attached release version. */
  readonly version: EnvpackEnvironmentRef['version']
  /** Digest fixed by the attachment and confirmed by readiness and per-turn version events. */
  readonly digest: EnvpackEnvironmentRef['digest']
  /** True only after an `env/ready` event for the currently attached digest. */
  readonly ready: boolean
}

declare module '@deepseek-ai/dsh-session-projection/types' {
  interface SessionProjectionMap {
    /** Current envpack environment state, or null before attachment or after an inconsistent version observation. */
    envState: EnvpackSessionEnvironmentState | null
  }
}
