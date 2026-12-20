/**
 * Canonical JSON and SHA-256 content digests for envpack manifests.
 * @module @deepseek-ai/dsh-envpack-spec/canonical
 */

import { createHash } from 'node:crypto'

function encodeScalar(value: string | number | boolean): string {
  const encoded = JSON.stringify(value)
  if (encoded === undefined) throw new TypeError('envpack canonical JSON cannot encode this scalar')
  return encoded
}

function canonicalize(value: unknown, ancestors: WeakSet<object>): string {
  if (value === null) return 'null'
  if (typeof value === 'string' || typeof value === 'boolean') return encodeScalar(value)
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('envpack canonical JSON supports only finite numbers')
    return encodeScalar(value)
  }
  if (typeof value !== 'object') throw new TypeError(`envpack canonical JSON does not support ${typeof value}`)
  if (ancestors.has(value)) throw new TypeError('envpack canonical JSON does not support cyclic objects')

  ancestors.add(value)
  try {
    if (Array.isArray(value)) {
      const items: string[] = []
      for (let index = 0; index < value.length; index++) {
        if (!Object.hasOwn(value, index)) throw new TypeError('envpack canonical JSON does not support sparse arrays')
        items.push(canonicalize(value[index], ancestors))
      }
      return `[${items.join(',')}]`
    }

    const prototype: unknown = Object.getPrototypeOf(value)
    if (prototype !== Object.prototype && prototype !== null) {
      throw new TypeError('envpack canonical JSON supports only plain objects')
    }
    const record = value as Readonly<Record<string, unknown>>
    const members = Object.keys(record).sort().map(key => `${encodeScalar(key)}:${canonicalize(record[key], ancestors)}`)
    return `{${members.join(',')}}`
  } finally {
    ancestors.delete(value)
  }
}

/**
 * Serialize a JSON value without insignificant whitespace. Object keys are
 * sorted by JavaScript's stable UTF-16 code-unit order at every depth; array
 * order and string contents are preserved. Only finite numbers, plain objects,
 * dense arrays, strings, booleans, and null are admitted.
 * @param value - JSON-compatible value to serialize deterministically.
 * @returns compact canonical JSON text.
 * @throws {TypeError} when the value is not canonical-JSON compatible.
 */
export function canonicalEnvpackJson(value: unknown): string {
  return canonicalize(value, new WeakSet<object>())
}

/**
 * Hash canonical JSON with SHA-256.
 * @param value - JSON-compatible object whose field order must not affect identity.
 * @returns 64 lowercase hexadecimal SHA-256 characters of UTF-8 canonical JSON.
 * @throws {TypeError} when the value is not canonical-JSON compatible.
 */
export function envpackDigest(value: unknown): string {
  return createHash('sha256').update(canonicalEnvpackJson(value), 'utf8').digest('hex')
}
