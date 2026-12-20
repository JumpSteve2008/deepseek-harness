import { createHash } from 'node:crypto'
import { describe, expect, expectTypeOf, it } from 'vitest'
import {
  ENVPACK_ERROR_CODES,
  ENVPACK_L0_MAX_LINES,
  ENVPACK_L1_MAX_TOKENS,
  ENVPACK_L2_MAX_TOKENS,
  ENVPACK_L2_MIN_TOKENS,
  ENVPACK_MAX_EXPOSED_TOOLS,
  ENVPACK_MAX_TOOL_SCHEMA_TOKENS,
  EnvpackSpecError,
  canonicalEnvpackJson,
  envpackDigest,
  envpackEstimateTokens,
  envpackLineCount,
  parseEnvpackLock,
  parseEnvpackSpec,
  serializeEnvpackLock,
  serializeEnvpackSpec,
  validateEnvpackLock,
  validateEnvpackSpec,
} from '@deepseek-ai/dsh-envpack-spec'
import type {
  CapabilityPackRef,
  EnvLock,
  EnvironmentSpec,
  EnvpackConversationRef,
  EnvpackEnvironmentLifecycle,
  EnvpackEnvironmentRef,
  EnvpackEnvironmentState,
  EnvpackErrorCode,
  EnvpackFailingAssertion,
  EnvpackJsonObject,
  EnvpackJsonValue,
  EnvpackPrompts,
  EnvpackSelfCheck,
  EnvpackSkill,
  EnvpackStorageZone,
  EnvpackSubsessionRef,
  EnvpackTool,
  FailureCard,
  WorkspaceRef,
} from '@deepseek-ai/dsh-envpack-spec'

const PACK_DIGEST = '1'.repeat(64)
const OTHER_DIGEST = 'f'.repeat(64)
const TOP_LEVEL_FIELDS = [
  'id', 'version', 'base', 'dependencies', 'toolchainCache', 'mcp',
  'skills', 'prompts', 'selfCheck', 'tools',
] as const
const LOCK_FIELDS = ['id', 'version', 'digest', 'state', 'lifecycle', 'zone'] as const

function pack(id: string): CapabilityPackRef {
  return { id, version: '1.0.0', digest: PACK_DIGEST }
}

function validSpec(): EnvironmentSpec {
  return {
    id: 'envpack-demo',
    version: '1.2.3',
    base: pack('base'),
    dependencies: [pack('dependency')],
    toolchainCache: [pack('toolchain')],
    mcp: [pack('mcp')],
    skills: [{
      name: 'schema-check',
      index: 'x'.repeat(30),
      body: 'Full skill body loaded only on demand.',
    }],
    prompts: {
      l0: 'schema change -> envpack-spec\nmanifest change -> envpack-spec',
      l1: 'Keep environment artifacts immutable.',
    },
    selfCheck: [{ name: 'doctor', script: 'envpack doctor --offline' }],
    tools: [{
      name: 'read_file',
      schema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
    }],
  }
}

function validLock(spec: EnvironmentSpec = validSpec()): EnvLock {
  return {
    id: spec.id,
    version: spec.version,
    digest: envpackDigest(spec),
    state: 'ready',
    lifecycle: 'published',
    zone: 'env',
  }
}

function errorCodeOf(run: () => unknown): EnvpackErrorCode {
  try {
    run()
  } catch (error) {
    expect(error).toBeInstanceOf(EnvpackSpecError)
    expect(error).toBeInstanceOf(Error)
    return (error as EnvpackSpecError).code
  }
  throw new Error('Expected an EnvpackSpecError')
}

function reverseObjectKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(reverseObjectKeys)
  if (value !== null && typeof value === 'object') {
    const record = value as Readonly<Record<string, unknown>>
    return Object.fromEntries(Object.keys(record).reverse().map(key => [key, reverseObjectKeys(record[key])]))
  }
  return value
}

function schemaWithTokens(tokens: number): EnvpackJsonObject {
  const overhead = envpackEstimateTokens(canonicalEnvpackJson({ description: '' }))
  return { description: 'x'.repeat(tokens - overhead) }
}

function numberedTools(count: number): EnvpackTool[] {
  return Array.from({ length: count }, (_, index) => ({ name: `tool_${index}`, schema: { type: 'object' } }))
}

describe('public object model', () => {
  it('links Environment, Workspace, Conversation, and temporary Sub-session references', () => {
    const spec = validSpec()
    const lock = validLock(spec)
    const environment: EnvpackEnvironmentRef = lock
    const workspace: WorkspaceRef = { id: 'workspace-one', environment, zone: 'workspace' }
    const conversation: EnvpackConversationRef = { sessionId: 'session-parent', workspaceId: workspace.id }
    const child: EnvpackSubsessionRef = {
      sessionId: 'session-child',
      parentSessionId: conversation.sessionId,
      workspaceId: workspace.id,
      context: 'fresh',
      zone: 'ephemeral',
    }
    const failing: EnvpackFailingAssertion = { id: 'doctor', assert: 'doctor exits zero without network' }
    const card: FailureCard = {
      env: environment,
      commit: 'abc123',
      repro: 'envpack doctor --offline',
      observed: 'doctor exited 1',
      log_artifact: 'logs/doctor.txt',
      failing: [failing],
      tried: ['retry after cache clear'],
      constraints: ['packages/env/spec is read-only at runtime'],
      done_when: 'doctor output matches the pinned digest on another runner',
      write_scope: ['packages/env/spec'],
    }
    const state: EnvpackEnvironmentState = lock.state
    const lifecycle: EnvpackEnvironmentLifecycle = lock.lifecycle
    const zone: EnvpackStorageZone = child.zone
    const schema: EnvpackJsonObject = { type: 'object' }
    const jsonValue: EnvpackJsonValue = [schema]
    const prompts: EnvpackPrompts = spec.prompts
    const skill: EnvpackSkill = spec.skills[0] as EnvpackSkill
    const tool: EnvpackTool = spec.tools[0] as EnvpackTool
    const check: EnvpackSelfCheck = spec.selfCheck[0] as EnvpackSelfCheck

    expect({ workspace, conversation, child, card, state, lifecycle, zone }).toMatchObject({
      workspace: { environment: { id: 'envpack-demo', version: '1.2.3' }, zone: 'workspace' },
      conversation: { sessionId: 'session-parent', workspaceId: 'workspace-one' },
      child: { parentSessionId: 'session-parent', context: 'fresh', zone: 'ephemeral' },
      card: { env: { id: 'envpack-demo' }, failing: [{ id: 'doctor' }] },
    })
    expect(jsonValue).toEqual([{ type: 'object' }])
    expect(prompts).toBe(spec.prompts)
    expect(skill.index).toHaveLength(30)
    expect(tool.name).toBe('read_file')
    expect(check.script).toContain('doctor')
    expectTypeOf<EnvLock>().toMatchTypeOf<EnvpackEnvironmentRef>()
    expectTypeOf<WorkspaceRef['zone']>().toEqualTypeOf<'workspace'>()
    expectTypeOf<EnvpackSubsessionRef['zone']>().toEqualTypeOf<'ephemeral'>()
    expectTypeOf<FailureCard['env']>().toEqualTypeOf<EnvpackEnvironmentRef>()
  })
})

describe('named errors and budgets', () => {
  it('exports all five required error codes and a typed Error subclass', () => {
    expect(ENVPACK_ERROR_CODES).toEqual([
      'env_invalid', 'env_not_ready', 'digest_mismatch', 'skill_conflict', 'prompt_budget_exceeded',
    ])
    const error = new EnvpackSpecError('broken manifest', 'env_invalid')
    expect(error).toBeInstanceOf(Error)
    expect(error.name).toBe('EnvpackSpecError')
    expect(error.message).toBe('broken manifest')
    expect(error.code).toBe('env_invalid')
  })

  it('pins inclusive prompt and tool-surface budgets', () => {
    expect(ENVPACK_L0_MAX_LINES).toBe(10)
    expect(ENVPACK_L1_MAX_TOKENS).toBe(150)
    expect(ENVPACK_L2_MIN_TOKENS).toBe(30)
    expect(ENVPACK_L2_MAX_TOKENS).toBe(60)
    expect(ENVPACK_MAX_EXPOSED_TOOLS).toBe(16)
    expect(ENVPACK_MAX_TOOL_SCHEMA_TOKENS).toBe(2048)
  })

  it('estimates characters without a tokenizer and counts logical lines', () => {
    expect(envpackEstimateTokens('a😀环')).toBe(3)
    expect(envpackEstimateTokens('')).toBe(0)
    expect(envpackLineCount('')).toBe(0)
    expect(envpackLineCount('one')).toBe(1)
    expect(envpackLineCount('one\n')).toBe(1)
    expect(envpackLineCount('one\r\ntwo\rthree\n')).toBe(3)
  })
})

describe('EnvironmentSpec validation', () => {
  it('accepts a valid manifest and returns a fresh typed value', () => {
    const spec = validSpec()
    const validated = validateEnvpackSpec(spec)
    expect(validated).toEqual(spec)
    expect(validated).not.toBe(spec)
    expect(validated.prompts).not.toBe(spec.prompts)
    expect(validated.base).not.toBe(spec.base)
    expect(validateEnvpackSpec(validated)).toEqual(validated)
  })

  it.each(TOP_LEVEL_FIELDS)('rejects missing top-level field %s with env_invalid', (field) => {
    const candidate: Record<string, unknown> = { ...validSpec() }
    delete candidate[field]
    const error = errorCodeOf(() => validateEnvpackSpec(candidate))
    expect(error).toBe('env_invalid')
    try {
      validateEnvpackSpec(candidate)
    } catch (caught) {
      expect((caught as EnvpackSpecError).message).toContain(`$.${field} is required`)
    }
  })

  it.each(LOCK_FIELDS)('rejects a lock missing field %s with env_invalid', (field) => {
    const candidate: Record<string, unknown> = { ...validLock() }
    delete candidate[field]
    expect(errorCodeOf(() => validateEnvpackLock(candidate))).toBe('env_invalid')
  })

  it.each([
    ['root null', null],
    ['root array', []],
    ['root scalar', 'envpack-demo'],
    ['unknown top-level field', { ...validSpec(), environments: [] }],
  ])('rejects %s with env_invalid', (_name, candidate) => {
    expect(errorCodeOf(() => validateEnvpackSpec(candidate))).toBe('env_invalid')
  })

  it.each([
    ['missing nested prompt', () => { const spec = validSpec(); return { ...spec, prompts: { l0: spec.prompts.l0 } } }],
    ['unknown nested prompt field', () => ({ ...validSpec(), prompts: { ...validSpec().prompts, l2: 'wrong layer' } })],
    ['missing skill body', () => ({ ...validSpec(), skills: [{ name: 'schema-check', index: 'x'.repeat(30) }] })],
    ['missing tool schema', () => ({ ...validSpec(), tools: [{ name: 'read_file' }] })],
    ['non-object tool schema', () => ({ ...validSpec(), tools: [{ name: 'read_file', schema: [] }] })],
    ['invalid id', () => ({ ...validSpec(), id: 'Envpack Demo' })],
    ['version range', () => ({ ...validSpec(), version: '^1.2.3' })],
    ['mutable version tag', () => ({ ...validSpec(), version: 'latest' })],
    ['uppercase digest', () => ({ ...validSpec(), base: { ...pack('base'), digest: 'A'.repeat(64) } })],
    ['short dependency digest', () => ({ ...validSpec(), dependencies: [{ ...pack('dependency'), digest: 'abc' }] })],
    ['numeric prompt', () => ({ ...validSpec(), prompts: { ...validSpec().prompts, l1: 150 } })],
    ['empty self-check script', () => ({ ...validSpec(), selfCheck: [{ name: 'doctor', script: '  ' }] })],
    ['duplicate tool names', () => ({ ...validSpec(), tools: [...numberedTools(1), ...numberedTools(1)] })],
    ['non-JSON tool schema', () => ({ ...validSpec(), tools: [{ name: 'broken', schema: { limit: Number.NaN } }] })],
  ])('rejects %s with env_invalid', (_name, makeCandidate) => {
    expect(errorCodeOf(() => validateEnvpackSpec(makeCandidate()))).toBe('env_invalid')
  })

  it('accepts empty optional layer, skill, self-check, and tool lists', () => {
    const spec: EnvironmentSpec = {
      ...validSpec(), dependencies: [], toolchainCache: [], mcp: [], skills: [], selfCheck: [], tools: [],
    }
    expect(validateEnvpackSpec(spec)).toEqual(spec)
  })
})

describe('prompt, skill, and tool budgets', () => {
  it('allows exactly ten L0 lines including a terminating newline and rejects eleven', () => {
    const ten = Array.from({ length: 10 }, (_, index) => `trigger ${index}`).join('\r\n')
    expect(envpackLineCount(`${ten}\n`)).toBe(10)
    expect(() => validateEnvpackSpec({ ...validSpec(), prompts: { ...validSpec().prompts, l0: `${ten}\n` } })).not.toThrow()
    const eleven = Array.from({ length: 11 }, (_, index) => `trigger ${index}`).join('\n')
    expect(errorCodeOf(() => validateEnvpackSpec({
      ...validSpec(), prompts: { ...validSpec().prompts, l0: eleven },
    }))).toBe('prompt_budget_exceeded')
  })

  it('allows exactly 150 L1 tokens and rejects 151', () => {
    expect(() => validateEnvpackSpec({
      ...validSpec(), prompts: { ...validSpec().prompts, l1: 'x'.repeat(150) },
    })).not.toThrow()
    expect(errorCodeOf(() => validateEnvpackSpec({
      ...validSpec(), prompts: { ...validSpec().prompts, l1: 'x'.repeat(151) },
    }))).toBe('prompt_budget_exceeded')
  })

  it('applies the inclusive 30–60 L2 index range per skill and counts Unicode characters', () => {
    for (const size of [30, 60]) {
      expect(() => validateEnvpackSpec({
        ...validSpec(), skills: [{ name: 'schema-check', index: 'x'.repeat(size), body: 'body' }],
      })).not.toThrow()
    }
    expect(() => validateEnvpackSpec({
      ...validSpec(), skills: [{ name: 'schema-check', index: '😀'.repeat(30), body: 'body' }],
    })).not.toThrow()
    for (const size of [29, 61]) {
      expect(errorCodeOf(() => validateEnvpackSpec({
        ...validSpec(), skills: [{ name: 'schema-check', index: 'x'.repeat(size), body: 'body' }],
      }))).toBe('prompt_budget_exceeded')
    }
  })

  it('does not charge the on-demand L3 skill body against resident budgets', () => {
    const spec = validSpec()
    const hugeBody = { ...spec, skills: [{ ...spec.skills[0] as EnvpackSkill, body: 'x'.repeat(10_000) }] }
    expect(() => validateEnvpackSpec(hugeBody)).not.toThrow()
  })

  it('rejects duplicate skill names with skill_conflict even across different indexes and bodies', () => {
    const spec = validSpec()
    const duplicate = {
      ...spec,
      skills: [
        { name: 'schema-check', index: 'a'.repeat(30), body: 'first' },
        { name: 'schema-check', index: 'b'.repeat(45), body: 'second' },
      ],
    }
    expect(errorCodeOf(() => validateEnvpackSpec(duplicate))).toBe('skill_conflict')
  })

  it('allows 16 exposed tools and rejects 17', () => {
    const spec = validSpec()
    expect(validateEnvpackSpec({ ...spec, tools: numberedTools(16) }).tools).toHaveLength(16)
    expect(errorCodeOf(() => validateEnvpackSpec({ ...spec, tools: numberedTools(17) }))).toBe('prompt_budget_exceeded')
  })

  it('enforces the exact summed tool schema token limit', () => {
    const spec = validSpec()
    const atLimit = [{ name: 'budget_tool', schema: schemaWithTokens(ENVPACK_MAX_TOOL_SCHEMA_TOKENS) }]
    expect(envpackEstimateTokens(canonicalEnvpackJson(atLimit[0]?.schema))).toBe(2048)
    expect(() => validateEnvpackSpec({ ...spec, tools: atLimit })).not.toThrow()
    const over = [{ name: 'budget_tool', schema: schemaWithTokens(ENVPACK_MAX_TOOL_SCHEMA_TOKENS + 1) }]
    expect(errorCodeOf(() => validateEnvpackSpec({ ...spec, tools: over }))).toBe('prompt_budget_exceeded')
    const split = [
      { name: 'first_tool', schema: schemaWithTokens(1200) },
      { name: 'second_tool', schema: schemaWithTokens(1200) },
    ]
    expect(errorCodeOf(() => validateEnvpackSpec({ ...spec, tools: split }))).toBe('prompt_budget_exceeded')
  })
})

describe('canonical JSON and digests', () => {
  it('sorts object keys recursively, removes whitespace, and preserves strings and array order', () => {
    const value = { z: true, a: [{ c: 2, b: 1 }, 3], n: -0, s: 'a b' }
    expect(canonicalEnvpackJson(value)).toBe('{"a":[{"b":1,"c":2},3],"n":0,"s":"a b","z":true}')
    expect(canonicalEnvpackJson({ a: [1, 2] })).toBe(canonicalEnvpackJson({ a: [1, 2] }))
    expect(canonicalEnvpackJson({ a: [1, 2] })).not.toBe(canonicalEnvpackJson({ a: [2, 1] }))
    const shared = { value: 1 }
    expect(canonicalEnvpackJson({ left: shared, right: shared })).toBe('{"left":{"value":1},"right":{"value":1}}')
  })

  it('computes SHA-256 over UTF-8 canonical JSON as 64 lowercase hex characters', () => {
    const value = validSpec()
    const expected = createHash('sha256').update(canonicalEnvpackJson(value), 'utf8').digest('hex')
    expect(envpackDigest(value)).toBe(expected)
    expect(envpackDigest(value)).toMatch(/^[0-9a-f]{64}$/u)
    expect(envpackDigest({ b: 1, a: 2 })).toBe('d3626ac30a87e6f7a6428233b3c68299976865fa5508e4267c5415c76af7a772')
    expect(envpackDigest({ label: '环境' })).toBe(createHash('sha256').update('{"label":"环境"}', 'utf8').digest('hex'))
  })

  it('gives one digest for the same manifest with top-level and nested fields in arbitrary order', () => {
    const forward = validSpec()
    const reversed = reverseObjectKeys(forward)
    expect(Object.keys(reversed as object)[0]).toBe('tools')
    expect(JSON.stringify(reversed)).not.toBe(JSON.stringify(forward))
    expect(canonicalEnvpackJson(reversed)).toBe(canonicalEnvpackJson(forward))
    expect(envpackDigest(reversed)).toBe(envpackDigest(forward))
    expect(envpackDigest(validateEnvpackSpec(reversed))).toBe(envpackDigest(validateEnvpackSpec(forward)))
    const reordered = {
      tools: forward.tools.map(tool => ({ schema: { required: tool.schema['required'], properties: { path: { type: 'string' } }, type: 'object' }, name: tool.name })),
      selfCheck: forward.selfCheck.map(check => ({ script: check.script, name: check.name })),
      prompts: { l1: forward.prompts.l1, l0: forward.prompts.l0 },
      skills: forward.skills.map(skill => ({ body: skill.body, index: skill.index, name: skill.name })),
      mcp: forward.mcp.map(ref => ({ digest: ref.digest, version: ref.version, id: ref.id })),
      toolchainCache: forward.toolchainCache.map(ref => ({ version: ref.version, id: ref.id, digest: ref.digest })),
      dependencies: forward.dependencies.map(ref => ({ id: ref.id, digest: ref.digest, version: ref.version })),
      base: { version: forward.base.version, digest: forward.base.digest, id: forward.base.id },
      version: forward.version,
      id: forward.id,
    }
    expect(envpackDigest(reordered)).toBe(envpackDigest(forward))
  })

  it('changes the digest when a value changes, while array order is significant', () => {
    const spec = validSpec()
    expect(envpackDigest({ ...spec, version: '1.2.4' })).not.toBe(envpackDigest(spec))
    expect(envpackDigest({ list: [1, 2] })).not.toBe(envpackDigest({ list: [2, 1] }))
  })

  it.each([
    ['NaN', { value: Number.NaN }],
    ['Infinity', { value: Number.POSITIVE_INFINITY }],
    ['undefined', { value: undefined }],
    ['bigint', { value: 1n }],
    ['function', { value: () => undefined }],
    ['symbol', { value: Symbol('x') }],
    ['Date', new Date(0)],
    ['Map', new Map()],
    ['class instance', new (class Fixture { value = 1 })()],
  ])('rejects non-JSON value %s for digest input', (_name, value) => {
    expect(() => canonicalEnvpackJson(value)).toThrow(TypeError)
    expect(() => envpackDigest(value)).toThrow(TypeError)
  })

  it('rejects cyclic structures and sparse arrays', () => {
    const cyclic: Record<string, unknown> = {}
    cyclic['self'] = cyclic
    expect(() => canonicalEnvpackJson(cyclic)).toThrow(/cyclic/u)
    const sparse: unknown[] = []
    sparse.length = 1
    expect(() => canonicalEnvpackJson(sparse)).toThrow(/sparse/u)
  })
})

describe('parsing and serialization round trips', () => {
  it('round-trips env.yaml with deterministic canonical output and trailing newline', () => {
    const spec = validSpec()
    const text = serializeEnvpackSpec(spec)
    expect(text.endsWith('\n')).toBe(true)
    expect(text.endsWith('\n\n')).toBe(false)
    expect(text).toBe(`${canonicalEnvpackJson(spec)}\n`)
    expect(text).not.toContain('\n  ')
    const parsed = parseEnvpackSpec(text)
    expect(parsed).toEqual(spec)
    expect(serializeEnvpackSpec(parsed)).toBe(text)
    expect(parseEnvpackSpec(JSON.stringify(spec, null, 2))).toEqual(spec)
  })

  it('serializes reordered fields identically and rejects malformed or non-JSON YAML text', () => {
    const forward = validSpec()
    const reversed = validateEnvpackSpec(reverseObjectKeys(forward))
    expect(serializeEnvpackSpec(reversed)).toBe(serializeEnvpackSpec(forward))
    expect(errorCodeOf(() => parseEnvpackSpec('{'))).toBe('env_invalid')
    expect(errorCodeOf(() => parseEnvpackSpec('id: envpack-demo\nversion: 1.2.3\n'))).toBe('env_invalid')
    expect(errorCodeOf(() => parseEnvpackSpec('{"id":"envpack-demo"}'))).toBe('env_invalid')
  })

  it('preserves validation failures through parsing', () => {
    const malformed = { ...validSpec(), prompts: { ...validSpec().prompts, l1: 'x'.repeat(151) } }
    expect(errorCodeOf(() => parseEnvpackSpec(JSON.stringify(malformed)))).toBe('prompt_budget_exceeded')
  })

  it('round-trips env.lock and verifies its optional specification', () => {
    const spec = validSpec()
    const lock = validLock(spec)
    expect(validateEnvpackLock(lock, spec)).toEqual(lock)
    expect(validateEnvpackLock(lock)).toEqual(lock)
    expect(envpackDigest(spec)).toBe(lock.digest)
    const text = serializeEnvpackLock(lock, spec)
    expect(text).toBe(`${canonicalEnvpackJson(lock)}\n`)
    expect(parseEnvpackLock(text, spec)).toEqual(lock)
    expect(serializeEnvpackLock(parseEnvpackLock(text), spec)).toBe(text)
    expect(parseEnvpackLock(JSON.stringify(lock, null, 2))).toEqual(lock)
    expect(errorCodeOf(() => parseEnvpackLock('{'))).toBe('env_invalid')
  })
})

describe('EnvLock verification', () => {
  it('rejects every non-ready state with env_not_ready', () => {
    for (const state of ['building', 'failed'] as const) {
      const lock = { ...validLock(), state }
      expect(errorCodeOf(() => validateEnvpackLock(lock))).toBe('env_not_ready')
      expect(errorCodeOf(() => validateEnvpackLock(lock, validSpec()))).toBe('env_not_ready')
    }
  })

  it('rejects a mismatched content digest with digest_mismatch', () => {
    const spec = validSpec()
    const lock = validLock(spec)
    expect(errorCodeOf(() => validateEnvpackLock({ ...lock, digest: OTHER_DIGEST }, spec))).toBe('digest_mismatch')
    expect(errorCodeOf(() => validateEnvpackLock(lock, { ...spec, version: '1.2.4' }))).toBe('env_invalid')
    expect(errorCodeOf(() => validateEnvpackLock(lock, { ...spec, id: 'envpack-other' }))).toBe('env_invalid')
    expect(errorCodeOf(() => validateEnvpackLock(lock, {
      ...spec, prompts: { ...spec.prompts, l1: 'modified after locking' },
    }))).toBe('digest_mismatch')
  })

  it('rejects invalid states, lifecycle values, zones, and digest formats with env_invalid', () => {
    const lock = validLock()
    expect(errorCodeOf(() => validateEnvpackLock({ ...lock, state: 'draft' }))).toBe('env_invalid')
    expect(errorCodeOf(() => validateEnvpackLock({ ...lock, lifecycle: 'retired' }))).toBe('env_invalid')
    expect(errorCodeOf(() => validateEnvpackLock({ ...lock, zone: 'workspace' }))).toBe('env_invalid')
    expect(errorCodeOf(() => validateEnvpackLock({ ...lock, digest: 'not-a-digest' }))).toBe('env_invalid')
    expect(errorCodeOf(() => validateEnvpackLock({ ...lock, digest: 'A'.repeat(64) }))).toBe('env_invalid')
  })

  it('keeps deprecated ready versions readable while rejecting unknown fields', () => {
    const spec = validSpec()
    const lock = { ...validLock(spec), lifecycle: 'deprecated' as const }
    expect(validateEnvpackLock(lock, spec)).toEqual(lock)
    expect(errorCodeOf(() => validateEnvpackLock({ ...lock, retag: true }))).toBe('env_invalid')
  })
})
