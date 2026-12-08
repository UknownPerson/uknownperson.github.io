# ukn 的个人主页

网站地址为 [uknownperson.github.io](https://uknownperson.github.io/)。

## 发文章

在 GitHub 仓库的 `main` 分支选择 **Add file → Create new file**，文件名填 `_posts/YYYY-MM-DD-slug.md`。日期使用文章的发布日期，`slug` 用简短的英文小写字母和连字符。

在 Markdown 正文之前填入以下信息。`description` 和 `column` 可省略。

```markdown
---
layout: post
title: "文章标题"
description: "一句话摘要"
column: notes
---

在这里写正文。
```

`column` 是文章所属栏目：`notes`（技术笔记）、`learning`（学习心得）、`thoughts`（随想）。栏目的名称和介绍在 `_config.yml` 的 `columns` 里修改。

提交到 `main` 后，GitHub Pages 会重新部署。发布后的文章会出现在文章页和首页的近期文章列表中。

## 修改首页

首页介绍在 `index.html`，交互脚本在 `_includes/scripts.html`，全站样式在 `assets/site.css`（支持浅色和深色模式，首次访问跟随系统，页面右上角按钮可手动切换并记住）。RSS 订阅地址是 `/feed.xml`。构建与部署进度可在仓库的 **Actions** 页面查看。
