<h1 align="center">Lineve</h1>

<p align="center">
  <strong>安静、清晰、以文字为主的中文个人博客主题</strong><br />
  基于 <a href="https://astro.build">Astro</a> 与 <a href="https://github.com/saicaca/fuwari">Fuwari</a> 改造 · 纯静态 · 零后端即可运行
</p>

<p align="center">
  <a href="docs/quick-start.md">快速上手</a> ·
  <a href="docs/configuration.md">配置说明</a> ·
  <a href="docs/features.md">功能一览</a> ·
  <a href="docs/deploy.md">部署指南</a> ·
  <a href="#给-ai-编程助手">给 AI 编程助手</a>
</p>

![Lineve 主题预览](docs/preview.webp)

## 简介

Lineve 是一个为中文写作者准备的个人博客主题：安静、克制、把注意力还给文字。它默认使用深色界面，只保留一种不抢眼的强调色，用衬线正文、舒服的行高和充足的留白，让文章成为页面上唯一的主角。

主题基于 [Fuwari](https://github.com/saicaca/fuwari) 改造，构建结果是一份纯静态站点——不需要数据库、服务器或任何 API 密钥，放到任意静态托管平台就能上线。

## 特性

- **首页**：一篇精选文章打头，下面是按时间排列的文章列表与分页。
- **深色默认**：可在「深色 / 跟随系统 / 浅色」之间随时切换，选择会被记住。
- **阅读**：衬线正文、文章目录与高亮、封面与正文图片灯箱、分享与二维码、上一篇 / 下一篇。
- **侧栏**：个人资料、天气、可折叠的标签与分类；宽屏文章页收成右缘抽屉，窄屏直接排在正文下方。
- **写作**：代码块（复制、行号、折叠）、数学公式与可拖动滑块的函数图、Mermaid 图表、GitHub 仓库卡片与活跃度图、提示块。
- **体验**：无刷新切页、本地全文搜索、RSS 与站点地图、键盘与读屏友好、尊重「减少动态效果」。
- **开箱即用**：示例文章与占位图片随主题提供；评论、账号等需要后端的功能默认关闭，可按需接入。
- **可选小功能**：稍后再读等只用浏览器本地存储的小部件默认未挂载，需要时可按 [路线图与可选后端](docs/roadmap.md) 自行接回。

## 快速开始

需要 Node.js 22.23.4 或更高版本（推荐 24 LTS）和 pnpm 9。

```bash
pnpm install
pnpm dev      # 本地预览，默认 http://localhost:4321/
pnpm build    # 构建静态站点，输出到 dist/
```

第一次使用？看 [快速上手](docs/quick-start.md)，从安装、改配置到写第一篇文章，一步一步来。

## 上线前

- 把 `src/config.ts` 里的占位文字、头像与社交链接换成你自己的内容，并替换示例图片（见 [快速上手](docs/quick-start.md)）。
- 把 `package.json` 里的占位信息（作者、仓库地址）改成你自己的。
- 公开仓库前，按 [参与贡献](CONTRIBUTING.md) 设置 noreply 提交邮箱，避免真实邮箱进入公开历史。
- 部署完成后，按 [部署指南](docs/deploy.md) 的「部署后检查清单」逐项确认。

## 文档

面向使用者的详细说明都在 `docs/` 里：

- [快速上手](docs/quick-start.md)：从零安装、本地预览、改配置、写第一篇文章。
- [配置说明](docs/configuration.md)：站点信息、导航、侧栏、文章 frontmatter 与环境变量逐项解释。
- [功能一览](docs/features.md)：版式、主题、封面、侧栏、目录、代码块、公式、Mermaid、GitHub 卡片、天气等。
- [部署指南](docs/deploy.md)：Cloudflare Pages、Vercel、GitHub Pages、Netlify 的构建设置与检查清单。
- [隐私与第三方请求](docs/privacy-and-network.md)：默认会访问哪些外部服务，以及如何关闭或替换。
- [路线图与可选后端](docs/roadmap.md)：评论、账号、留言板等需要后端的功能如何接回自己的服务。
- [参与贡献](CONTRIBUTING.md)：反馈问题与提交改动的约定。

## 给 AI 编程助手

如果你是这个仓库里的 AI 编程助手（或正在配合 AI 助手修改主题），请先读这两份文档：

- [AGENTS.md](AGENTS.md)：项目入口——仓库结构、硬性规则、常用命令与完成改动后的验证要求。
- [配置参考（Agent 版）](docs/configuration.agent.md)：完整的配置参考——精确的键名与默认值、常见任务的配方、验证清单与排错表。

其余文档（[配置说明](docs/configuration.md)、[功能一览](docs/features.md)、[部署指南](docs/deploy.md)、[隐私与第三方请求](docs/privacy-and-network.md)、[路线图](docs/roadmap.md)、[参与贡献](CONTRIBUTING.md)）同样是修改时的事实依据。涉及配置项、部署方式或外部网络请求的改动，请同步更新对应文档。

## 隐私与许可

主题本身不包含作者服务器、统计脚本或账号系统；天气与 GitHub 相关组件会在访客浏览器里直接访问第三方服务，具体清单与关闭方法见 [隐私与第三方请求](docs/privacy-and-network.md)。

主题基于 [Fuwari](https://github.com/saicaca/fuwari) 修改，以 MIT 许可发布，保留上游的版权声明（见 [LICENSE](LICENSE)）。你用它创建的文章、图片与配置归你所有。欢迎通过 Issue 与 PR 参与改进，见 [参与贡献](CONTRIBUTING.md)。
