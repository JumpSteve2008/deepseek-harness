/** Fixed prompt and tool-surface budgets, estimated by characters. */

/** Maximum resident L0 routing-table lines, inclusive. */
export const ENVPACK_L0_MAX_LINES = 10

/** Maximum resident L1 environment-contract tokens, inclusive. */
export const ENVPACK_L1_MAX_TOKENS = 150

/** Minimum L2 skill-index tokens per skill, inclusive. */
export const ENVPACK_L2_MIN_TOKENS = 30

/** Maximum L2 skill-index tokens per skill, inclusive. */
export const ENVPACK_L2_MAX_TOKENS = 60

/** Maximum tools exposed by one environment, inclusive. Provisional value. */
export const ENVPACK_MAX_EXPOSED_TOOLS = 16

/** Maximum summed tool-schema tokens per environment, inclusive. Provisional value. */
export const ENVPACK_MAX_TOOL_SCHEMA_TOKENS = 2048

/**
 * Estimate tokens from Unicode characters. 字符数估算，不引入 tokenizer 依赖。
 * Surrogate pairs count as one character; combining marks count separately.
 * @param text - text whose Unicode code points are counted.
 * @returns number of Unicode code points in `text`.
 */
export function envpackEstimateTokens(text: string): number {
  return Array.from(text).length
}

/**
 * Count logical lines after normalizing CRLF and CR endings. A single trailing
 * newline terminates the last line and does not add an empty line; empty text
 * has zero lines.
 * @param text - text whose LF, CRLF, or CR-separated lines are counted.
 * @returns number of logical lines.
 */
export function envpackLineCount(text: string): number {
  if (text.length === 0) return 0
  const normalized = text.replace(/\r\n?/gu, '\n')
  const body = normalized.endsWith('\n') ? normalized.slice(0, -1) : normalized
  return body.split('\n').length
}
