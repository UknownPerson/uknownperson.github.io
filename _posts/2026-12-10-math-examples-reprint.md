---
layout: post
title: "[测试] Markdown 数学公式完整示例"
description: "转载改编自 freopen 的文章，用来测试公式渲染。"
math: true
license: CC BY-NC-SA 4.0
---

> **转载声明**：本文改编自 freopen 的 [Markdown 数学公式完整示例](https://freopen.uno/posts/math-examples)（2026-06-14）。原站在[关于页面](https://freopen.uno/about)声明：文章内容如无特别说明，均采用 CC BY-NC-SA 4.0 许可。本文同样按 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans) 授权。**已做修改**：说明文字由我重新撰写、有删减，公式沿用原文的示例；原文用单个 `$` 包行内公式，本站的写法是 `$$...$$`，因此示例已相应改写；原文的“自定义宏”一节没有搬。这是一篇测试文章，之后会删除。

这篇文章逐项展示常见的数学公式写法，同时用来检查本站的公式渲染。

## 行内公式

把公式写在一行文字里：质能方程 $$E = mc^2$$，以及欧拉恒等式 $$e^{i\pi} + 1 = 0$$。

## 块级公式

公式单独成段，居中显示：

$$
\int_{-\infty}^{\infty} e^{-x^2} \, dx = \sqrt{\pi}
$$

## 多行对齐

用 `aligned` 环境把麦克斯韦方程组的四个式子按等号对齐：

$$
\begin{aligned}
\nabla \times \vec{\mathbf{B}} - \frac{1}{c} \frac{\partial \vec{\mathbf{E}}}{\partial t} &= \frac{4\pi}{c} \vec{\mathbf{j}} \\
\nabla \cdot \vec{\mathbf{E}} &= 4\pi \rho \\
\nabla \times \vec{\mathbf{E}} + \frac{1}{c} \frac{\partial \vec{\mathbf{B}}}{\partial t} &= \vec{\mathbf{0}} \\
\nabla \cdot \vec{\mathbf{B}} &= 0
\end{aligned}
$$

## 矩阵

`pmatrix` 是圆括号矩阵，`bmatrix` 是方括号矩阵，换行后可以用 `\\[4pt]` 调整行距：

$$
\begin{pmatrix} a & b \\[4pt] c & d \end{pmatrix}
\begin{bmatrix} x_1 \\[4pt] x_2 \end{bmatrix}
=
\begin{bmatrix} b_1 \\[4pt] b_2 \end{bmatrix}
$$

## 分段函数

用 `cases` 环境，在不同区间取不同的表达式：

$$
f(x) = \begin{cases}
x^2, & x \geq 0 \\[8pt]
-x, & x < 0
\end{cases}
$$

## 求和与乘积

$$
\sum_{i=1}^{n} i = \frac{n(n+1)}{2}, \qquad \prod_{i=1}^{n} x_i
$$

## 极限

$$
\lim_{x \to \infty} \left(1 + \frac{1}{x}\right)^x = e
$$

## 希腊字母

$$
\alpha, \beta, \gamma, \Gamma, \delta, \Delta, \epsilon, \theta, \Theta
$$

$$
\lambda, \Lambda, \mu, \pi, \Pi, \sigma, \Sigma, \phi, \Phi, \omega, \Omega
$$

## 常用符号

$$
\mathbb{R}, \mathbb{N}, \mathbb{Z}, \mathbb{C}, \mathbb{Q}
$$

$$
\mathcal{F}, \mathcal{L}, \mathcal{N}
$$

$$
\emptyset, \infty, \partial, \nabla, \forall, \exists
$$

## 美元符号

代码块里的 `$` 不会被当成公式，比如 `x = $100`。正文里要显示美元符号本身，写 `\$`。

---

**出处与授权**：原作者 freopen，原文 [Markdown 数学公式完整示例](https://freopen.uno/posts/math-examples)，许可协议 CC BY-NC-SA 4.0，本文有修改（见开头声明）。
