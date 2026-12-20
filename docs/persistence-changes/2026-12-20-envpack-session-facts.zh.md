---
description: "记录持久化类型更改及其兼容性确认。"
kind: persistence-change
---

# 2026-12-20-envpack-session-facts

[English](2026-12-20-envpack-session-facts.md) | 中文

## 概述

新增四个必需的纯日志 Session 事件，记录 envpack 环境附着、就绪、逐轮版本观察与工作区绑定。

## 目录

- [声明](#declaration)
- [兼容性](#compatibility)
- [验证](#verification)
- [开发备注](#dev-note)

<a id="declaration"></a>
## 声明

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
## 兼容性

缺少这些事件的既有 V4 日志仍可读取，并得到 null 的 env/workspace 绑定，派生消息不变。旧读取器在执行前拒绝未知的必需事件，而不是跳过它们。新读取器拒绝复用了这些名称的历史未知可忽略记录。既有事件、SessionHeader、事件信封与格式版本均不改变。

<a id="verification"></a>
## 验证

新增的 17 个聚焦测试通过，覆盖事件接纳、SessionData 绑定与 fork 构造、真实 JSONL 往返与 ctx.agents.create fork，以及投影折叠。既有 Session、SessionData、SessionStore、fork 与派生缓存回归套件也通过。本次普通同版本事件新增不需要迁移。

<a id="dev-note"></a>
## 开发备注

无。
