/**
 * envpack specification model, budgets, deterministic digests, validation, and
 * JSON-subset YAML serialization for immutable environment artifacts.
 * @module @deepseek-ai/dsh-envpack-spec
 */

export {
  ENVPACK_L0_MAX_LINES,
  ENVPACK_L1_MAX_TOKENS,
  ENVPACK_L2_MAX_TOKENS,
  ENVPACK_L2_MIN_TOKENS,
  ENVPACK_MAX_EXPOSED_TOOLS,
  ENVPACK_MAX_TOOL_SCHEMA_TOKENS,
  envpackEstimateTokens,
  envpackLineCount,
} from './budgets.ts'
export { canonicalEnvpackJson, envpackDigest } from './canonical.ts'
export { ENVPACK_ERROR_CODES, EnvpackSpecError } from './errors.ts'
export type { EnvpackErrorCode } from './errors.ts'
export { parseEnvpackLock, parseEnvpackSpec, serializeEnvpackLock, serializeEnvpackSpec } from './serialize.ts'
export type {
  CapabilityPackRef,
  EnvLock,
  EnvironmentSpec,
  EnvpackConversationRef,
  EnvpackEnvironmentLifecycle,
  EnvpackEnvironmentRef,
  EnvpackEnvironmentState,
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
} from './types.ts'
export { validateEnvpackLock, validateEnvpackSpec } from './validate.ts'
