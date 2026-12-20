/**
 * Parsing and deterministic serialization for env.yaml and env.lock. The
 * supported YAML syntax is the JSON subset of YAML 1.2; no YAML dependency or
 * full YAML parser is included.
 * @module @deepseek-ai/dsh-envpack-spec/serialize
 */

import { canonicalEnvpackJson } from './canonical.ts'
import { EnvpackSpecError } from './errors.ts'
import { validateEnvpackLock, validateEnvpackSpec } from './validate.ts'
import type { EnvLock, EnvironmentSpec } from './types.ts'

function parseJsonText(text: string, fileName: 'env.yaml' | 'env.lock'): unknown {
  try {
    const value: unknown = JSON.parse(text)
    return value
  } catch (_invalidJson) {
    throw new EnvpackSpecError(
      `envpack: ${fileName} must be JSON text in the supported YAML 1.2 JSON subset`,
      'env_invalid',
    )
  }
}

/**
 * Parse and validate env.yaml as JSON-compatible YAML.
 * @param text - complete env.yaml text using the JSON subset of YAML 1.2.
 * @returns the validated environment specification.
 * @throws {EnvpackSpecError} code `env_invalid` for syntax, JSON shape, or schema errors, or
 *   the budget and conflict codes raised by {@link validateEnvpackSpec}.
 */
export function parseEnvpackSpec(text: string): EnvironmentSpec {
  return validateEnvpackSpec(parseJsonText(text, 'env.yaml'))
}

/**
 * Parse and validate env.lock as JSON-compatible YAML.
 * @param text - complete env.lock text using the JSON subset of YAML 1.2.
 * @param spec - optional specification whose identity and digest the lock must match.
 * @returns the validated environment lock.
 * @throws {EnvpackSpecError} the codes raised by {@link validateEnvpackLock}, or `env_invalid` for syntax errors.
 */
export function parseEnvpackLock(text: string, spec?: EnvironmentSpec): EnvLock {
  return validateEnvpackLock(parseJsonText(text, 'env.lock'), spec)
}

/**
 * Validate and serialize env.yaml as canonical compact JSON, which is valid
 * YAML 1.2, with one trailing newline. Object field order in the input never
 * changes the output; array order and string contents are preserved.
 * @param spec - environment specification to validate and serialize.
 * @returns canonical env.yaml text.
 * @throws {EnvpackSpecError} the codes raised by {@link validateEnvpackSpec}.
 */
export function serializeEnvpackSpec(spec: EnvironmentSpec): string {
  return `${canonicalEnvpackJson(validateEnvpackSpec(spec))}\n`
}

/**
 * Validate and serialize env.lock as canonical compact JSON, which is valid
 * YAML 1.2, with one trailing newline.
 * @param lock - environment lock to validate and serialize.
 * @param spec - optional specification whose identity and digest the lock must match.
 * @returns canonical env.lock text.
 * @throws {EnvpackSpecError} the codes raised by {@link validateEnvpackLock}.
 */
export function serializeEnvpackLock(lock: EnvLock, spec?: EnvironmentSpec): string {
  return `${canonicalEnvpackJson(validateEnvpackLock(lock, spec))}\n`
}
