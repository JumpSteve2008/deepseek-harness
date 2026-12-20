# Agent Note: envpack 环境与工作区绑定是 Session 事实

Status: implemented

[English](2026-12-20-envpack-environment-workspace-session-facts.md) | 中文

## 问题

envpack 环境固定一轮可以使用的工具链、技能、工具和离线 doctor 结果，工作区则命名绑定到该环境的可写写时复制存储。若这些事实只留在环境插件内，模型可见输入就依赖存活的进程状态而不是 Session 日志，重启、回放和 fork 可能对某一轮读取了哪个版本给出不同答案。若把它们放进 `SessionHeader`，又会令不可变的创建元数据承载可变的就绪状态和逐轮观察，并改变已发布的 V4 头 schema。

## 决策

仅追加的 Session 日志拥有四个必需的纯日志事件。`env/attached` 固定环境引用、只读挂载点与 epoch 毫秒的附着时间；`env/ready` 记录某个 digest 的 doctor 结果和检查时间；`env/version` 记录某一轮读取的环境标识与 digest；`workspace/bound` 固定工作区标识、完整父环境引用以及 fork 可选的父工作区。它们的载荷类型消费 [envpack 规范](../../../../packages/env/spec/README.zh.md) 的 `EnvpackEnvironmentRef` 与 `WorkspaceRef`，不重新定义标识或 digest。

[Session 数据](../../../../packages/core/session-data/README.zh.md)从这些已提交事件派生可选的 `env`、`workspace` 字段。附着前、重新打开旧日志时，以及每个看到字段缺失或为 null 的消费者，都保持 envpack 出现前的 Session 行为。事件永不改写另一条事件：重新附着追加新事实，就绪状态针对具体 digest，可选 [envpack 投影包](../../../../packages/env/projection/README.zh.md)中的环境状态投影暴露当前 `{ id, version, digest, ready } | null`。

按[持久化兼容性规则](../../../../docs/persistence-changes/README.zh.md#compatibility-rules)，新增这些普通事件类型保持 Session 格式版本 4。它们是必需的，而不是 `ignorable: true`：旧读取器在执行前拒绝不熟悉的日志，新读取器拒绝仅复用这些名称的历史未知可忽略记录。任何已提交代际路径都不会被重命名、替换或删除。

fork 通过继承的事件前缀继承父的环境与工作区绑定。切割点早于原绑定事件的子会话会得到其携带绑定所需的缺失环境附着事件，然后记录自己的 `workspace/bound`，其中工作区标识继承自父，`forkedFrom` 指向父工作区。子会话不复制父的运行缓存、挂载进程或可变工作区内容；绑定事实是日志记录，不是被复制的状态。

## 考虑过的替代方案

**插件私有状态。** 环境运行时里的映射可以避免新增事件声明，但重启会丢失绑定，回放也无法证明哪个环境 digest 产生了某次模型请求。fork 会继承从未进入自身日志的不透明快照，使导出的日志和冷读取与在线行为悄悄不一致。

**Session meta 或 header 字段。** 创建元数据不可变，并且早于就绪状态与逐轮观察。把变化的值放在那里，要么改写历史，要么给头增加第二条无关生命周期；新增字段还会改变已发布 V4 头 schema 并迫使其升格式代，却对回放毫无帮助。

**可选 ignorable 事件。** 将环境事实标为可忽略会让旧读取器继续运行，但它们可能在缺少影响对话的环境时恢复并呈现错误的模型历史。必需事件使这种拒绝明确可见。通用插件记录同样只是尽力而为，不能作为恢复权威。

**独立 envpack 记录。** 旁路日志会复制 Session 日志已经拥有的顺序与持久性规则，且无法原子描述一次模型调用之前有哪些事件。从已提交 Session 事件折叠相同事实，保留一条序列、同一个快照边界，并不改变既有 `deriveMessages()` 路径。

## 影响

四个事件经 JSONL 往返并投影为空模型消息，因此没有 envpack 事件的 Session 保持原有派生历史。旧 V4 夹具以 null 绑定打开。可选投影的状态版本为 1，且因本改动不改应用、不写 envpack 事件，默认不挂载。它处理 `env/version` 时忽略匹配的观察，并在标识或 digest 不一致时清空状态，因为该载荷不固定可用于构造新完整身份的版本；新的附着可恢复状态。

纯 [Session 事件测试](../../../../packages/core/session/tests/envpack-events.spec.ts)、[绑定与 fork 构造测试](../../../../packages/core/session-data/tests/envpack-bindings.spec.ts)、[真实 JSONL 与 agent-loop fork 测试](../../../../packages/core/agent-loop/tests/envpack.spec.ts)和[投影测试](../../../../packages/env/projection/tests/projection.spec.ts)固定事件接纳、旧日志 null 行为、往返相等、fork 谱系和消息派生。不新增相邻 V4 迁移，也不触碰已发布的 V3 到 V4 迁移。
