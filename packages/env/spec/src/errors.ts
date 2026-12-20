/** Typed errors and stable rejection codes for envpack specifications. */

/**
 * Named envpack rejection codes. `env_invalid` covers malformed or unknown
 * fields; `env_not_ready` rejects non-runnable environments; `digest_mismatch`
 * rejects a lock that does not fix its specification; `skill_conflict` rejects
 * duplicate skill names; `prompt_budget_exceeded` rejects every prompt and
 * tool-surface budget violation, including an L2 index below its minimum.
 */
export type EnvpackErrorCode =
  | 'env_invalid'
  | 'env_not_ready'
  | 'digest_mismatch'
  | 'skill_conflict'
  | 'prompt_budget_exceeded'

/** Every named error code in stable declaration order. */
export const ENVPACK_ERROR_CODES = [
  'env_invalid',
  'env_not_ready',
  'digest_mismatch',
  'skill_conflict',
  'prompt_budget_exceeded',
] as const satisfies readonly EnvpackErrorCode[]

/** Typed error thrown by envpack validation, parsing, and lock verification. */
export class EnvpackSpecError extends Error {
  constructor(message: string, public readonly code: EnvpackErrorCode) {
    super(message)
    this.name = 'EnvpackSpecError'
  }
}
