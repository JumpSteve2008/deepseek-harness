// ENV-FORK: Fold first-class envpack Session facts into current environment readiness without private state.
/**
 * Pure envpack environment-state projection definition.
 * @module @deepseek-ai/dsh-envpack-projection/projection
 */

import { z } from 'zod'
import type { ProjectionDefinition } from '@deepseek-ai/dsh-session-projection'
import type { EnvpackSessionEnvironmentState } from './types.ts'

const stateSchema: z.ZodType<EnvpackSessionEnvironmentState | null> = z.object({
  id: z.string().min(1),
  version: z.string().min(1),
  digest: z.string().min(1),
  ready: z.boolean(),
}).strict().nullable()

/**
 * Current environment state as a pure fold over committed Session events.
 *
 * `env/attached` establishes the complete identity and requires a fresh
 * readiness observation. `env/ready` marks that identity ready only for the
 * matching digest; late readiness for another digest is ignored. `env/version`
 * confirms the identity read by a turn and leaves matching state untouched; an
 * inconsistent id or digest clears the projection to null because that event
 * carries no version with which to construct a new complete identity. All
 * other events preserve the exact state reference.
 */
export const envpackEnvironmentProjection = {
  key: 'envState',
  stateVersion: 1,
  stateSchema,
  init: () => null,
  apply: (state, event) => {
    if (event.type === 'env/attached') {
      const { envId: id, version, digest } = event.data
      if (state !== null && state.id === id && state.version === version && state.digest === digest && !state.ready) return state
      return { id, version, digest, ready: false }
    }
    if (event.type === 'env/ready') {
      if (state === null || state.digest !== event.data.digest || state.ready) return state
      return { ...state, ready: true }
    }
    if (event.type === 'env/version') {
      if (state === null) return state
      return state.id === event.data.envId && state.digest === event.data.digest ? state : null
    }
    return state
  },
  wire: { viewSchema: stateSchema, view: state => state },
} satisfies ProjectionDefinition<'envState', EnvpackSessionEnvironmentState | null>
