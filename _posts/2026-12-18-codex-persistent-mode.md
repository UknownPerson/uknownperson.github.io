---
layout: post
title: "拆解 Codex 的 persistent 模式"
description: "persistent 档位在请求中对应 reasoning.effort=disabled，模型之所以能持续工作，依靠的是 Codex 加入上下文的指令和时间信息。"
---

Codex 为 gpt-6.3-astra 新增了一个推理档位 persistent，排在 ultra 之后。启用后，模型在完成第一版结果之后，会继续寻找后续工作；遇到需要等待的事情，例如等待实验跑完或部署结束，也会持续跟进。在界面的推理档位中选择 persistent，或在 `config.toml` 中设置 `model_reasoning_effort = "persistent"`，即可开启这个模式；目前只有 gpt-6.3-astra 支持这个档位。

我想弄清楚这种能力来自模型的新参数，还是来自 Codex 这一层。拆解之后的结论是：请求中没有新增字段，推理参数被设为 disabled，其余变化是 Codex 加入上下文的三段内容，以及请求元数据中的一个档位标签。

## 几个概念

下文会反复用到几个概念，先做说明。

模型本身是无状态的。Codex 每次向模型发送一个请求，其中包含截至目前的对话、各类指令和可用的工具；模型返回一段回复或一次工具调用，这次请求就结束了。模型不会记住上一次请求，也无从得知当前的时间。

Codex 是模型外层的 harness，负责组装请求、执行工具，并把工具的结果放入下一次请求。从用户发出一条消息到模型给出最终回答，称为一个 turn，其间 Codex 可能向模型发送数十次请求。

Codex 自行添加的指令，大多以 developer 消息的形式放入请求。这类消息不会显示在界面上，但模型会把它们当作必须遵守的规则。

模型目录是服务端下发给 Codex 的一份模型配置，缓存在 `~/.codex/models_cache.json`，记录了每个模型支持的推理档位、基础指令等信息。persistent 档位本身就由它提供：gpt-6.3-astra 支持的档位依次为 low、medium、high、xhigh、max、ultra 和 persistent。下文介绍的模式指令和时间预算也定义在这份目录中，Codex 的代码只负责决定何时把它们加入请求。

## 两次请求的对比

为了查看 Codex 实际发送的内容，我在 `config.toml` 中添加了一个自定义 model provider，指向本地一个简单的模拟 API。它会记录收到的请求，然后返回一句 OK。用同一句话分别在 xhigh 和 persistent 下各发送一次，两次请求按顺序对照如下：

<figure>
  <a class="figure-light" href="/assets/posts/codex-persistent-mode/request-diff.svg" target="_blank"><img src="/assets/posts/codex-persistent-mode/request-diff.svg" alt="xhigh 和 persistent 两次请求的结构对比" width="680" height="676" loading="lazy"></a>
  <a class="figure-dark" href="/assets/posts/codex-persistent-mode/request-diff-dark.svg" target="_blank"><img src="/assets/posts/codex-persistent-mode/request-diff-dark.svg" alt="xhigh 和 persistent 两次请求的结构对比" width="680" height="676" loading="lazy"></a>
  <figcaption>同一句话分别在 xhigh 和 persistent 下发送，高亮部分为 persistent 新增或不同的内容。点击图片可查看原图</figcaption>
</figure>

两次请求体的字段完全相同，都是 `model`、`input`、`reasoning` 等。不同之处在于：`reasoning` 中的档位值不同；persistent 的 input 在第 3 条中多了一段，又多出第 5 条和第 7 条；请求头的 turn metadata 中也有一个值随之改变。下面按图中自上而下的顺序逐一说明。

## 两个 effort

图中第一行和最后一行的字段名都含有 effort，但二者是两个不同的字段。

`reasoning.effort` 位于请求体中，是 Responses API 的推理参数，用于指定模型推理时的投入程度。选择 xhigh 时，它的值为 `xhigh`；选择 persistent 时，Codex 把它设为 `disabled`：

```js
// xhigh
"reasoning": { "effort": "xhigh", "context": "all_turns" }

// persistent
"reasoning": { "effort": "disabled", "context": "all_turns" }
```

`reasoning_effort` 位于 turn metadata 中。turn metadata 是 Codex 随每次请求附带的一段描述信息，同时出现在请求头 `x-codex-turn-metadata` 和请求体的 `client_metadata` 中，记录模型名称、沙箱模式、线程来源等信息，其中 `reasoning_effort` 记录的是用户选择的档位。以下为节选：

```json
{
  "agent_name": "/root",
  "request_kind": "turn",
  "thread_source": "user",
  "sandbox_mode": "danger-full-access",
  "model": "gpt-6.3-astra",
  "reasoning_effort": "persistent"
}
```

两种档位下，这两个字段的取值如下：

| 选择的档位 | `reasoning.effort` | `reasoning_effort` |
| --- | --- | --- |
| xhigh | `xhigh` | `xhigh` |
| persistent | `disabled` | `persistent` |

因此，persistent 这个档位值只出现在描述信息中，实际传给模型的推理参数是 `disabled`。在我的会话记录中，low、medium、high 的 `reasoning.effort` 都与所选档位一致，只有 persistent 会被替换。在桌面版中，设置或切换档位时，会话记录还会单独写入一条 `configuration_update`，其中记录的同样是 `reasoning.effort` 的值。

`disabled` 并不意味着模型不推理。在我查看的几个 persistent 会话中，推理 token 数都在一千到两千之间。

## 模式指令的位置和内容

`<persistent_mode>` 位于 persistent 请求 input 的第 3 条。这条 developer 消息原本由几段说明组成，选择 persistent 后，权限说明和工具说明之间会多出一段：

```json
{
  "type": "message",
  "role": "developer",
  "content": [
    { "type": "input_text", "text": "<skills_instructions>\n## Skills\n…</skills_instructions>" },
    { "type": "input_text", "text": "<permissions instructions>\n…</permissions instructions>" },
    { "type": "input_text", "text": "<persistent_mode>\n## Overview\n\n…</persistent_mode>" },
    { "type": "input_text", "text": "<tools>\n…</tools>" }
  ]
}
```

如果是在会话中途切换到 persistent，这段内容会作为一条独立的 developer 消息，放在切换后第一个 turn 的开头。

这段内容共 5472 个字符，原文即模型目录中的 `persistent_instructions` 字段，规定了模型在这个模式下的工作方式。

它要求模型把第一个可交付的结果视为起点，继续查找问题、尝试其他思路并加以验证。每次准备结束时，模型应先设想：如果用户只回复一句“继续”，下一步会做什么；如果那一步有价值，就立即去做，直到继续工作已经无法带来明显的改进。

后续工作应当主动推进，但不应涉及与任务无关的内容；用户设定了时间限制时，应当遵守。用户中途提出的新问题视为追加的任务，处理完毕后应回到原来的任务上，除非用户明确取消。

遇到需要持续监控的事情时，模式指令要求模型保持当前 turn 不结束，用 sleep 定期检查，不要为此创建定时任务；每次 sleep 之前，还要记录醒来后的计划。

最后一部分规定了与用户沟通的方式。final 回答一旦发出，turn 随即结束，因此中途的进展应先通过 `send_message_to_user_async` 告知用户，final 回答留到所有工作完成并验证之后再发出。

模式指令只在切换到 persistent 时加入对话一次，之后作为历史保留在上下文中，Codex 不会在每个 turn 重复添加。添加时，Codex 会在 world state 中记录它的哈希。world state 可以理解为 Codex 维护的一份状态记录，记载哪些内容已经告知过模型；只要哈希不变，就不会重复添加。

## 24 小时的截止时间

截止时间位于 input 的第 5 条，在环境信息之后、用户消息之前：

```json
{
  "type": "message",
  "role": "developer",
  "content": [
    {
      "type": "input_text",
      "text": "<developer_instructions># Instructions\n\n…</developer_instructions>\n\nThe task deadline is 2026-12-19 06:15:48 UTC."
    }
  ]
}
```

这次请求的发出时间是 2026-12-18 06:15:48 UTC，截止时间恰好晚了 24 小时。前面的 `<developer_instructions>` 要求模型充分利用这 24 小时，反复改进和验证结果，并提示它在长时间思考之后可以通过时钟工具查看当前时间。

这些数值来自模型目录中的 `persistent_turn_budget`：

{% raw %}
```json
"persistent_turn_budget": {
  "instructions": "…",
  "deadline_template": "The task deadline is {{ deadline }}.",
  "budget_seconds": 86400,
  "refresh_interval_seconds": 43200
}
```
{% endraw %}

每个新 turn 开始时，Codex 用开始时间加上 `budget_seconds` 计算截止时间并填入模板，因此每个新 turn 都会得到一个新的截止时间，这是会话记录中可以直接看到的行为。`refresh_interval_seconds` 是刷新间隔，值为 12 小时，模式指令也向模型说明了这一点：截止时间每 12 小时刷新一次，模型可以在当前截止时间之后继续工作，不必因为临近截止而仓促结束。按照指令的说法，这个刷新针对的是同一个 turn 持续运行很久的情况。

0.174 版的 Codex 还没有截止时间，只添加模式指令和时间提醒；0.178 版已经加入了截止时间。截止时间只提供给用户直接对话的线程。从 persistent 会话派生的子代理同样带有模式指令，`reasoning.effort` 也是 `disabled`，但不会收到截止时间。

## 时间提醒

时间提醒位于 input 的第 7 条，也就是最后一条。每次请求模型之前，Codex 都会在末尾插入一条：

```json
{
  "type": "message",
  "role": "developer",
  "content": [
    { "type": "input_text", "text": "<current_time_reminder>It is 2026-12-18 06:15:48 UTC.</current_time_reminder>" }
  ]
}
```

模型无法得知当前时间，仅凭截止时间也算不出剩余时长，因此需要持续提醒。这些时间提醒会保留在历史中。我用 persistent 实际运行了一个小任务，内容是写入一个文件再读取确认，整个过程中模型被请求了两次。会话记录（`~/.codex/sessions` 下的 rollout 文件）中的顺序如下：

```text
用户消息
<current_time_reminder>It is 2026-12-18 06:15:48 UTC.</current_time_reminder>
模型：说明接下来的操作，调用 exec 写入文件并读取确认
exec 的结果
<current_time_reminder>It is 2026-12-18 06:15:57 UTC.</current_time_reminder>
模型：final 回答
```

记录中这类消息的来源标注为 clock 工具。我还检查了一个在 high、persistent、medium 之间多次切换的会话，其中共有 242 条时间提醒，全部出现在使用 persistent 的时段。

## 一个 turn 的运行过程

<figure>
  <a class="figure-light" href="/assets/posts/codex-persistent-mode/turn-loop.svg" target="_blank"><img src="/assets/posts/codex-persistent-mode/turn-loop.svg" alt="persistent 下一个 turn 的流程" width="680" height="560" loading="lazy"></a>
  <a class="figure-dark" href="/assets/posts/codex-persistent-mode/turn-loop-dark.svg" target="_blank"><img src="/assets/posts/codex-persistent-mode/turn-loop-dark.svg" alt="persistent 下一个 turn 的流程" width="680" height="560" loading="lazy"></a>
  <figcaption>只有 final 回答会结束 turn，其余三种情况都会让 Codex 再次请求模型</figcaption>
</figure>

用户发出消息后，Codex 将基础指令、模式指令、截止时间、用户消息和时间提醒组装成请求发送给模型。如果模型调用工具，Codex 执行后把结果和新的时间提醒放入下一次请求，再交给模型。如果模型通过 `send_message_to_user_async` 发送进展，用户会先看到这部分内容，turn 继续进行。如果模型调用 `sleep`，则会在一段时间后恢复。只有当模型给出 final 回答时，这个 turn 才会结束。

Codex 不会替模型决定是否继续。在抓包测试中，模拟 API 直接返回了一条 final 回答，Codex 随即结束了 turn，没有发出第二个请求。

`send_message_to_user_async` 和 `sleep` 在 xhigh 下同样可用，两次请求的工具列表完全一致，即第一张图中的第 1 条。persistent 额外增加的只是模式指令，它引导模型充分使用这些工具，避免在得到初步结果后就结束。

## 中途切换档位

<figure>
  <a class="figure-light" href="/assets/posts/codex-persistent-mode/mode-switch.svg" target="_blank"><img src="/assets/posts/codex-persistent-mode/mode-switch.svg" alt="中途切换档位时 Codex 加进对话的内容" width="680" height="366" loading="lazy"></a>
  <a class="figure-dark" href="/assets/posts/codex-persistent-mode/mode-switch-dark.svg" target="_blank"><img src="/assets/posts/codex-persistent-mode/mode-switch-dark.svg" alt="中途切换档位时 Codex 加进对话的内容" width="680" height="366" loading="lazy"></a>
  <figcaption>同一会话中先使用 high，切换到 persistent 运行两个 turn，再切回 high</figcaption>
</figure>

档位可以在会话中途修改。切换到 persistent 时，Codex 加入模式指令和截止时间，并把 `reasoning.effort` 改为 `disabled`；之后的每个新 turn 只补充新的截止时间。切换到其他档位时，Codex 会发送一条作废声明，告知模型之前的模式指令不再适用，同时清除截止时间的记录，并把 `reasoning.effort` 改为新选择的档位。再次切回 persistent 时，完整的模式指令会重新加入。

这些状态都记录在 world state 中。切换到 persistent 时，会话记录中的 world state 如下，指令和截止时间都以哈希形式保存：

```json
{
  "persistent_mode": { "instructions": "7af842dc…" },
  "persistent_turn_budget": { "instructions": "80e0ed18…", "deadline": "484198ca…" }
}
```

切换到其他档位之后变为：

```json
{
  "persistent_mode": { "instructions": null },
  "persistent_turn_budget": { "instructions": null, "deadline": null }
}
```

之后再次切回 persistent 时，`persistent_mode` 的哈希仍是 `7af842dc…`，说明加入的是同一份模式指令。world state 还保存了快照，会话恢复时会据此还原。
