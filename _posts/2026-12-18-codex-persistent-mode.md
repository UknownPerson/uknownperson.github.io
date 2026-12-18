---
layout: post
title: "拆解 Codex 的 persistent 模式"
description: "persistent 档位在请求里变成 reasoning.effort=disabled，模型能一直干下去，靠的是 Codex 往上下文里塞的指令和时间信息。"
---

Codex 给 gpt-6.3-astra 加了一个叫 persistent 的推理档位，排在 ultra 后面。开了它，模型做完一版不会急着交差，会自己找后续的活，碰到要等的事，比如等实验跑完、等部署结束，也会一直守着。

我想弄清楚这是模型那边多了个参数，还是 Codex 在外面做了什么。拆下来看，请求里一个字段都没多，推理参数换成了 disabled，其余全是 Codex 塞进上下文的东西。

## 几个概念

后面会反复用到几个词，先说一下。

模型是无状态的。Codex 每次发过去一个请求，里面有到目前为止的对话、各种指令和可用的工具，模型回一段话，或者发起一次工具调用，这一次就结束了。它不记得上一次请求，也不知道现在几点。

Codex 是包在外面的 harness，负责拼请求、执行工具，再把工具的结果塞进下一次请求。用户发出一条消息，到模型给出最终回答，算一个 turn，中间 Codex 可能来回发几十次请求。

Codex 自己加的指令，大多以 developer 消息的身份放进请求。用户在界面上看不到这些消息，模型会把它们当成要遵守的规矩。

## 两次请求放在一起

为了看清 Codex 到底发了什么，我在 `config.toml` 里加了一个自定义的 model provider，指向本地一个很简单的假 API，它收到请求就存下来，然后回一句 OK。同一句话，xhigh 和 persistent 各发一次，按顺序摆在一起是这样：

<figure>
  <img src="/assets/posts/codex-persistent-mode/request-diff.svg" alt="xhigh 和 persistent 两次请求的结构对比" loading="lazy">
  <figcaption>同一句话分别用 xhigh 和 persistent 发出，高亮的是 persistent 多出来或不一样的地方</figcaption>
</figure>

请求体的字段名一个没变，都是 `model`、`input`、`reasoning` 这些。变了的是 `reasoning` 里的档位值，`input` 里多了三段内容，请求头的 turn metadata 里也有一个值跟着变了。下面照着图从上往下说。

## 两个 effort

图里第一行和最后一行名字里都有 effort，但它们是两个不同的字段。

`reasoning.effort` 在请求体里，是 Responses API 的推理参数，告诉模型推理时花多大力气。xhigh 时它就是 `xhigh`，persistent 时 Codex 把它写成了 `disabled`：

```js
// xhigh
"reasoning": { "effort": "xhigh", "context": "all_turns" }

// persistent
"reasoning": { "effort": "disabled", "context": "all_turns" }
```

`reasoning_effort` 在 turn metadata 里。turn metadata 是 Codex 每次请求都会附带的一段描述信息，放在请求头 `x-codex-turn-metadata` 和请求体的 `client_metadata` 里，记着模型名、沙箱模式、线程来源这些，`reasoning_effort` 记的是界面上选的档位。节选一部分：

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

两种档位下，这两个字段的值是这样的：

| 界面上选的档位 | `reasoning.effort` | `reasoning_effort` |
| --- | --- | --- |
| xhigh | `xhigh` | `xhigh` |
| persistent | `disabled` | `persistent` |

也就是说，persistent 作为档位值只写在描述信息里，交给模型的推理参数是 `disabled`。我翻了自己的会话记录，low、medium、high 的 `reasoning.effort` 都是原样的值，被换掉的只有 persistent。桌面版切档时，会话记录里还会单独记一条 `configuration_update`，记的也是 `reasoning.effort` 的新值。

`disabled` 也不等于不推理。我看了几个 persistent 会话，推理 token 都在一两千。

persistent 这个档位本身是模型目录给的。Codex 会把服务端下发的模型目录缓存到 `~/.codex/models_cache.json`，gpt-6.3-astra 这一项支持的档位是 low、medium、high、xhigh、max、ultra，最后加一个 persistent。后面要说的模式指令和时间预算也都写在这份目录里，Codex 的代码只管什么时候把它们加进请求。

## 模式指令放在哪，写了什么

`<persistent_mode>` 放在 input 的第三条。这条 developer 消息本来就由几段说明拼成，persistent 时在权限说明和工具说明之间多出一段：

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

如果是会话中途切过来的，这段内容会单独成为一条 developer 消息，放在切换后那个 turn 的开头。

这一段五千多个字符，原文就是模型目录里的 `persistent_instructions` 字段，讲模型在这个模式下该怎么干活。

它要模型把第一个能交差的结果当成起点，接着找问题、换思路、做验证。每次想收尾，先设想用户只回了一句“继续”，自己下一步会做什么，那一步有价值就现在去做，一直做到再往下也改进不了多少为止。

后续工作要主动做，但跟任务无关的东西别碰，用户给了时间限制就照着来。用户中途插进来的新问题算追加，答完还要回到原来的任务上，除非用户说不做了。

碰到需要盯着的事情，它让模型别去建定时任务，就让这个 turn 一直开着，用 sleep 隔一阵看一次，睡之前还要记一笔醒来以后打算干什么。

最后是怎么跟用户说话。final 回答一发出去，turn 就结束了，所以中途有进展要先用 `send_message_to_user_async` 告诉用户，final 留到所有事情做完、验证过再发。

这段指令只在切到 persistent 时加进对话一次，之后作为历史留在上下文里，Codex 不会每个 turn 再加一份。加的时候，Codex 会在 world state 里记下它的哈希。world state 可以理解成 Codex 记的一本账，记着哪些东西已经告诉过模型，哈希没变就不再加。

## 24 小时的截止时间

截止时间是 input 的第五条，排在环境信息之后、用户消息之前：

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

这次请求发出的时间是 2026-12-18 06:15:48 UTC，截止时间正好往后推了 24 小时。前面那段 `<developer_instructions>` 的意思是这 24 小时尽管用，多改几轮，多验证几遍，想了很久之后可以看一眼时钟。

这些数来自模型目录里的 `persistent_turn_budget`：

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

每个 turn 开始，Codex 用开始时间加上 `budget_seconds` 算出截止时间，填进模板。`refresh_interval_seconds` 是 12 小时，模式指令里也跟模型说了，截止时间每 12 小时会刷新一次，不用因为快到点就草草收场。截止时间是 0.178 之后的 Codex 才有的，0.174 只加模式指令和报时。

截止时间只给用户直接对话的那条线程。从 persistent 会话里派生出去的子代理也有模式指令，`reasoning.effort` 也是 `disabled`，但没有截止时间。

## 报时

报时是 input 的最后一条。每次请求模型之前，Codex 都会在末尾插一条：

```json
{
  "type": "message",
  "role": "developer",
  "content": [
    { "type": "input_text", "text": "<current_time_reminder>It is 2026-12-18 06:15:48 UTC.</current_time_reminder>" }
  ]
}
```

模型不知道现在几点，只给它一个截止时间，它也算不出还剩多少，所以要不停地报时。这些报时会留在历史里。我用 persistent 真实跑过一个小任务，写一个文件再读回来，模型一共被请求了两次，会话记录（`~/.codex/sessions` 下的 rollout 文件）里是这个顺序：

```text
用户消息
<current_time_reminder>It is 2026-12-18 06:15:48 UTC.</current_time_reminder>
模型：说一句要做什么，调用 exec 写文件、读回来
exec 的结果
<current_time_reminder>It is 2026-12-18 06:15:57 UTC.</current_time_reminder>
模型：final 回答
```

记录里这条消息的来源标的是 clock 工具。我还翻了一个在 high、persistent、medium 之间来回切过的会话，一共 242 条报时，全在 persistent 那几段里。

## 一个 turn 怎么跑下去

<figure>
  <img src="/assets/posts/codex-persistent-mode/turn-loop.svg" alt="persistent 下一个 turn 的流程" loading="lazy">
  <figcaption>只有 final 回答会结束 turn，其余三条路都会让 Codex 再请求一次模型</figcaption>
</figure>

用户发出消息后，Codex 把基础指令、模式指令、截止时间、用户消息和当前时间拼成请求发出去。模型要是调用工具，Codex 执行完，把结果和新的报时塞进下一次请求，再交回给模型。模型要是用 `send_message_to_user_async` 发了一段进展，用户那边先看到，turn 接着走。模型调用 `sleep`，就过一阵再醒。只有它给出 final 回答，这个 turn 才算结束。

Codex 不会替模型决定继续。抓包时假 API 直接回了一条 final，Codex 马上就收工了，没有发第二个请求。

`send_message_to_user_async` 和 `sleep` 在 xhigh 下也有，两边的工具列表一模一样，就是第一张图里 input 的第一条。persistent 多出来的只是那段指令，让模型把这些工具用起来，别一有结果就交差。

## 中途换档

<figure>
  <img src="/assets/posts/codex-persistent-mode/mode-switch.svg" alt="中途切换档位时 Codex 加进对话的内容" loading="lazy">
  <figcaption>一个会话里先用 high，切到 persistent 跑两个 turn，再切回 high</figcaption>
</figure>

档位可以在会话中途改。切进 persistent 时，Codex 加上模式指令和截止时间，`reasoning.effort` 改成 `disabled`，之后每个新 turn 只补一个新的截止时间。切出去时，它发一条作废声明，告诉模型之前那套 persistent 指令不再适用，清掉截止时间的记录，`reasoning.effort` 改成新选的档位。再切回来，整段模式指令重新加一遍。

这些都记在 world state 里。切进去的时候，会话记录里的 world state 是这样的，指令和截止时间都存成哈希：

```json
{
  "persistent_mode": { "instructions": "7af842dc…" },
  "persistent_turn_budget": { "instructions": "80e0ed18…", "deadline": "484198ca…" }
}
```

切出去之后变成：

```json
{
  "persistent_mode": { "instructions": null },
  "persistent_turn_budget": { "instructions": null, "deadline": null }
}
```

后来再切回 persistent，`persistent_mode` 的哈希还是 `7af842dc…`，加进去的是同一份指令。world state 还存了快照，会话恢复时按快照还原。
