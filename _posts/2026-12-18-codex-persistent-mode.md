---
layout: post
title: "拆解 Codex 的 persistent 模式"
description: "persistent 在请求里被换成 effort=disabled，其余全靠 harness 注入的三类 developer 消息：模式指令、24 小时截止时间和逐次的时间提醒。"
---

gpt-6.3-astra 在 Codex 里多了一个推理档位 `persistent`。这篇从模型目录、二进制、抓包和 rollout 四个方向把它拆开。

结论很短：客户端把 `persistent` 换成 `reasoning.effort = "disabled"` 发出去，请求体的字段和 xhigh 一模一样，区别全在 harness 往 `input` 里塞的 developer 消息上。

```text
codex-cli 0.174.0-alpha.17
codex-cli 0.179.0-alpha.5.1   # 桌面版 26.1215 自带
model     gpt-6.3-astra
```

## 模型目录

Codex 把服务端下发的模型元数据缓存在 `~/.codex/models_cache.json`，先看 gpt-6.3-astra 这一项：

```python
import json, pathlib

cat = json.loads((pathlib.Path.home() / ".codex/models_cache.json").read_text(encoding="utf-8"))
m = next(x for x in cat["models"] if x["slug"] == "gpt-6.3-astra")
print([lv["effort"] for lv in m["supported_reasoning_levels"]])
print(list(m["model_messages"]))
```

```text
['low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent']
['persistent_turn_budget', 'persistent_instructions', 'instructions_template', 'approvals', 'collaboration_modes', 'auto_review', 'permissions', 'multi_agent', 'token_budget', 'confirmation_policies']
```

`persistent` 和其他档位在同一个列表里，`model_messages` 里有两个对应的字段：

{% raw %}
```json
{
  "persistent_instructions": "## Overview\n\n…",
  "persistent_turn_budget": {
    "instructions": "# Instructions\n\n…",
    "deadline_template": "The task deadline is {{ deadline }}.",
    "budget_seconds": 86400,
    "refresh_interval_seconds": 43200
  }
}
```
{% endraw %}

`persistent_instructions` 有 5472 个字符，分五节：

```text
## Overview
## Persistence
## Follow-through
## Misc
## Communication
```

内容是一套工作方式：第一个能交差的结果只是起点；收尾前先想清楚，如果用户只回一句“继续”，下一步该做什么；要等外部事件时不建自动化，保持 turn 不结束，用 sleep 等；中间结果走 `send_message_to_user_async`，`final` 只在全部完成并验证之后才发，因为它会直接结束 turn。

`persistent_turn_budget` 是另一段短指令，加一个截止时间模板。预算 86400 秒，也就是 24 小时；刷新间隔 43200 秒，也就是 12 小时。

用同一个 `cat` 把所有模型过一遍：

```python
for m in cat["models"]:
    mm = m.get("model_messages") or {}
    level = "persistent" in [lv["effort"] for lv in m["supported_reasoning_levels"]]
    print(f'{m["slug"]:18} level={level!s:5} '
          f'instructions={bool(mm.get("persistent_instructions"))!s:5} '
          f'turn_budget={bool(mm.get("persistent_turn_budget"))}')
```

```text
gpt-5.6-sol        level=False instructions=False turn_budget=False
gpt-5.6-terra      level=False instructions=False turn_budget=False
gpt-5.6-luna       level=False instructions=False turn_budget=False
gpt-5.5            level=False instructions=False turn_budget=False
gpt-6-astra        level=False instructions=True  turn_budget=False
gpt-6-sol          level=False instructions=True  turn_budget=False
gpt-6-luna         level=False instructions=True  turn_budget=False
gpt-6.1-sol        level=False instructions=True  turn_budget=False
gpt-6.1-terra      level=False instructions=True  turn_budget=False
gpt-6.2-sol        level=False instructions=False turn_budget=False
gpt-6.2-astra      level=False instructions=False turn_budget=False
gpt-6.3-astra      level=True  instructions=True  turn_budget=True
codex-auto-review  level=False instructions=False turn_budget=False
```

gpt-6 和 6.1 系列已经带了指令，但没有开放档位。6.3-astra 是第一个三样都齐的。

## 二进制

档位在客户端是一个枚举，serde 的变体名在二进制里连成一串：

```bash
$ grep -a -o 'noneminimallowmediumhighxhighmaxultrapersistent' codex.exe | head -1
noneminimallowmediumhighxhighmaxultrapersistent
```

`<persistent_mode>` 是 developer 消息里的一个分节标签，和 `<model_switch>`、`<collaboration_mode>` 排在一起：

```bash
$ grep -a -o '<model_switch><managed_developer_instructions><persistent_mode>[<>a-z_ ]*' codex-0.174.exe | head -1
<model_switch><managed_developer_instructions><persistent_mode><apps_instructions><catalog_apps_instructions><collaboration_mode><multi_agent_role><environments_instructions><git_attribution><realtime_conversation><skills_instructions><tools><personality_spec><token_budget><context_window><context_window_guidance><rollout_budget>
```

模式状态放在 world state 里，有自己的快照结构，恢复会话时按快照还原：

```bash
$ grep -a -o 'PersistentModeSnapshot' codex.exe | head -1
PersistentModeSnapshot
$ grep -a -o 'failed to restore world-state section snapshot[a-z_]*' codex-0.174.exe | head -1
failed to restore world-state section snapshotpersistent_mode
```

时间预算是 0.179 才加进来的：

```bash
$ grep -a -c persistent_turn_budget codex-0.174.exe
0
$ grep -a -c persistent_turn_budget codex-0.179.exe
11
$ grep -a -o 'PersistentTurnBudgetinstructions[a-z_]*' codex-0.179.exe | head -1
PersistentTurnBudgetinstructionsdeadline_templatebudget_secondsrefresh_interval_seconds
```

结构体的四个字段和目录里的 `persistent_turn_budget` 一一对应。

## 抓包

让 Codex 连一个本地的假 Responses API，把请求原样记进 jsonl，再回一条标记为 `final_answer` 的 `OK`：

```python
"""一个只用来抓包的假 Responses API：记下请求，回一条 final 的 OK。

用法：python mock_responses.py 18931 requests.jsonl
"""
import json
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT, LOG = int(sys.argv[1]), sys.argv[2]
DROP = {"authorization", "cookie"}  # 不记录鉴权相关的请求头


def sse(event, data):
    return f"event: {event}\ndata: {json.dumps(data)}\n\n".encode()


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        with open(LOG, "a", encoding="utf-8") as f:
            f.write(json.dumps({
                "ts": time.time(),
                "path": self.path,
                "headers": {k: v for k, v in self.headers.items() if k.lower() not in DROP},
                "body": json.loads(body or b"null"),
            }, ensure_ascii=False) + "\n")

        rid = f"resp_{int(time.time() * 1000)}"
        message = {
            "type": "message", "id": f"msg_{rid}", "role": "assistant",
            "status": "completed", "phase": "final_answer",
            "content": [{"type": "output_text", "text": "OK", "annotations": []}],
        }
        usage = {
            "input_tokens": 10, "input_tokens_details": {"cached_tokens": 0},
            "output_tokens": 1, "output_tokens_details": {"reasoning_tokens": 0},
            "total_tokens": 11,
        }
        payload = b"".join([
            sse("response.created", {"type": "response.created",
                                     "response": {"id": rid, "status": "in_progress", "output": []}}),
            sse("response.output_item.done", {"type": "response.output_item.done",
                                              "output_index": 0, "item": message}),
            sse("response.completed", {"type": "response.completed",
                                       "response": {"id": rid, "status": "completed",
                                                    "output": [], "usage": usage}}),
        ])
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        self.send_response(404)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def log_message(self, *args):
        pass


ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
```

单独建一个 `CODEX_HOME`，provider 指向它，模型目录用 `models_cache.json` 的副本：

```toml
model = "gpt-6.3-astra"
model_provider = "mock"
model_reasoning_effort = "persistent"
model_catalog_json = "/path/to/catalog.json"
approval_policy = "never"
sandbox_mode = "danger-full-access"

[model_providers.mock]
name = "mock"
base_url = "http://127.0.0.1:18931/v1"
wire_api = "responses"
```

persistent 和 xhigh 各跑一次：

```bash
$ export CODEX_HOME="$PWD/codexhome-mock"
$ python mock_responses.py 18931 requests.jsonl &
$ codex exec --skip-git-repo-check "Reply with just OK." </dev/null
$ codex exec --skip-git-repo-check -c 'model_reasoning_effort="xhigh"' "Reply with just OK." </dev/null
```

```text
OpenAI Codex v0.179.0-alpha.5.1
--------
model: gpt-6.3-astra
provider: mock
approval: never
sandbox: danger-full-access
reasoning effort: persistent
reasoning summaries: none
```

两次请求体的 key 完全相同：

```text
model, stream, input, tool_choice, parallel_tool_calls, reasoning,
store, include, prompt_cache_key, text, client_metadata
```

没有 `instructions` 和 `tools`，这个模型的基础指令和工具都放在 `input` 里。以 xhigh 为基准，persistent 的差异是：

```diff
 {
   "model": "gpt-6.3-astra",
-  "reasoning": { "effort": "xhigh", "context": "all_turns" },
+  "reasoning": { "effort": "disabled", "context": "all_turns" },
   "input": [
     { "type": "additional_tools", "role": "developer", "tools": [ … ] },
     { "type": "message", "role": "developer", "content": [ "（基础指令，18141 字符）" ] },
     { "type": "message", "role": "developer", "content": [
         "<skills_instructions>…",
         "<permissions instructions>…",
+        "<persistent_mode>…</persistent_mode>",
         "<tools>…"
     ] },
     { "type": "message", "role": "user", "content": [ "<environment_context>…" ] },
+    { "type": "message", "role": "developer", "content": [
+        "<developer_instructions># Instructions …</developer_instructions>\n\nThe task deadline is 2026-12-19 06:15:48 UTC."
+    ] },
     { "type": "message", "role": "user", "content": [ "Reply with just OK." ] },
+    { "type": "message", "role": "developer", "content": [
+        "<current_time_reminder>It is 2026-12-18 06:15:48 UTC.</current_time_reminder>"
+    ] }
   ]
 }
```

多出来的三条：

1. `<persistent_mode>`：目录里的 `persistent_instructions` 原样包上标签，共 5509 字符。
2. `<developer_instructions>`：`persistent_turn_budget.instructions` 加上渲染好的截止时间。请求发出时是 06:15:48，截止时间正好往后推了 86400 秒。
3. `<current_time_reminder>`：当前的 UTC 时间。

工具两次完全相同：

```text
functions: exec, wait, request_user_input_async, send_message_to_user_async
clock:     sleep
```

`persistent` 这个值只出现在 turn metadata 里，请求头 `x-codex-turn-metadata` 和请求体的 `client_metadata` 各一份：

```text
x-codex-turn-metadata: {"agent_name":"/root","request_kind":"turn","thread_source":"user","turn_trigger":"exec", … ,"model":"gpt-6.3-astra","reasoning_effort":"persistent"}
```

假服务端回完 `final_answer`，Codex 就结束了这个 turn，每次运行在 `requests.jsonl` 里只留下一条请求。

## 真实调用

抓包只能看到第一次请求。完整的一轮用 AutoSwarm 起了一个 Codex 子代理（0.174.0-alpha.17）来跑，任务是写一个文件再读回来确认：

```bash
$ autoswarm run --agent codex --effort persistent --cwd ./persist-real --input task.txt
```

rollout 里的关键记录，去掉了 id：

```text
{"type":"turn_context","payload":{"model":"gpt-6.3-astra","effort":"persistent","summary":"none","approval_policy":"never"}}
{"type":"response_item","payload":{"type":"message","role":"developer","content":[{"type":"input_text","text":"<current_time_reminder>It is 2026-12-18 06:15:48 UTC.</current_time_reminder>"}],"internal_chat_message_metadata_passthrough":{"content_item_kinds":["current_time.reminder"],"content_item_metadata":[{"provenance":{"type":"tool","namespace":"clock"}}]}}}
{"type":"response_item","payload":{"type":"configuration_update","reasoning":{"effort":"disabled"}}}
{"type":"response_item","payload":{"type":"message","role":"assistant","phase":"commentary","content":[…]}}
{"type":"response_item","payload":{"type":"custom_tool_call","name":"exec","input":"…"}}
{"type":"response_item","payload":{"type":"message","role":"developer","content":[{"type":"input_text","text":"<current_time_reminder>It is 2026-12-18 06:15:57 UTC.</current_time_reminder>"}], …}}
{"type":"response_item","payload":{"type":"message","role":"assistant","phase":"final_answer","content":[…]}}
```

`turn_context` 记的是 `persistent`，rollout 里下发给模型的是一条 `configuration_update`，值是 `disabled`。时间提醒的 provenance 指向 `clock` 命名空间，每次采样前插一条，这一轮采样两次，所以有两条。0.174 没有时间预算，也就没有截止时间那条消息。

## 切换过程

把 rollout 里每条 `configuration_update` 和它所在 turn 的 `turn_context.effort` 配对：

```python
import collections, json, pathlib

pairs = collections.Counter()
for f in (pathlib.Path.home() / ".codex/sessions/2026/12").rglob("rollout-*.jsonl"):
    effort = None
    for line in f.open(encoding="utf-8", errors="replace"):
        try:
            e = json.loads(line)
        except ValueError:
            continue
        p = e.get("payload") or {}
        if e.get("type") == "turn_context":
            effort = p.get("effort")
        elif p.get("type") == "configuration_update" and "reasoning" in p:
            pairs[(effort, p["reasoning"].get("effort"))] += 1

for (ui, wire), n in sorted(pairs.items(), key=lambda kv: -kv[1]):
    print(f"{ui!s:>10} -> {wire!s:<9} x{n}")
```

```text
persistent -> disabled  x8
      high -> high      x4
       low -> low       x2
    medium -> medium    x1
```

其中一个桌面版会话（0.178.0-alpha.5）在 high、persistent、medium 之间来回切过，把相关记录按顺序抽出来：

```text
# high -> persistent
developer             <persistent_mode>（5472 字符）</persistent_mode>
developer             <developer_instructions>…</developer_instructions> The task deadline is 2026-12-19 00:20:11 UTC.
world_state           persistent_mode        = {instructions: 7af842dc…}
                      persistent_turn_budget = {instructions: 80e0ed18…, deadline: 484198ca…}
turn_context          effort = persistent
configuration_update  effort = disabled

# 之后的 turn
developer             <developer_instructions>…</developer_instructions> The task deadline is 2026-12-19 00:23:01 UTC.
developer             <developer_instructions>…</developer_instructions> The task deadline is 2026-12-19 01:10:04 UTC.
developer             <developer_instructions>…</developer_instructions> The task deadline is 2026-12-19 01:10:20 UTC.
developer             <developer_instructions>…</developer_instructions> The task deadline is 2026-12-19 01:10:44 UTC.

# persistent -> high
developer             <persistent_mode>The previously provided persistent-mode instructions no longer apply.</persistent_mode>
world_state           persistent_mode        = {instructions: null}
                      persistent_turn_budget = {instructions: null, deadline: null}
turn_context          effort = high
configuration_update  effort = high
```

完整指令只在切进来时注入一次，world state 记下它的哈希。之后每个 turn 只重发截止时间，等于该 turn 的开始时间加 24 小时。切出去时，`<persistent_mode>` 分节换成一句撤销，两项 world state 置空，档位恢复。后来再切回 persistent，完整指令重新注入，哈希还是 `7af842dc…`。

时间提醒只在 persistent 期间出现。这个会话一共 242 条：第一段 persistent 146 条，第二段 96 条，high 和 medium 期间一条也没有。

从这个会话派生出来的三个子代理也跑在 persistent 下。它们的 rollout 里有 `<persistent_mode>` 和 `disabled`，没有截止时间那条，`reasoning_output_tokens` 分别是 1910、1086、1581。

## 还原

把上面的结果拼起来，harness 这一侧的逻辑写成伪代码：

```rust
fn build_turn(turn: &Turn, model: &ModelInfo, ws: &mut WorldState) {
    // 档位映射：persistent 不会出现在 reasoning 里
    let effort = match turn.effort {
        Effort::Persistent => Effort::Disabled,
        e => e,
    };
    set_reasoning_effort(effort);

    let msgs = &model.model_messages;
    if turn.effort == Effort::Persistent {
        // 模式指令：切入时注入一次，用哈希判断是否需要重发
        let h = hash(&msgs.persistent_instructions);
        if ws.persistent_mode != Some(h) {
            push_developer_section("persistent_mode", &msgs.persistent_instructions);
            ws.persistent_mode = Some(h);
        }
        // 时间预算：只给用户发起的线程，每个 turn 重算截止时间
        if turn.thread_source == ThreadSource::User {
            let b = &msgs.persistent_turn_budget;
            let deadline = turn.started_at + b.budget_seconds;
            push_developer(format!(
                "<developer_instructions>{}</developer_instructions>\n\n{}",
                b.instructions,
                render(&b.deadline_template, deadline),
            ));
        }
    } else if ws.persistent_mode.take().is_some() {
        // 切出：撤销之前的指令
        push_developer_section("persistent_mode", REVOKE);
    }
}

fn before_sampling(turn: &Turn) {
    if turn.effort == Effort::Persistent {
        push_developer(format!(
            "<current_time_reminder>It is {} UTC.</current_time_reminder>",
            now_utc(),
        ));
    }
}

// 没有续跑循环：模型输出 final_answer，turn 就结束
```
