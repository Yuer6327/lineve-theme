# Lineve

A quiet, typography-first Astro blog theme for writers. Built on top of Fuwari, it keeps the calm reading experience: dark by default, a single restrained accent colour, serif reading text, clean article layouts, code blocks, math, Mermaid diagrams, GitHub cards, and a responsive sidebar.

> 面向中文写作者的个人博客主题：安静、清晰、以文字为主。基于 [Fuwari](https://github.com/saicaca/fuwari) 改造，纯静态、零后端即可运行。

![预览占位图：替换为你的站点截图](docs/preview-placeholder.svg)

> 上面的图片是**预览占位图**。当你把主题部署成自己的博客后，把这张图换成你的真实截图即可（替换 `docs/preview-placeholder.svg` 的内容或在 README 里改链接）。

## 功能一览

- **开场白首页**：一句开场白、一篇主打文章、克制的文章列表与分页；安静、少装饰。
- **暗色默认与三档切换**：首次打开是深色；页头按钮与手机菜单可在「深色 / 跟随系统 / 浅色」间切换，选择保存在浏览器里。
- **阅读体验**：衬线正文、舒适的留白与行高、文章目录、目录高亮、上/下一篇、分享与二维码。
- **封面与图片**：文章封面、图片自动图注、懒加载曲线占位、点击打开灯箱。
- **侧栏**：桌面常驻、文章页收成右缘抽屉；含个人资料、天气、标签与分类。
- **Markdown 增强**：Expressive Code 代码块（复制按钮、行号、折叠）、KaTeX 数学公式、带滑块的数学图形、Mermaid 图表、提示块（admonitions）、GitHub 仓库卡片与活跃度图。
- **天气小部件**：侧栏天气默认手动搜索城市；在 `src/config.ts` 打开 `weatherConfig.autoLocate` 后可按网络位置粗略自动定位，访客也可随时点「精确定位」用 GPS；不需要时可直接移除。
- **单页式切页**：基于 Swup 的站内导航，带悬停预取、无障碍支持与 `prefers-reduced-motion` 适配。
- **搜索与订阅**：Pagefind 本地全文搜索、RSS、站点地图。
- **开箱即用**：所有示例文章、占位头像与占位图片都随主题提供；不需要后端、数据库或任何 API Key。
- **可选后端**：v0 只包含静态前端，评论、账号、留言板等需要后端的入口默认关闭或不提供入口，可按 [docs/roadmap.md](docs/roadmap.md) 自行接入；稍后再读只使用浏览器本地存储，不依赖后端。

> 全部界面与 Markdown 写法示例见 [docs/features.md](docs/features.md)。

## 三步上手

前提：已安装 **Node.js 22.23.4 或更高（推荐 24 LTS）** 与 **pnpm 9**（`corepack enable && corepack prepare pnpm@9.14.4 --activate`）。

```bash
# 1. 安装依赖并本地预览
pnpm install
pnpm dev            # 打开终端显示的本地地址（通常 http://localhost:4321/）

# 2. 按 docs/configuration.md 修改 src/config.ts、头像和示例文章

# 3. 构建静态站点
pnpm build          # 产物输出到 dist/，用 pnpm preview 可在本地预览
```

更一步一步的讲解（包括第一次改配置、写文章与常见问题）见 [docs/quick-start.md](docs/quick-start.md)。部署到 Cloudflare Pages / Vercel / GitHub Pages / Netlify 见 [docs/deploy.md](docs/deploy.md)。

## 文档

- [快速上手](docs/quick-start.md)：从零安装、预览、改配置、构建。
- [配置说明（人类阅读版）](docs/configuration.md)：逐项解释 `src/config.ts`、友链 / 项目配置、文章 frontmatter 与环境变量。
- [配置说明（Agent 版）](docs/configuration.agent.md)：面向 AI 编程助手的结构化配置参考。
- [AGENTS.md](AGENTS.md)：给 AI 编程助手的项目入口与工作约定。
- [功能说明](docs/features.md)：版式、主题、封面、侧栏、目录、代码块、公式、Mermaid、GitHub 卡片、天气等。
- [隐私与第三方请求](docs/privacy-and-network.md)：默认会访问的 Open-Meteo、gh-proxy 镜像与 wsrv，以及可选的自动定位和关闭 / 替换方法。
- [部署指南](docs/deploy.md)：四个平台的构建设置、输出目录与环境变量。
- [路线图与可选后端](docs/roadmap.md)：v0 不包含哪些后端功能、如何接回自己的服务。

## 隐私与网络提示

本主题不包含任何作者服务器、统计脚本或账号系统。但以下功能会在访客浏览器里直接访问第三方服务：

- 侧栏天气会访问 Open-Meteo；自动定位默认关闭（`weatherConfig.autoLocate: false`），打开后才会尝试公共 IP 定位服务（可自建 `/api/geo` 或移除天气小部件）。
- GitHub 卡片、头像与活跃度图会使用公共 gh-proxy 镜像与 wsrv.nl 图片代理（不使用这些语法就不会请求）。

哪些服务会看到什么、对应的关闭与替换方法，都写在 [docs/privacy-and-network.md](docs/privacy-and-network.md) 中，建议在公开站点前读一遍。

## 发布前检查

- 把 `src/config.ts` 里所有占位文字换成你自己的内容，不要把真实邮箱、密钥或未公开信息写进仓库。
- 把 `package.json` 里的占位字段（`author`、`repository`、`homepage`、`bugs`）改成你自己的信息（不需要的字段可以删除）。
- 替换占位图片：`public/favicon.ico`、`public/apple-touch-icon.png`、`public/assets/images/avatar-placeholder.png`（头像）与 `public/assets/images/sample-cover.png`（示例封面）；不用的示例文章或图片可以一并删除。
- 把本仓库的 Git 提交邮箱设为 GitHub 提供的 noreply 地址，避免真实邮箱出现在公开的提交历史里：
  ```bash
  git config user.email "<你的 GitHub 用户名>@users.noreply.github.com"
  ```
- 在 `.env` 或部署平台的环境变量里设置 `SITE_URL` 为你的最终域名。
- 运行 `pnpm build` 确认零环境变量也能构建成功。

## 致谢与许可

本项目基于 [Fuwari](https://github.com/saicaca/fuwari) 修改，保留了上游的 MIT 许可与版权声明（见 [LICENSE](LICENSE)，版权署名 Lineve contributors）。感谢 Fuwari 作者与所有贡献者，以及 Astro、Swup、Expressive Code、KaTeX、Mermaid、Pagefind、PhotoSwipe 等开源项目。

你基于本主题创建的内容（文章、图片、配置）归你所有；主题代码以 MIT 许可发布。欢迎通过 Issue 与 PR 参与改进，见 [CONTRIBUTING.md](CONTRIBUTING.md)。
