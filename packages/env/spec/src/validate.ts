/**
 * Closed-schema validation for env.yaml and env.lock. Structural failures are
 * reported before budget or readiness checks, in the field order listed here.
 * @module @deepseek-ai/dsh-envpack-spec/validate
 */

import {
  ENVPACK_L0_MAX_LINES,
  ENVPACK_L1_MAX_TOKENS,
  ENVPACK_L2_MAX_TOKENS,
  ENVPACK_L2_MIN_TOKENS,
  ENVPACK_MAX_EXPOSED_TOOLS,
  ENVPACK_MAX_TOOL_SCHEMA_TOKENS,
  envpackEstimateTokens,
  envpackLineCount,
} from './budgets.ts'
import { canonicalEnvpackJson, envpackDigest } from './canonical.ts'
import { EnvpackSpecError } from './errors.ts'
import type { EnvpackErrorCode } from './errors.ts'
import type {
  CapabilityPackRef,
  EnvLock,
  EnvironmentSpec,
  EnvpackEnvironmentLifecycle,
  EnvpackEnvironmentState,
  EnvpackJsonObject,
  EnvpackPrompts,
  EnvpackSelfCheck,
  EnvpackSkill,
  EnvpackTool,
} from './types.ts'

type UnknownRecord = Readonly<Record<string, unknown>>

const IDENTIFIER = /^[a-z0-9][a-z0-9._-]*$/u
const SHA256_HEX = /^[0-9a-f]{64}$/u
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/u

const ENVIRONMENT_STATES: readonly EnvpackEnvironmentState[] = ['building', 'ready', 'failed']
const ENVIRONMENT_LIFECYCLES: readonly EnvpackEnvironmentLifecycle[] = ['draft', 'published', 'deprecated']
const ENVIRONMENT_SPEC_FIELDS = [
  'id', 'version', 'base', 'dependencies', 'toolchainCache', 'mcp',
  'skills', 'prompts', 'selfCheck', 'tools',
] as const
const ENV_LOCK_FIELDS = ['id', 'version', 'digest', 'state', 'lifecycle', 'zone'] as const
const CAPABILITY_PACK_REF_FIELDS = ['id', 'version', 'digest'] as const

function fail(code: EnvpackErrorCode, path: string, reason: string): never {
  throw new EnvpackSpecError(`envpack: ${path} ${reason}`, code)
}

function invalid(path: string, reason: string): never {
  fail('env_invalid', path, reason)
}

function expectRecord(value: unknown, path: string): UnknownRecord {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) invalid(path, 'must be an object')
  const prototype: unknown = Object.getPrototypeOf(value)
  if (prototype !== Object.prototype && prototype !== null) invalid(path, 'must be a plain object')
  return value as UnknownRecord
}

function expectFields(record: UnknownRecord, path: string, fields: readonly string[]): void {
  for (const field of fields) {
    if (!Object.hasOwn(record, field)) invalid(`${path}.${field}`, 'is required')
  }
  for (const field of Object.keys(record).sort()) {
    if (!fields.includes(field)) invalid(`${path}.${field}`, 'is not allowed')
  }
}

function expectArray(value: unknown, path: string): readonly unknown[] {
  if (!Array.isArray(value)) invalid(path, 'must be an array')
  return value
}

function expectText(value: unknown, path: string): string {
  if (typeof value !== 'string') invalid(path, 'must be a string')
  if (value.trim().length === 0) invalid(path, 'must not be empty')
  return value
}

function expectIdentifier(value: unknown, path: string): string {
  const text = expectText(value, path)
  if (!IDENTIFIER.test(text)) invalid(path, 'must be a lowercase identifier matching [a-z0-9][a-z0-9._-]*')
  return text
}

function expectVersion(value: unknown, path: string): string {
  const text = expectText(value, path)
  if (!SEMVER.test(text)) invalid(path, 'must be an exact semantic version, not a range or tag')
  return text
}

function expectDigest(value: unknown, path: string): string {
  const text = expectText(value, path)
  if (!SHA256_HEX.test(text)) invalid(path, 'must be 64 lowercase hexadecimal SHA-256 characters')
  return text
}

function expectEnum<T extends string>(value: unknown, path: string, allowed: readonly T[]): T {
  const found = allowed.find(item => item === value)
  if (found === undefined) invalid(path, `must be one of: ${allowed.join(', ')}`)
  return found
}

function expectCapabilityPackRef(value: unknown, path: string): CapabilityPackRef {
  const record = expectRecord(value, path)
  expectFields(record, path, CAPABILITY_PACK_REF_FIELDS)
  return {
    id: expectIdentifier(record['id'], `${path}.id`),
    version: expectVersion(record['version'], `${path}.version`),
    digest: expectDigest(record['digest'], `${path}.digest`),
  }
}

function expectCapabilityPackRefs(value: unknown, path: string): CapabilityPackRef[] {
  return expectArray(value, path).map((item, index) => expectCapabilityPackRef(item, `${path}[${index}]`))
}

function expectPrompts(value: unknown, path: string): EnvpackPrompts {
  const record = expectRecord(value, path)
  expectFields(record, path, ['l0', 'l1'])
  const l0 = expectText(record['l0'], `${path}.l0`)
  const lines = envpackLineCount(l0)
  if (lines > ENVPACK_L0_MAX_LINES) {
    fail('prompt_budget_exceeded', `${path}.l0`, `has ${lines} lines; maximum is ${ENVPACK_L0_MAX_LINES}`)
  }
  const l1 = expectText(record['l1'], `${path}.l1`)
  const tokens = envpackEstimateTokens(l1)
  if (tokens > ENVPACK_L1_MAX_TOKENS) {
    fail('prompt_budget_exceeded', `${path}.l1`, `estimates ${tokens} tokens; maximum is ${ENVPACK_L1_MAX_TOKENS}`)
  }
  return { l0, l1 }
}

function expectSkills(value: unknown, path: string): EnvpackSkill[] {
  const entries = expectArray(value, path)
  const skills: EnvpackSkill[] = []
  for (const [index, entry] of entries.entries()) {
    const entryPath = `${path}[${index}]`
    const record = expectRecord(entry, entryPath)
    expectFields(record, entryPath, ['name', 'index', 'body'])
    skills.push({
      name: expectIdentifier(record['name'], `${entryPath}.name`),
      index: expectText(record['index'], `${entryPath}.index`),
      body: expectText(record['body'], `${entryPath}.body`),
    })
  }

  const names = new Set<string>()
  for (const [index, skill] of skills.entries()) {
    if (names.has(skill.name)) {
      throw new EnvpackSpecError(`envpack: ${path}[${index}].name duplicates skill "${skill.name}"`, 'skill_conflict')
    }
    names.add(skill.name)
  }

  for (const [index, skill] of skills.entries()) {
    const tokens = envpackEstimateTokens(skill.index)
    if (tokens < ENVPACK_L2_MIN_TOKENS) {
      fail('prompt_budget_exceeded', `${path}[${index}].index`, `estimates ${tokens} tokens; minimum is ${ENVPACK_L2_MIN_TOKENS}`)
    }
    if (tokens > ENVPACK_L2_MAX_TOKENS) {
      fail('prompt_budget_exceeded', `${path}[${index}].index`, `estimates ${tokens} tokens; maximum is ${ENVPACK_L2_MAX_TOKENS}`)
    }
  }
  return skills
}

function expectSelfChecks(value: unknown, path: string): EnvpackSelfCheck[] {
  return expectArray(value, path).map((entry, index) => {
    const entryPath = `${path}[${index}]`
    const record = expectRecord(entry, entryPath)
    expectFields(record, entryPath, ['name', 'script'])
    return {
      name: expectIdentifier(record['name'], `${entryPath}.name`),
      script: expectText(record['script'], `${entryPath}.script`),
    }
  })
}

function expectTools(value: unknown, path: string): EnvpackTool[] {
  const entries = expectArray(value, path)
  const tools: EnvpackTool[] = []
  const schemaTokens: number[] = []
  const names = new Set<string>()
  for (const [index, entry] of entries.entries()) {
    const entryPath = `${path}[${index}]`
    const record = expectRecord(entry, entryPath)
    expectFields(record, entryPath, ['name', 'schema'])
    const name = expectIdentifier(record['name'], `${entryPath}.name`)
    const schema = expectRecord(record['schema'], `${entryPath}.schema`)
    let schemaText: string
    try {
      schemaText = canonicalEnvpackJson(schema)
    } catch (error) {
      if (error instanceof TypeError) invalid(`${entryPath}.schema`, 'must contain only JSON values')
      throw error
    }
    if (names.has(name)) invalid(`${entryPath}.name`, `duplicates tool "${name}"`)
    names.add(name)
    tools.push({ name, schema: schema as EnvpackJsonObject })
    schemaTokens.push(envpackEstimateTokens(schemaText))
  }

  if (tools.length > ENVPACK_MAX_EXPOSED_TOOLS) {
    fail('prompt_budget_exceeded', path, `exposes ${tools.length} tools; maximum is ${ENVPACK_MAX_EXPOSED_TOOLS}`)
  }
  let total = 0
  for (const [index, tokens] of schemaTokens.entries()) {
    total += tokens
    if (total > ENVPACK_MAX_TOOL_SCHEMA_TOKENS) {
      fail(
        'prompt_budget_exceeded',
        `${path}[${index}].schema`,
        `brings total schema estimate to ${total} tokens; maximum is ${ENVPACK_MAX_TOOL_SCHEMA_TOKENS}`,
      )
    }
  }
  return tools
}

/**
 * Validate an env.yaml value against the closed envpack schema and all prompt
 * and tool-surface budgets. Validation never mutates its input.
 * @param value - parsed env.yaml value, usually from parseEnvpackSpec or JSON.parse.
 * @returns the validated environment specification.
 * @throws {EnvpackSpecError} code `env_invalid` for missing, unknown, or invalid fields;
 *   `skill_conflict` for duplicate skill names; `prompt_budget_exceeded` for any budget violation.
 */
export function validateEnvpackSpec(value: unknown): EnvironmentSpec {
  const record = expectRecord(value, '$')
  expectFields(record, '$', ENVIRONMENT_SPEC_FIELDS)
  const id = expectIdentifier(record['id'], '$.id')
  const version = expectVersion(record['version'], '$.version')
  const base = expectCapabilityPackRef(record['base'], '$.base')
  const dependencies = expectCapabilityPackRefs(record['dependencies'], '$.dependencies')
  const toolchainCache = expectCapabilityPackRefs(record['toolchainCache'], '$.toolchainCache')
  const mcp = expectCapabilityPackRefs(record['mcp'], '$.mcp')
  const skills = expectSkills(record['skills'], '$.skills')
  const prompts = expectPrompts(record['prompts'], '$.prompts')
  const selfCheck = expectSelfChecks(record['selfCheck'], '$.selfCheck')
  const tools = expectTools(record['tools'], '$.tools')
  return { id, version, base, dependencies, toolchainCache, mcp, skills, prompts, selfCheck, tools }
}

/**
 * Validate an env.lock value and, when given its specification, its identity
 * and content digest. A lock is usable only in the `ready` state; digest
 * verification hashes the validated specification's canonical JSON.
 * @param value - parsed env.lock value.
 * @param spec - optional env.yaml specification that the lock must fix.
 * @returns the validated lock with a closed set of properties.
 * @throws {EnvpackSpecError} code `env_invalid` for malformed fields, `env_not_ready` for any
 *   state other than `ready`, or `digest_mismatch` when the specification hashes differently.
 */
export function validateEnvpackLock(value: unknown, spec?: EnvironmentSpec): EnvLock {
  const record = expectRecord(value, '$')
  expectFields(record, '$', ENV_LOCK_FIELDS)
  const id = expectIdentifier(record['id'], '$.id')
  const version = expectVersion(record['version'], '$.version')
  const digest = expectDigest(record['digest'], '$.digest')
  const state = expectEnum(record['state'], '$.state', ENVIRONMENT_STATES)
  const lifecycle = expectEnum(record['lifecycle'], '$.lifecycle', ENVIRONMENT_LIFECYCLES)
  const zone = expectEnum(record['zone'], '$.zone', ['env'] as const)

  if (state !== 'ready') {
    throw new EnvpackSpecError(`envpack: environment ${id}@${version} is not ready (state: ${state})`, 'env_not_ready')
  }
  if (spec !== undefined) {
    const validated = validateEnvpackSpec(spec)
    if (id !== validated.id) invalid('$.id', `must match specification id "${validated.id}"`)
    if (version !== validated.version) invalid('$.version', `must match specification version "${validated.version}"`)
    const expected = envpackDigest(validated)
    if (digest !== expected) {
      throw new EnvpackSpecError(
        `envpack: digest mismatch for ${validated.id}@${validated.version}: lock has ${digest}, specification has ${expected}`,
        'digest_mismatch',
      )
    }
  }
  return { id, version, digest, state, lifecycle, zone }
}
