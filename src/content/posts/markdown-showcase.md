---
title: Markdown 与代码块示例
published: 2025-01-05
description: 展示代码块、数学公式、提示块与 GitHub 卡片
tags:
  - Markdown
  - 示例
category: 示例
draft: false
---

这篇文章展示主题内置的正文元素。

## 代码块

```ts
type Route = { id: string; url: string };

function pickFastest(routes: Route[], elapsed: number[]): Route | null {
  const best = elapsed.indexOf(Math.min(...elapsed));
  return best >= 0 ? routes[best] : null;
}

console.log(pickFastest([{ id: "a", url: "https://example.com/a" }], [120]));
```

## 数学公式

行内公式：$E = mc^2$。

块级公式：

$$
\int_a^b f(x)\,dx = F(b) - F(a)
$$

## 提示块

:::tip
这是一个提示块。用 `:::` 语法可以写出 note / tip / important / caution / warning。
:::

## GitHub 卡片

下面是一张仓库卡片，打开页面时会自动加载并缓存仓库信息：

::github{repo="github/gitignore"}
