---
layout: post
title: "[测试] 一个小脚本：统计目录里的文件类型"
description: "中等长度，带一个代码块和一个列表。"
test: true
tags: [测试]
---

最近整理文件夹，想知道里面到底都是些什么类型的文件，于是写了一个很小的脚本。

## 思路

1. 遍历目录里的所有文件；
2. 取出扩展名，统一转成小写；
3. 用字典计数，最后按数量从大到小输出。

## 代码

```python
import sys
from collections import Counter
from pathlib import Path

def count_types(root):
    counter = Counter()
    for p in Path(root).rglob("*"):
        if p.is_file():
            counter[p.suffix.lower() or "(无扩展名)"] += 1
    return counter

if __name__ == "__main__":
    for ext, n in count_types(sys.argv[1]).most_common():
        print(f"{n:6d}  {ext}")
```

## 说明

没有扩展名的文件会被归为一类。隐藏文件夹也会被遍历，如果不想统计，可以在循环里加一个判断。

整个脚本不到二十行，够用了。
