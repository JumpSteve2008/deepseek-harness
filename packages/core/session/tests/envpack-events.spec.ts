import { describe, expect, it } from 'vitest'
import {
  buildSessionHeader, checkSessionLog, deriveEventMessage, KNOWN_SESSION_EVENT_TYPES, SessionId, SessionSeq,
} from '@deepseek-ai/dsh-session'
import type { SessionEvent } from '@deepseek-ai/dsh-session'

const id = SessionId('envpack-event-admission')
const DIGEST = 'a'.repeat(64)
const header = buildSessionHeader(id)

describe('envpack Session events', () => {
  it('registers all four required log-only facts as known and projects none into model history', () => {
    const events: SessionEvent[] = [
      {
        type: 'env/attached', seq: SessionSeq(0), time: 1,
        data: { envId: 'envpack-demo', version: '1.2.3', digest: DIGEST, mount: '/env/envpack-demo', at: 1 },
      },
      { type: 'env/ready', seq: SessionSeq(1), time: 2, data: { digest: DIGEST, doctor: 'ok', at: 2 } },
      { type: 'env/version', seq: SessionSeq(2), time: 3, data: { envId: 'envpack-demo', digest: DIGEST, turn: 1 } },
      {
        type: 'workspace/bound', seq: SessionSeq(3), time: 4,
        data: {
          workspaceId: 'workspace-child',
          parentEnv: { id: 'envpack-demo', version: '1.2.3', digest: DIGEST },
          forkedFrom: 'workspace-parent',
        },
      },
    ]
    for (const event of events) {
      expect(KNOWN_SESSION_EVENT_TYPES.has(event.type)).toBe(true)
      expect(deriveEventMessage(event)).toBeNull()
    }
    expect(checkSessionLog(id, header, events, undefined, 'snapshot').events).toEqual(events)
  })

  it('rejects a historical unknown-ignorable record that collides with a required envpack event name', () => {
    const spoof: SessionEvent<'env/attached'> = {
      type: 'env/attached', seq: SessionSeq(0), time: 1, ignorable: true,
      data: { envId: 'envpack-demo', version: '1.2.3', digest: DIGEST, mount: '/env/envpack-demo', at: 1 },
    }
    expect(() => checkSessionLog(id, header, [spoof], undefined, 'snapshot')).toThrow(/required envpack event and cannot be ignorable/u)
  })
})
