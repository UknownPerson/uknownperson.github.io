---
layout: post
title: "在博客里写数学公式"
description: "行内公式、块级公式、矩阵和多行对齐的写法示例。"
math: true
---

这个博客现在能显示数学公式了，由 KaTeX 在浏览器里排版。只有在文章开头写了 `math: true` 的页面才会加载它，其它页面不受影响。这一篇既是写法说明，也是测试。

## 行内公式

在一行文字里用两个美元符号包住公式：质能方程 $$E = mc^2$$，欧拉恒等式 $$e^{i\pi} + 1 = 0$$，带下标的 $$a_n = a_{n-1} + d$$，以及分数 $$\frac{a+b}{2} \ge \sqrt{ab}$$。

## 块级公式

公式单独成段，前后各空一行，上下各写一行两个美元符号：

$$
\int_{-\infty}^{+\infty} e^{-x^2}\,dx = \sqrt{\pi}
$$

求和与连乘：

$$
\sum_{k=1}^{n} k = \frac{n(n+1)}{2}, \qquad \prod_{k=1}^{n} k = n!
$$

## 多行对齐

用 `aligned`，每行用 `\\` 换行，`&` 标记对齐位置：

$$
\begin{aligned}
(a+b)^2 &= a^2 + 2ab + b^2 \\
(a-b)^2 &= a^2 - 2ab + b^2 \\
(a+b)(a-b) &= a^2 - b^2
\end{aligned}
$$

## 矩阵与分段函数

$$
A = \begin{pmatrix} 1 & 2 & 3 \\ 4 & 5 & 6 \\ 7 & 8 & 9 \end{pmatrix}, \qquad
\det\begin{bmatrix} a & b \\ c & d \end{bmatrix} = ad - bc
$$

$$
f(x) = \begin{cases}
x^2, & x \ge 0 \\
-x, & x < 0
\end{cases}
$$

## 极限与常用符号

$$
\lim_{n \to \infty} \left(1 + \frac{1}{n}\right)^n = e
$$

$$
\mathbb{R}^n,\ \mathcal{L}(V),\ \vec{v},\ \alpha\beta\gamma,\ \nabla \times \mathbf{B} = \mu_0 \mathbf{J}
$$

## 写法小结

- 行内：`$$...$$` 写在一行文字中间。
- 块级：`$$...$$` 单独成段。
- 代码块和行内代码里的内容不会被当成公式。
- 文章要在文件开头的 front matter 里加一行 `math: true`。
