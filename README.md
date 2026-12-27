<h1 align="center">Lineve</h1>

<p align="center">
  <strong>安静、清晰、以文字为主的中文个人博客主题</strong><br />
  基于 <a href="https://astro.build">Astro</a> 与 <a href="https://github.com/saicaca/fuwari">Fuwari</a> 改造 · 纯静态 · 零后端即可运行
</p>

<p align="center">
  <a href="#相比-fuwari-新增了什么">新增功能</a> ·
  <a href="docs/quick-start.md">快速上手</a> ·
  <a href="docs/configuration.md">配置说明</a> ·
  <a href="docs/features.md">功能一览</a> ·
  <a href="docs/deploy.md">部署指南</a> ·
  <a href="#给-ai-编程助手">给 AI 编程助手</a>
</p>

![Lineve 主题预览](docs/preview.webp)

## 简介

Lineve 是一个为中文写作者准备的个人博客主题：安静、克制，以衬线正文、清晰层级和充足留白承载阅读。它在 Fuwari 的静态博客底座上重做版式，并补充写作、阅读与分享功能。

主题基于 [Fuwari](https://github.com/saicaca/fuwari) 改造，构建结果是一份纯静态站点，不需要数据库、服务器或任何 API 密钥，放到任意静态托管平台即可上线。

## 相比 Fuwari 新增了什么

以下只列 Lineve 在 Fuwari 之上新增或重做的部分；配置键、语法与使用细节请查文档，不在此展开。

**版式与阅读**

- 重做视觉与字体：`src/styles/qijv/tokens.css` 的 `--accent` 提供固定深紫色（#660974），界面采用灰阶、1px 实线与 0 圆角，无阴影、渐变或毛玻璃；正文与标题用衬线字体，代码用本地 JetBrains Mono。顶部横幅、取色器和 Roboto 被移除，`siteConfig.banner`、`themeColor.hue` 保留但不再生效。
- 新页头整合站名、`siteConfig.tagline` 副题、导航及搜索 / 主题 / 菜单；`navBarConfig.links` 的 `children` 支持下拉子菜单，窄屏菜单分为「页面 / 工具 / 主题 / 别处」，禁用 JS 仍有可用导航。
- 首页以第一篇公开文章为主打，其余文章采用紧凑行列表与分页；`description` 按首个句号、问号或叹号拆成引句与导语，引句最多 60 个字符，超出加省略号。
- 宽屏侧栏随页面滚动、内容少时吸顶，文章页收成支持键盘的右缘抽屉，窄屏内联；标签与分类按文章数排序，超过三行默认折叠、可展开。归档与关于页增加统一页头，另新增自定义 404 页和含版权、RSS、Sitemap、回到顶部的精简页脚。
- 新增默认深色、切换入口与防闪烁处理：`src/constants/constants.ts` 的 `DEFAULT_THEME` 默认深色，样式加载前即设好主题；页头按「深色 → 跟随系统 → 浅色」循环，手机菜单可三选一，选择存入 `localStorage.theme`，跟随系统会实时响应。

**新页面、订阅与天气**

- 新增友链页 `/links/`：数据与页顶说明分别位于 `src/config/links.ts`、`src/content/spec/links.md`；卡片支持外链、`public/`、本地头像及缺省首字，并在访客浏览器测量延迟，10 秒超时、失败自动重试一次，以指示灯标注状态。
- 新增项目页 `/projects/`：项目配置在 `src/config/projects.ts`，按分类分组，卡片支持封面、说明、域名、年份、置顶和文章 / GitHub / 访问链接；排序依次为置顶、有在线地址、发布时间。
- 新增 `/rss/<分类>.xml` 分类订阅（含未分类）；RSS 条目增加封面，正文图片与链接输出绝对地址，受限文章只保留标题与摘要，正文替换为提示。
- 新增 Open-Meteo 天气小组件，无需 API Key，显示温度、天气现象、湿度、风速、体感与城市；天气与定位分别缓存 24 小时、6 小时，仅保存在访客浏览器。`src/config.ts` 的 `weatherConfig.autoLocate` 默认 `false`，可手动搜索、精确定位或移除组件。

**写作与正文**

- 新增 Mermaid 与 `mathgraph` 代码块：Mermaid 渲染文件本地提供、切页后重绘并跟随深浅色；`mathgraph` 以 YAML 式配置声明滑块和表达式，JSXGraph 仅在用到时加载。
- 图片说明自动成为灰色小字图注，并新增懒加载、细线曲线占位和按显示宽度生成多档尺寸；正文最高一级标题自动提升为 H2，避免多个 H1。
- 新增 `pinned: true` 置顶（多篇按发布时间新到旧）、`assets` 附件列表（文件名、类型、大小）与 `aiRating`（1–4）AI 参与度标注。
- 分享按钮优先使用 `navigator.share`，不支持时复制链接并提示「已复制」；文章页可本地生成含标题、日期、简介和站点图标的二维码海报并复制图片，不请求第三方短链服务。
- 重做代码块外观与中文文案：深浅色页面均使用深色墨块、低饱和且保证对比度的高亮，语言名置于左上，复制与折叠提示中文化。

**GitHub 增强**

- 新增 GitHub 活跃度贡献图，按实际渲染宽度与设备像素比请求清晰图片，失败回退直连，深色模式自动反色。
- 为仓库卡片、头像与活跃度图新增直连、公共镜像、图片代理多线路竞速，按地区时区排序，记住 24 小时内最快线路；仓库信息在浏览器缓存 12 小时，头像失败自动换线。线路集中在 `src/scripts/github-routes.ts`，可替换或只保留直连。

**体验、性能与无障碍**

- 新增页头搜索面板与索引懒加载，Pagefind 仅在首次打开搜索时加载，支持方向键选择、回车打开、Esc 关闭。
- 无刷新切页新增悬停 / 触摸 / 聚焦预取、空闲批量预取与下一页样式提前注入，避免切页闪烁；慢网络点击后旧内容轻微调暗，浏览器前进 / 后退恢复滚动位置。
- 公式样式、图片灯箱与交互函数图按需加载，没有评论区的页面不下载评论脚本；灯箱新增文章封面支持。
- 新增跳到正文链接、原生 `<dialog>` 菜单、关闭浮层后焦点归还与可见焦点样式，并尊重「减少动态效果」。

**可选功能与底座**

- 评论可接入 Twikoo，默认 `commentConfig = {}` 不显示；`password` / `access` 仅能前端遮挡正文，不是安全边界，不推荐使用；稍后再读、文章反应与账号面板保留组件但默认未挂载。接入方法见 [路线图与可选后端](docs/roadmap.md)。
- `public/_headers` 仅是 Cloudflare Pages 响应头示例，不需要可删除。
- 底座升级为 Astro 7，内容配置改用 Content Layer；界面只保留简体中文与英文，并移除 `new-post` 等脚本。

亮 / 暗 / 跟随系统三档切换、Swup 无刷新切页、Pagefind 本地全文搜索、代码块的复制 / 行号 / 折叠 / 行内标记 / 终端与标签页框架、`::github{}` 仓库卡片和正文图片 PhotoSwipe 灯箱，均为 Fuwari 原有，Lineve 只做上述增强或外观重做。

Astro + Tailwind + Svelte 静态构建、文内目录、`:::` 提示块、KaTeX、RSS 全文输出、sitemap、robots.txt、版权许可块、阅读时间与字数、上一篇 / 下一篇、响应式布局及文章 JSON-LD 也继续沿用 Fuwari；逐项细节见 [功能一览](docs/features.md)。

## 快速开始

需要 Node.js 22.23.4 或更高版本（推荐 24 LTS）和 pnpm 9。

```bash
pnpm install
pnpm dev      # 本地预览，默认 http://localhost:4321/
pnpm build    # 构建静态站点，输出到 dist/
```

第一次使用？看 [快速上手](docs/quick-start.md)，从安装、改配置到写第一篇文章，一步一步来。示例文章与占位图片随主题提供，可以直接替换成自己的内容。

## 上线前

- 把 `src/config.ts` 里的占位文字、头像与社交链接换成你自己的内容，并替换示例图片（见 [快速上手](docs/quick-start.md)）。
- 把 `package.json` 里的占位信息（作者、仓库地址）改成你自己的。
- 公开仓库前，按 [参与贡献](CONTRIBUTING.md) 设置 noreply 提交邮箱，避免真实邮箱进入公开历史。
- 部署完成后，按 [部署指南](docs/deploy.md) 的「部署后检查清单」逐项确认。

## 文档

面向使用者的详细说明都在 `docs/` 里：

- [快速上手](docs/quick-start.md)：从零安装、本地预览、改配置、写第一篇文章。
- [配置说明](docs/configuration.md)：站点信息、导航、侧栏、文章 frontmatter 与环境变量逐项解释。
- [功能一览](docs/features.md)：版式、主题、封面、侧栏、目录、代码块、公式、Mermaid、GitHub 卡片、天气等功能的用法与细节。
- [部署指南](docs/deploy.md)：Cloudflare Pages、Vercel、GitHub Pages、Netlify 的构建设置与检查清单。
- [隐私与第三方请求](docs/privacy-and-network.md)：默认会访问哪些外部服务，以及如何关闭或替换。
- [路线图与可选后端](docs/roadmap.md)：评论、账号等可选功能如何接回自己的服务。
- [参与贡献](CONTRIBUTING.md)：反馈问题与提交改动的约定。

## 给 AI 编程助手

如果你是这个仓库里的 AI 编程助手（或正在配合 AI 助手修改主题），请先读这两份文档：

- [AGENTS.md](AGENTS.md)：项目入口——仓库结构、硬性规则、常用命令与完成改动后的验证要求。
- [配置参考（Agent 版）](docs/configuration.agent.md)：完整的配置参考——精确的键名与默认值、常见任务的配方、验证清单与排错表。

其余文档（[配置说明](docs/configuration.md)、[功能一览](docs/features.md)、[部署指南](docs/deploy.md)、[隐私与第三方请求](docs/privacy-and-network.md)、[路线图](docs/roadmap.md)、[参与贡献](CONTRIBUTING.md)）同样是修改时的事实依据。涉及配置项、部署方式或外部网络请求的改动，请同步更新对应文档。

## 隐私与许可

主题本身不包含作者服务器、统计脚本或账号系统；天气与 GitHub 相关组件会在访客浏览器里直接访问第三方服务，具体清单与关闭方法见 [隐私与第三方请求](docs/privacy-and-network.md)。

主题基于 [Fuwari](https://github.com/saicaca/fuwari) 修改，以 MIT 许可发布，保留上游的版权声明（见 [LICENSE](LICENSE)）。你用它创建的文章、图片与配置归你所有。欢迎通过 Issue 与 PR 参与改进，见 [参与贡献](CONTRIBUTING.md)。
