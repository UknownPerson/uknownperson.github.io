# ukn 的个人主页

网站地址为 [uknownperson.github.io](https://uknownperson.github.io/)。

## 发文章

在 GitHub 仓库的 `main` 分支选择 **Add file → Create new file**，文件名填 `_posts/YYYY-MM-DD-slug.md`。日期使用文章的发布日期，`slug` 用简短的英文小写字母和连字符。

在 Markdown 正文之前填入以下信息。`description` 可省略。

```markdown
---
layout: post
title: "文章标题"
description: "一句话摘要"
---

在这里写正文。
```

想把某篇文章置顶，在它的 front matter 里加一行 `pinned: 数字`：首页和文章页最上面都会单独列一栏“置顶文章”，最近文章和按年份的分组里不再重复列出。去掉这一行就取消置顶。

置顶的顺序由这个数字（权重）决定：**数字小的排在前面**，可以写小数。权重相同时新文章在前；写 `pinned: true` 的排在所有带数字的后面。建议按 10、20、30 隔开取值，以后要在两篇中间插一篇，取中间的数就行（10 和 20 中间写 15，10 和 11 中间写 10.5），别的文章都不用改。

文章末尾的授权声明默认是 `_config.yml` 里的 `license`（CC BY-NC-SA 4.0）。转载别人的文章时，在 front matter 里写 `source`，末尾会改为署原作者、原文链接和原文授权，不再显示本站协议：

```markdown
source:
  author: 原作者
  title: 原文标题
  url: https://原文地址
  license: CC BY-NC-SA 4.0   # 原文的授权，先去原文或原站核实；查不到就删掉这一行，末尾显示“版权归原作者所有”
  modified: true             # 改过内容写 true，末尾写“改编自”；原样转载删掉这一行
```

提交到 `main` 后，GitHub Pages 会重新部署。发布后的文章会出现在文章页和首页的近期文章列表中。

## 项目结构

```
_config.yml            站点名称、简介、插件
index.html             首页
posts/index.html       文章列表页
404.html               找不到页面
search.json            搜索索引（构建时由全部文章生成，打开搜索时才下载）
_posts/                文章（Markdown）
_layouts/
  default.html         页面骨架
  post.html            文章页
_includes/
  head.html            <head>：主题初始化、样式、脚本、SEO
  header.html          顶栏
  footer.html          页脚
  post-list.html       文章列表
  css/                 样式分文件，构建时合并为 assets/css/site.css
    tokens.css         颜色、字体、缓动曲线等变量（浅色 / 深色）
    base.css           基础与通用样式
    transitions.css    页面切换、明暗切换动画
    header.css / home.css / post-list.css / article.css / footer.css
    search.css         搜索浮层
    motion.css         进场浮现、减少动态效果
assets/
  css/site.css         样式入口（只负责合并，不要直接写样式）
  js/site.js           交互脚本：明暗切换、顶栏、正文增强、进场浮现
  fonts/               字标字体（Inter Tight 850，基本拉丁字符子集）
```

改颜色只需改 `_includes/css/tokens.css`。RSS 订阅地址是 `/feed.xml`。构建与部署进度可在仓库的 **Actions** 页面查看。

## 授权

- **代码**（模板、样式、脚本）：[MIT](LICENSE)
- **文章**（`_posts/` 里的内容）：[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans)，转载请署名、不可商用、改编后以相同协议发布；转载的文章版权归原作者，授权以各篇末尾的标注为准
- **字体**（`assets/fonts/` 里的 Inter Tight 子集）：[SIL Open Font License 1.1](assets/fonts/inter-tight-OFL.txt)

## 改动后怎么验证（scripts/）

```
bash scripts/check.sh fast   # 同步构建（~1.5s）+ 6 条代表检查并行，390 宽，约 50s
bash scripts/check.sh full   # 全矩阵（3 宽度 × 倍率 × 主题 × 路由），分片并行，推送前/大改动后跑
bash scripts/build-fixture.sh </dev/null   # 只构建：首次装 gem 约 35s，之后 ~1.5s；4000 端口常驻
```
快速档的代表：字形微变→glyph-handoff；圆点左上角闪→dot-flash；落定瞬移→final-frame；快速连续切换→flyer-carry+interrupt；途中改主意画面跳→continuity。
jekyll 本身只要约 1s，不需要常驻 watch；构建后页面是新开的，直接重跑检查即可。
