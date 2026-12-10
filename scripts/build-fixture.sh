#!/bin/bash
# 给切换检查用：把仓库同步到 /tmp/build-src，加两篇测试文章（凑出“上一篇/下一篇”），jekyll 构建到 /tmp/site，
# 并在 4000 端口常驻一个静态服务（已在跑就不动它）。
# 可以反复运行：gem 只在缺失时装（首次约 35 秒），之后每次只是同步 + 构建，约 1.5 秒。
# 改完代码后重新运行本脚本即可；检查脚本每次都是新开页面，会拿到最新构建。
set -e
REPO="$(cd "$(dirname "$0")/.." && pwd)"
if ! command -v jekyll >/dev/null; then
  gem install --no-document jekyll jekyll-seo-tag jekyll-feed jekyll-sitemap kramdown-parser-gfm >/tmp/gem-install.log 2>&1
fi
mkdir -p /tmp/build-src
# 保留 /tmp/build-src/.jekyll-cache，只同步变化的文件
if command -v rsync >/dev/null; then
  rsync -a --delete --exclude .git --exclude .jekyll-cache --exclude '_posts/*-fixture-*' "$REPO"/ /tmp/build-src/
else
  find /tmp/build-src -mindepth 1 -maxdepth 1 ! -name .jekyll-cache -exec rm -rf {} + ; cp -r "$REPO"/. /tmp/build-src/ ; rm -rf /tmp/build-src/.git
fi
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
cd /tmp/build-src && jekyll build -q --incremental -d /tmp/site
curl -s localhost:4000/ >/dev/null 2>&1 || (nohup python3 -m http.server 4000 -d /tmp/site >/dev/null 2>&1 &)
echo "built → http://localhost:4000"
