/**
 * When an alert opens, and when the problem behind it really began. Pure
 * functions with no database or clock, so the API's evaluator and the
 * practice run in the visitor's browser use the same code.
 */
export { DEFAULT_RECENCY_TOLERANCE_MS, evaluateRule, violates, type EvaluationPoint, type EvaluationRule } from "./evaluate-rule";
export { findBreach, type Breach } from "./find-breach";
