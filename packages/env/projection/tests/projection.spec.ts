import { describe, expect, it } from 'vitest'
import { SessionSeq } from '@deepseek-ai/dsh-session'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { envpackEnvironmentProjection } from '../src/projection.ts'

const DIGEST = 'a'.repeat(64)
const NEXT_DIGEST = 'b'.repeat(64)

const attached = (digest = DIGEST, version = '1.0.0'): SessionEvent<'env/attached'> => ({
  type: 'env/attached', seq: SessionSeq(0), time: 1,
  data: { envId: 'envpack-demo', version, digest, mount: '/env/envpack-demo', at: 1 },
})
const ready = (digest = DIGEST): SessionEvent<'env/ready'> => ({
  type: 'env/ready', seq: SessionSeq(1), time: 2, data: { digest, doctor: 'ok', at: 2 },
})
const version = (digest = DIGEST, turn = 1): SessionEvent<'env/version'> => ({
  type: 'env/version', seq: SessionSeq(2), time: 3, data: { envId: 'envpack-demo', digest, turn },
})

describe('envpackEnvironmentProjection', () => {
  it('starts at null and establishes a complete identity on attach without inheriting readiness', () => {
    expect(envpackEnvironmentProjection.stateVersion).toBe(1)
    expect(envpackEnvironmentProjection.key).toBe('envState')
    expect(envpackEnvironmentProjection.init()).toBeNull()
    const state = envpackEnvironmentProjection.apply(null, attached())
    expect(state).toEqual({ id: 'envpack-demo', version: '1.0.0', digest: DIGEST, ready: false })
  })

  it('marks readiness only for the attached digest and ignores late or repeated ready events', () => {
    const state = envpackEnvironmentProjection.apply(null, attached())
    expect(envpackEnvironmentProjection.apply(state, ready(NEXT_DIGEST))).toBe(state)
    const readyState = envpackEnvironmentProjection.apply(state, ready())
    expect(readyState).toEqual({ id: 'envpack-demo', version: '1.0.0', digest: DIGEST, ready: true })
    expect(envpackEnvironmentProjection.apply(readyState, ready())).toBe(readyState)
  })

  it('accepts matching per-turn version observations without changing state', () => {
    const readyState = envpackEnvironmentProjection.apply(envpackEnvironmentProjection.apply(null, attached()), ready())
    expect(envpackEnvironmentProjection.apply(readyState, version())).toBe(readyState)
    expect(envpackEnvironmentProjection.apply(readyState, version(DIGEST, 2))).toBe(readyState)
  })

  it('clears state on an inconsistent version observation because that event has no version field', () => {
    const readyState = envpackEnvironmentProjection.apply(envpackEnvironmentProjection.apply(null, attached()), ready())
    expect(envpackEnvironmentProjection.apply(readyState, version(NEXT_DIGEST))).toBeNull()
    const otherId: SessionEvent<'env/version'> = {
      type: 'env/version', seq: SessionSeq(2), time: 3, data: { envId: 'envpack-other', digest: DIGEST, turn: 1 },
    }
    expect(envpackEnvironmentProjection.apply(readyState, otherId)).toBeNull()
    expect(envpackEnvironmentProjection.apply(null, version())).toBeNull()
  })

  it('reattachment resets readiness and makes an old readiness observation stale', () => {
    const readyState = envpackEnvironmentProjection.apply(envpackEnvironmentProjection.apply(null, attached()), ready())
    const reattachedSame = envpackEnvironmentProjection.apply(readyState, attached())
    expect(reattachedSame).toEqual({ id: 'envpack-demo', version: '1.0.0', digest: DIGEST, ready: false })
    expect(envpackEnvironmentProjection.apply(reattachedSame, attached())).toBe(reattachedSame)
    const reattachedNew = envpackEnvironmentProjection.apply(readyState, attached(NEXT_DIGEST, '1.1.0'))
    expect(reattachedNew).toEqual({ id: 'envpack-demo', version: '1.1.0', digest: NEXT_DIGEST, ready: false })
    expect(envpackEnvironmentProjection.apply(reattachedNew, ready(DIGEST))).toBe(reattachedNew)
  })

  it('ignores unrelated events by identity and exposes a strict JSON wire view', () => {
    const readyState = envpackEnvironmentProjection.apply(envpackEnvironmentProjection.apply(null, attached()), ready())
    const start: SessionEvent<'turn/start'> = { type: 'turn/start', seq: SessionSeq(3), time: 4, data: { turn: 1 } }
    expect(envpackEnvironmentProjection.apply(readyState, start)).toBe(readyState)
    expect(envpackEnvironmentProjection.wire?.view(readyState)).toBe(readyState)
    expect(envpackEnvironmentProjection.stateSchema.parse(readyState)).toEqual(readyState)
    expect(envpackEnvironmentProjection.stateSchema.parse(null)).toBeNull()
    expect(envpackEnvironmentProjection.stateSchema.safeParse({ ...readyState, extra: true }).success).toBe(false)
    expect(envpackEnvironmentProjection.stateSchema.safeParse({ ...readyState, ready: 'yes' }).success).toBe(false)
  })
})
