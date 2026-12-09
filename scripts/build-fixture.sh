#!/bin/bash
# 给切换检查用：复制一份仓库，加两篇测试文章（凑出“上一篇/下一篇”），构建到 /tmp/site 并在 4000 端口起服务。
# 然后：node scripts/check-interrupt.js   （途中改主意 vs 播完再点：选择和落定状态一致）
#       node scripts/check-continuity.js （途中改主意那一帧画面不跳）
# 需要 jekyll 和 playwright（chromium）
set -e
REPO="$(cd "$(dirname "$0")/.." && pwd)"
rm -rf /tmp/build-src && cp -r "$REPO" /tmp/build-src && rm -rf /tmp/build-src/.git
for d in 2026-12-07 2026-12-08; do
cat > /tmp/build-src/_posts/$d-fixture-$d.md <<EOP
---
layout: post
title: 测试文章 $d
description: 这是 $d 用来测试切换动画的文章，摘要稍微长一点。
---
$(for i in $(seq 1 40); do echo "第 $i 段。用来撑开页面高度的正文，让页面可以滚动，页脚在下面。"; echo; done)
EOP
done
cd /tmp/build-src && jekyll build -q -d /tmp/site
curl -s localhost:4000/ >/dev/null 2>&1 || (cd /tmp/site && nohup python3 -m http.server 4000 >/dev/null 2>&1 &)
