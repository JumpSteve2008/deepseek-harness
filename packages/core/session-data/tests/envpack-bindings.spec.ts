import { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import { advanceEnvpackBindings, buildSessionHeader, checkSessionLog, envpackBindingsOf, SessionSeq } from '@deepseek-ai/dsh-session'
import type { SessionEvent, SessionId } from '@deepseek-ai/dsh-session'
import { ArraySessionData, buildForkCreation } from '@deepseek-ai/dsh-session-data'
import { MemorySessionDataService } from '@deepseek-ai/dsh-agent-loop-testkit'
import { describe, expect, it } from 'vitest'

const id = (raw: string): SessionId => brandString<SessionId>(raw)
const DIGEST = 'a'.repeat(64)
const ENV = { id: 'envpack-demo', version: '1.2.3', digest: DIGEST } as const
const bound = new MemorySessionDataService(new Context())

const attached: SessionEvent<'env/attached'> = {
  type: 'env/attached', seq: SessionSeq(0), time: 1,
  data: { envId: ENV.id, version: ENV.version, digest: ENV.digest, mount: '/env/envpack-demo', at: 1 },
}
const ready: SessionEvent<'env/ready'> = {
  type: 'env/ready', seq: SessionSeq(1), time: 2, data: { digest: DIGEST, doctor: 'ok', at: 2 },
}
const workspaceBound: SessionEvent<'workspace/bound'> = {
  type: 'workspace/bound', seq: SessionSeq(2), time: 3,
  data: { workspaceId: 'workspace-parent', parentEnv: ENV },
}
const turn: SessionEvent[] = [
  { type: 'turn/start', seq: SessionSeq(3), time: 4, data: { turn: 1 } },
  { type: 'turn/end', seq: SessionSeq(4), time: 5, data: { turn: 1, reason: { kind: 'completed' } } },
]
const boundParent = [...[attached, ready, workspaceBound], ...turn]

function dataOf(raw: string, events: SessionEvent[]): ArraySessionData {
  return new ArraySessionData(checkSessionLog(id(raw), buildSessionHeader(id(raw)), events, undefined, 'snapshot'), bound)
}

describe('SessionData envpack bindings', () => {
  it('defaults to null for legacy Sessions and exposes the same values through readonlyView', () => {
    const legacy = dataOf('legacy', [
      { type: 'turn/start', seq: SessionSeq(0), time: 10, data: { turn: 1 } },
      { type: 'turn/end', seq: SessionSeq(1), time: 11, data: { turn: 1, reason: { kind: 'completed' } } },
    ])
    expect([legacy.env, legacy.workspace]).toEqual([null, null])
    expect([legacy.readonlyView().env, legacy.readonlyView().workspace]).toEqual([null, null])
  })

  it('rebuilds bindings from initial events and advances them as committed events append', () => {
    const data = dataOf('rebuild', boundParent)
    const view = data.readonlyView()
    expect(data.env).toEqual(ENV)
    expect(data.workspace).toEqual({ id: 'workspace-parent', environment: ENV, zone: 'workspace' })
    expect([view.env, view.workspace]).toEqual([data.env, data.workspace])
    const later: SessionEvent[] = [
      { type: 'turn/start', seq: SessionSeq(5), time: 6, data: { turn: 2 } },
      { type: 'turn/end', seq: SessionSeq(6), time: 7, data: { turn: 2, reason: { kind: 'completed' } } },
      {
        type: 'workspace/bound', seq: SessionSeq(7), time: 8,
        data: { workspaceId: 'workspace-child', parentEnv: ENV, forkedFrom: 'workspace-parent' },
      },
    ]
    data.append(later)
    expect(data.workspace).toEqual({ id: 'workspace-child', environment: ENV, zone: 'workspace' })
    expect(view.workspace).toEqual(data.workspace)
    const empty = advanceEnvpackBindings({ env: null, workspace: null }, { type: 'turn/start', seq: SessionSeq(0), time: 0, data: { turn: 1 } })
    expect(empty).toEqual({ env: null, workspace: null })
    const state = envpackBindingsOf(boundParent)
    expect(advanceEnvpackBindings(state, { type: 'turn/start', seq: SessionSeq(9), time: 9, data: { turn: 2 } })).toBe(state)
  })

  it('forks env and workspace bindings and records a child-owned workspace/bound event', () => {
    const parent = dataOf('parent', boundParent)
    const { header, options } = buildForkCreation(parent, id('child'), { at: SessionSeq(4) })
    const seed = options.seed ?? []
    expect(options.inheritedEventCount).toBe(5)
    expect(options.parentSource).toEqual({ sessionId: 'parent', endSeq: 5 })
    expect(seed.slice(0, 5)).toEqual(boundParent)
    expect(seed.map(event => event.type)).toEqual([
      'env/attached', 'env/ready', 'workspace/bound', 'turn/start', 'turn/end', 'session/end-seed', 'workspace/bound',
    ])
    expect(seed[6]).toMatchObject({
      seq: 6,
      data: { workspaceId: 'workspace-parent', parentEnv: ENV, forkedFrom: 'workspace-parent' },
    })
    const log = checkSessionLog(header.id, header, seed, options.inheritedEventCount, 'snapshot')
    const child = new ArraySessionData(log, bound)
    expect(child.env).toEqual(ENV)
    expect(child.workspace).toEqual({ id: 'workspace-parent', environment: ENV, zone: 'workspace' })
    expect(child.snapshotEvents().slice(child.inheritedEventCount).some(event =>
      event.type === 'workspace/bound' && event.data.forkedFrom === 'workspace-parent')).toBe(true)
    expect(parent.snapshotEvents()).toEqual(boundParent)
  })

  it('carries bindings into a fork cut before their original events without rewriting the parent', () => {
    const late: SessionEvent[] = [
      { type: 'turn/start', seq: SessionSeq(0), time: 1, data: { turn: 1 } },
      { type: 'turn/end', seq: SessionSeq(1), time: 2, data: { turn: 1, reason: { kind: 'completed' } } },
      { ...attached, seq: SessionSeq(2) },
      { ...ready, seq: SessionSeq(3) },
      { ...workspaceBound, seq: SessionSeq(4) },
    ]
    const parent = dataOf('late-parent', late)
    const { header, options } = buildForkCreation(parent, id('late-child'), { at: SessionSeq(1) })
    const seed = options.seed ?? []
    expect(seed.slice(0, 2)).toEqual(late.slice(0, 2))
    expect(seed.slice(2).map(event => event.type)).toEqual([
      'session/end-seed', 'env/attached', 'workspace/bound',
    ])
    expect(seed[3]).toMatchObject({ data: { envId: ENV.id, version: ENV.version, digest: DIGEST, mount: '/env/envpack-demo' } })
    expect(seed[4]).toMatchObject({ data: { workspaceId: 'workspace-parent', parentEnv: ENV, forkedFrom: 'workspace-parent' } })
    const child = new ArraySessionData(checkSessionLog(header.id, header, seed, options.inheritedEventCount, 'snapshot'), bound)
    expect(child.env).toEqual(ENV)
    expect(child.workspace?.id).toBe('workspace-parent')
    expect(parent.env).toEqual(ENV)
    expect(parent.snapshotEvents()).toEqual(late)

    const latestDigest = 'b'.repeat(64)
    const latestEnv = { id: ENV.id, version: '1.2.4', digest: latestDigest } as const
    const reattached: SessionEvent[] = [
      ...late,
      {
        type: 'env/attached', seq: SessionSeq(5), time: 6,
        data: { envId: latestEnv.id, version: latestEnv.version, digest: latestEnv.digest, mount: '/env/envpack-demo-next', at: 6 },
      },
    ]
    const updated = dataOf('reattached-parent', reattached)
    const updatedFork = buildForkCreation(updated, id('reattached-child'), { at: SessionSeq(1) }).options.seed ?? []
    expect(updatedFork[3]).toMatchObject({
      type: 'env/attached', data: { envId: latestEnv.id, version: latestEnv.version, digest: latestDigest, mount: '/env/envpack-demo-next' },
    })
    expect(updatedFork[4]).toMatchObject({ type: 'workspace/bound', data: { workspaceId: 'workspace-parent', forkedFrom: 'workspace-parent' } })
  })

  it('keeps legacy forks free of envpack events and null bindings', () => {
    const plainTurn: SessionEvent[] = [
      { type: 'turn/start', seq: SessionSeq(0), time: 1, data: { turn: 1 } },
      { type: 'turn/end', seq: SessionSeq(1), time: 2, data: { turn: 1, reason: { kind: 'completed' } } },
    ]
    const parent = dataOf('plain-parent', plainTurn)
    const { header, options } = buildForkCreation(parent, id('plain-child'), { at: SessionSeq(1) })
    const seed = options.seed ?? []
    expect(seed.map(event => event.type)).toEqual(['turn/start', 'turn/end', 'session/end-seed'])
    const child = new ArraySessionData(checkSessionLog(header.id, header, seed, options.inheritedEventCount, 'snapshot'), bound)
    expect([child.env, child.workspace]).toEqual([null, null])
    expect(child.inheritedEventCount).toBe(2)
  })
})
