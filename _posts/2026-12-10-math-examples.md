---
layout: post
title: "Markdown 数学公式完整示例"
description: "本文展示博客支持的各种数学公式语法。"
math: true
# 转载文章：末尾署原作者、原文链接和原文授权。原文授权核实于 2026-12-12：原文页没有单独声明，
# 原站“关于”页写明“文章内容如无特别说明，均采用 CC BY-NC-SA 4.0 许可”。本文的授权沿用原文的
source:
  author: freopen
  title: Markdown 数学公式完整示例
  url: https://freopen.uno/posts/math-examples
  license: CC BY-NC-SA 4.0
  modified: true
---

本文展示博客支持的各种数学公式语法。

## 行内公式

行内公式用 `$$...$$` 包裹：质能方程 $$E = mc^2$$，欧拉公式 $$e^{i\pi} + 1 = 0$$。

## 块级公式

块级公式用 `$$...$$` 包裹，单独成行居中显示：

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

## 自定义宏

本站没有配置自定义 LaTeX 宏，KaTeX 自带的宏（例如 `\R` → `\mathbb{R}`）可以直接使用。

默认的 KaTeX 就已经支持绝大多数 LaTeX 数学符号，包括：

- 上下标：`x^2`, `x_n`, `x^{2n}`, `x_{i,j}`
- 分数：`\frac{a}{b}`
- 根号：`\sqrt{x}`, `\sqrt[n]{x}`
- 括号：`\left( ... \right)`, `\left[ ... \right]`, `\left\{ ... \right\}`
- 向量：`\vec{x}`, `\hat{x}`, `\bar{x}`
- 特殊函数：`\sin`, `\cos`, `\tan`, `\log`, `\ln`, `\exp`, `\det`

## 代码块中的美元符号

注意：在代码块 ```` ``` ```` 内部，`$` 不会被解析为公式。但如果要在正文中显示字面美元符号，可以用 `\$` 转义。

价格是 $100，公式是 $$x = 100$$。
