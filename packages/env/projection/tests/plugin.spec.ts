import { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import { createLiveSession, MemorySessionDataService } from '@deepseek-ai/dsh-agent-loop-testkit'
import type { SessionId } from '@deepseek-ai/dsh-session'
import SessionStore from '@deepseek-ai/dsh-session-store'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import { describe, expect, it, onTestFinished } from 'vitest'
import * as envpackProjection from '@deepseek-ai/dsh-envpack-projection'
import { envpackEnvironmentProjection } from '@deepseek-ai/dsh-envpack-projection'

const DIGEST = 'a'.repeat(64)
const id = (raw: string): SessionId => brandString<SessionId>(raw)

describe('envpack projection plugin', () => {
  it('registers through the real projection registry, folds committed events, and releases with its fiber', async () => {
    const ctx = new Context()
    onTestFinished(async () => { await ctx.fiber.dispose() })
    await ctx.plugin(SessionStore)
    await ctx.plugin(MemorySessionDataService)
    await ctx.plugin(SessionProjectionRegistry)
    expect(envpackProjection.name).toBe('envpack-projection')
    expect(envpackProjection.inject).toEqual(['sessionProjections'])
    expect(envpackProjection.envpackEnvironmentProjection).toBe(envpackEnvironmentProjection)
    const fiber = await ctx.plugin(envpackProjection)
    const session = await createLiveSession(ctx, { id: id('envpack-projection') })

    expect(ctx.sessionProjections.getProjections(session).values['envState']).toBeNull()
    const attached = session.append('env/attached', {
      envId: 'envpack-demo', version: '1.0.0', digest: DIGEST, mount: '/env/envpack-demo', at: 100,
    })
    expect(ctx.sessionProjections.getProjections(session).values['envState']).toEqual({
      id: 'envpack-demo', version: '1.0.0', digest: DIGEST, ready: false,
    })
    session.append('env/ready', { digest: DIGEST, doctor: 'ok', at: 101 })
    session.append('env/version', { envId: 'envpack-demo', digest: DIGEST, turn: 1 })
    expect(ctx.sessionProjections.getProjections(session)).toMatchObject({
      asOfSeq: 2,
      values: { envState: { id: 'envpack-demo', version: '1.0.0', digest: DIGEST, ready: true } },
      meta: { envState: { seq: 2, stateVersion: 1, registered: true, error: false } },
    })
    expect(session.deriveMessages()).toEqual([])
    expect(session.snapshotEvents()[0]).toBe(attached)
    await fiber.dispose()
    expect(ctx.sessionProjections.getProjections(session).values['envState']).toBeUndefined()
    expect(ctx.sessionProjections.getProjections(session).meta['envState']).toBeUndefined()
  })
})
