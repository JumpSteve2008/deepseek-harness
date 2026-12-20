# @deepseek-ai/dsh-envpack-projection

English | [中文](README.zh.md)

Optional Session projection plugin for envpack. When mounted in a composition that provides `sessionProjections`, it folds `env/attached`, `env/ready`, and `env/version` into the `envState` key as `{ id, version, digest, ready } | null`; legacy Sessions without those events produce `null`.

- `env/attached` establishes the complete environment identity and resets `ready` to false.
- `env/ready` sets `ready` to true only when its digest matches the current attachment. Late or mismatched readiness is ignored.
- `env/version` leaves state unchanged when its environment id and digest match the attachment. A mismatch clears the projection to null because the event has no `version` with which to construct a new complete identity; another `env/attached` is required to recover.
- Every other event returns the same state reference. State is plain JSON with `stateVersion: 1`, so the projection cache can persist and replay it.

The plugin injects no prompt text, does not change `deriveMessages()`, and is not mounted automatically by any default profile. A composition loads it explicitly. It only reads Session facts; it does not write `env/*` events or verify environment artifacts.
