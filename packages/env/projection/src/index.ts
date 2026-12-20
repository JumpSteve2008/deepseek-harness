/**
 * Optional Cordis plugin that registers the envpack environment projection.
 * Mount it only where `sessionProjections` is available; no default profile is changed.
 * @module @deepseek-ai/dsh-envpack-projection
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-session-projection'
import { envpackEnvironmentProjection } from './projection.ts'

export { envpackEnvironmentProjection } from './projection.ts'
export type { EnvpackSessionEnvironmentState } from './types.ts'

/** Cordis plugin name. */
export const name = 'envpack-projection'

/** The projection registry service required before this optional plugin activates. */
export const inject = ['sessionProjections']

/**
 * Register the envpack projection on the calling plugin's fiber. The registry
 * owns the effect; unloading this plugin releases its key and live cell.
 * @param ctx - plugin context with `sessionProjections` injected.
 * @returns a promise that resolves after registration handoff completes.
 */
export async function apply(ctx: Context): Promise<void> {
  await ctx.sessionProjections.register(envpackEnvironmentProjection)
}
