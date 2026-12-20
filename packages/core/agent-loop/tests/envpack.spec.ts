import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { SessionId, SessionLogOffset, SessionSeq, buildForkSeed } from '@deepseek-ai/dsh-session'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import * as JsonlPersistence from '@deepseek-ai/dsh-session-persistence-jsonl'
import { generationLogPath, logPath, sessionDir } from '../../../session/session-persistence-jsonl/src/format.ts'
import PersistedSessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import SessionStore from '@deepseek-ai/dsh-session-store'
import { createLiveSession, mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import { describe, expect, it, onTestFinished } from 'vitest'

const DIGEST = 'a'.repeat(64)
const ENV = { id: 'envpack-demo', version: '1.2.3', digest: DIGEST } as const
const PARENT_WS = { id: 'workspace-parent', environment: ENV, zone: 'workspace' } as const

async function fixture(): Promise<{ ctx: Context; root: string }> {
  const root = await mkdtemp(join(tmpdir(), 'dsh-envpack-session-'))
  const ctx = new Context()
  onTestFinished(async () => {
    try { await ctx.fiber.dispose() } finally { await rm(root, { recursive: true, force: true }) }
  })
  await mountAgentLoopTestDependencies(ctx)
  await ctx.plugin(JsonlPersistence, { root, compression: 'none' })
  await mountAgentLoopTestHarness(ctx)
  return { ctx, root }
}

function bindingEvents(): SessionEvent[] {
  return [
    {
      type: 'env/attached', seq: SessionSeq(0), time: 101,
      data: { envId: ENV.id, version: ENV.version, digest: DIGEST, mount: '/env/envpack-demo', at: 101 },
    },
    { type: 'env/ready', seq: SessionSeq(1), time: 102, data: { digest: DIGEST, doctor: 'ok', at: 102 } },
    {
      type: 'workspace/bound', seq: SessionSeq(2), time: 103,
      data: { workspaceId: PARENT_WS.id, parentEnv: ENV },
    },
  ]
}

describe('envpack Session persistence and fork', () => {
  it('round-trips all envpack events through JSONL and leaves derived messages unchanged', async () => {
    const { ctx, root } = await fixture()
    const sessionId = SessionId('env-roundtrip')
    const session = await createLiveSession(ctx, { id: sessionId })
    const before = session.deriveMessages()
    session.append('env/attached', { envId: ENV.id, version: ENV.version, digest: DIGEST, mount: '/env/envpack-demo', at: 101 })
    session.append('env/ready', { digest: DIGEST, doctor: 'ok', at: 102 })
    session.append('workspace/bound', { workspaceId: PARENT_WS.id, parentEnv: ENV })
    session.append('turn/start', { turn: 1 })
    session.append('env/version', { envId: ENV.id, digest: DIGEST, turn: 1 })
    session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })
    expect(session.deriveMessages()).toEqual(before)
    expect(session.deriveMessages()).toEqual([])
    expect(session.readonlyView().env).toEqual(ENV)
    expect(session.readonlyView().workspace).toEqual(PARENT_WS)
    const expected = session.snapshotEvents()
    await ctx.sessions.flush(session)

    const lines = (await readFile(logPath(root, undefined, sessionId, 'none'), 'utf8')).trimEnd().split('\n')
    expect(JSON.parse(lines[0] as string)).toMatchObject({ type: 'session', version: 4, id: sessionId })
    expect(lines.slice(1).map(line => JSON.parse(line) as SessionEvent)).toEqual(expected)
    expect(expected.map(event => event.type)).toEqual([
      'env/attached', 'env/ready', 'workspace/bound', 'turn/start', 'env/version', 'turn/end',
    ])
  })

  it('opens a raw legacy V4 JSONL fixture without envpack events and reports null bindings', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-envpack-legacy-'))
    const ctx = new Context()
    onTestFinished(async () => {
      try { await ctx.fiber.dispose() } finally { await rm(root, { recursive: true, force: true }) }
    })
    const legacyId = SessionId('legacy-v4')
    await mkdir(sessionDir(root, undefined, legacyId), { recursive: true })
    const fixtureLines = [
      '{"type":"session","version":4,"id":"legacy-v4","createdAt":0,"isSeeded":false,"delegationDepth":0}',
      '{"type":"turn/start","seq":0,"time":1,"data":{"turn":1}}',
      '{"type":"turn/end","seq":1,"time":2,"data":{"turn":1,"reason":{"kind":"completed"}}}',
      '',
    ]
    await writeFile(generationLogPath(root, undefined, legacyId, 4, 'none'), fixtureLines.join('\n'))
    await ctx.plugin(SessionStore)
    await ctx.plugin(JsonlPersistence, { root, compression: 'none' })
    await ctx.plugin(PersistedSessionDataService)
    const data = await ctx.sessionData.open(legacyId, { mode: 'read' })
    const events = await data.readEvents()
    expect(data.persistedEventCount).toBe(2)
    expect(events).toEqual([
      { type: 'turn/start', seq: 0, time: 1, data: { turn: 1 } },
      { type: 'turn/end', seq: 1, time: 2, data: { turn: 1, reason: { kind: 'completed' } } },
    ])
    expect([data.env, data.workspace]).toEqual([null, null])
  })

  it('ctx.agents.create fork inherits env/workspace and persists its own forked workspace/bound', async () => {
    const { ctx, root } = await fixture()
    const parentId = SessionId('env-parent')
    const childId = SessionId('env-child')
    const parent = await createLiveSession(ctx, { id: parentId })
    for (const event of bindingEvents()) {
      if (event.type === 'env/attached') parent.append('env/attached', event.data)
      else if (event.type === 'env/ready') parent.append('env/ready', event.data)
      else if (event.type === 'workspace/bound') parent.append('workspace/bound', event.data)
    }
    parent.append('turn/start', { turn: 1 })
    parent.append('turn/end', { turn: 1, reason: { kind: 'completed' } })
    const prefix = parent.snapshotEvents()
    expect(prefix).toHaveLength(5)
    const inheritedEventCount = SessionLogOffset(prefix.length)
    const seed = buildForkSeed(prefix, SessionSeq(prefix.length - 1))
    const child = await ctx.agents.create({
      sessionId: childId,
      inheritedEventCount,
      meta: { isSeeded: true },
      seed,
      parentSource: { sessionId: parentId, endSeq: inheritedEventCount },
    })
    const childSession = child.agent.session
    const ownEvents = childSession.snapshotEvents().slice(childSession.inheritedEventCount)
    expect(childSession.inheritedEventCount).toBe(5)
    expect(childSession.snapshotEvents().slice(0, 5)).toEqual(prefix)
    expect(ownEvents).toMatchObject([
      { type: 'session/end-seed', seq: 5, data: { inherited: true } },
      {
        type: 'workspace/bound', seq: 6,
        data: { workspaceId: PARENT_WS.id, parentEnv: ENV, forkedFrom: PARENT_WS.id },
      },
    ])
    expect(ownEvents.map(event => event.type)).toEqual(['session/end-seed', 'workspace/bound'])
    expect(childSession.readonlyView().env).toEqual(ENV)
    expect(childSession.readonlyView().workspace).toEqual(PARENT_WS)
    expect(childSession.readonlyView().workspace?.zone).toBe('workspace')
    const parentStoredLines = (await readFile(logPath(root, undefined, parentId, 'none'), 'utf8')).trimEnd().split('\n')
    expect(parentStoredLines.slice(1).map(line => JSON.parse(line) as SessionEvent)).toEqual(prefix)
    await ctx.sessions.flush(childSession)
    const expected = childSession.snapshotEvents()
    await child.dispose()
    const reader = await ctx.sessionPersistence.open(childId, 'read')
    try {
      const events = (await reader.read()).events
      expect(events).toEqual(expected)
      expect(events.at(-1)).toMatchObject({
        type: 'workspace/bound', seq: 6, data: { forkedFrom: PARENT_WS.id, parentEnv: ENV },
      })
    } finally { await reader.close() }
    expect(parent.snapshotEvents()).toEqual(prefix)
  })
})
