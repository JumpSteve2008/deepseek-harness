---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-12-20-envpack-session-facts

English | [中文](2026-12-20-envpack-session-facts.zh.md)

## Summary

Adds four required log-only Session events for envpack environment attachment, readiness, per-turn version observation, and workspace binding.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

```yaml persistence-change
schemaVersion: 1
id: 2026-12-20-envpack-session-facts
baseline: false
changes:
  - root: "event:env/attached"
    previous: null
    after: "5c0c2d5f6ae4c05c2fa8ccdb1ef775f603d4cc60d963fdffd42c272134713a9f"
    decision: same-version
  - root: "event:env/ready"
    previous: null
    after: "64bfe1ee2f4d5b913dd5630b6a7883f4308c97c0b046636d3a2c500d42436e1a"
    decision: same-version
  - root: "event:env/version"
    previous: null
    after: "ed7c572d554488a038c3d4db40e1be4dacc66a92377fe1a0338a8353989c4f4f"
    decision: same-version
  - root: "event:workspace/bound"
    previous: null
    after: "4327b58f4b9c40c23557b93fa0a3228f9a9f2a13599a8b3d60c4ffa27f8a1af9"
    decision: same-version
```

<a id="compatibility"></a>
## Compatibility

Existing V4 logs without these events remain readable and materialize null env/workspace bindings; derived messages are unchanged. Older readers refuse the unknown required events before execution instead of skipping them. New readers reject historical unknown-ignorable records that reused these names. No existing event, SessionHeader, event envelope, or format version changes.

<a id="verification"></a>
## Verification

17 new focused tests passed across event admission, SessionData binding and fork construction, real JSONL round-trip and ctx.agents.create fork, and projection folding. The existing Session, SessionData, SessionStore, fork and derived-cache regression suites also passed. No migration is required for this ordinary same-version event addition.

<a id="dev-note"></a>
## Dev Note

None.
