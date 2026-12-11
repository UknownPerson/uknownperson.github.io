---
layout: post
title: "Markdown 数学公式完整示例"
description: "本文展示博客支持的各种数学公式语法。"
math: true
license: CC BY-NC-SA 4.0
---

本文展示博客支持的各种数学公式语法。

文章开头的 front matter 里要写 `math: true`，才会加载公式渲染；不写的话，公式会原样显示成 `\(E = mc^2\)` 这样的文字。

## 行内公式

行内公式用 `$$...$$` 包裹：质能方程 $$E = mc^2$$，欧拉公式 $$e^{i\pi} + 1 = 0$$。

单个 `$` 不是公式分隔符，`$x$` 会原样显示。

## 块级公式

块级公式也用 `$$...$$`，前后各空一行时单独居中显示；如果紧贴着上一行文字，会变成行内公式：

$$
\int_{-\infty}^{\infty} e^{-x^2} \, dx = \sqrt{\pi}
$$

## 多行对齐

使用 `\begin{aligned}` 环境：

$$
\begin{aligned}
\nabla \times \vec{\mathbf{B}} - \frac{1}{c} \frac{\partial \vec{\mathbf{E}}}{\partial t}
  &= \frac{4\pi}{c} \vec{\mathbf{j}} \\[8pt]
\nabla \cdot \vec{\mathbf{E}}
  &= 4\pi \rho \\[8pt]
\nabla \times \vec{\mathbf{E}} + \frac{1}{c} \frac{\partial \vec{\mathbf{B}}}{\partial t}
  &= \vec{\mathbf{0}} \\[8pt]
\nabla \cdot \vec{\mathbf{B}}
  &= 0
\end{aligned}
$$

## 矩阵

$$
\begin{pmatrix}
a & b \\[4pt]
c & d
\end{pmatrix}
\begin{bmatrix}
x_1 \\[4pt]
x_2
\end{bmatrix}
=
\begin{bmatrix}
b_1 \\[4pt]
b_2
\end{bmatrix}
$$

## 分段函数

$$
f(x) =
\begin{cases}
x^2, & x \geq 0 \\[8pt]
-x, & x < 0
\end{cases}
$$

## 求和与乘积

$$
\sum_{i=1}^{n} i = \frac{n(n+1)}{2}
\qquad
\prod_{i=1}^{n} x_i
$$

## 极限

$$
\lim_{x \to \infty} \left(1 + \frac{1}{x}\right)^x = e
$$

## 希腊字母

$$
\alpha, \beta, \gamma, \Gamma, \delta, \Delta, \epsilon, \theta, \Theta,
\lambda, \Lambda, \mu, \pi, \Pi, \sigma, \Sigma, \phi, \Phi, \omega, \Omega
$$

## 常用符号

$$
\mathbb{R}, \mathbb{N}, \mathbb{Z}, \mathbb{C}, \mathbb{Q}
\qquad
\mathcal{F}, \mathcal{L}, \mathcal{N}
\qquad
\emptyset, \infty, \partial, \nabla, \forall, \exists
$$

## 支持的语法

默认的 KaTeX 就已经支持绝大多数 LaTeX 数学符号，包括：

- 上下标：`x^2`, `x_n`, `x^{2n}`, `x_{i,j}`
- 分数：`\frac{a}{b}`
- 根号：`\sqrt{x}`, `\sqrt[n]{x}`
- 括号：`\left( ... \right)`, `\left[ ... \right]`, `\left\{ ... \right\}`
- 向量：`\vec{x}`, `\hat{x}`, `\bar{x}`
- 特殊函数：`\sin`, `\cos`, `\tan`, `\log`, `\ln`, `\exp`, `\det`

## 代码块中的美元符号

单个 `$` 直接写就行，不会被当成公式。要显示字面的两个美元符号，写成 `\$$`。代码块 ```` ``` ```` 和行内代码里的 `$` 都不会被解析。

价格是 $100，公式是 $$x = 100$$。

两个美元符号：\$$。

---

转载自 freopen 的《[Markdown 数学公式完整示例](https://freopen.uno/posts/math-examples)》，原文采用 CC BY-NC-SA 4.0 许可，本文已作修改。
