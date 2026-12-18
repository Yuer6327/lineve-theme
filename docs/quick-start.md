# 快速上手

这份指南假设你**完全没用过 Astro**，只要会在终端里复制粘贴命令、会用文本编辑器改文件，就能在十几分钟内把博客跑起来。全程不需要服务器、数据库或任何账号。

## 准备环境

1. 安装 **Node.js**：推荐 24 LTS（最低 22.23.4，这是当前 Astro 版本的要求）。到 Node.js 官网下载安装包，一路下一步即可。装完在终端里确认：
   ```bash
   node -v
   ```
2. 安装 **pnpm**（本主题使用的包管理器，版本 9）：
   ```bash
   corepack enable
   corepack prepare pnpm@9.14.4 --activate
   ```
   如果 `corepack` 不可用，也可以运行 `npm install -g pnpm@9.14.4`。确认：
   ```bash
   pnpm -v
   ```
3. 准备代码：把主题仓库下载为 ZIP 解压，或克隆到本地（如果用了 GitHub 的「Use this template」功能，就是 fork 出来后的仓库）：
   ```bash
   git clone <你的仓库地址> my-blog
   cd my-blog
   ```
   后面的命令都在项目根目录（能看到 `package.json` 的那一层）里运行。

## 三步跑起来

### 第 1 步：安装依赖并启动预览

```bash
pnpm install
pnpm dev
```

终端会显示本地地址，通常是 `http://localhost:4321/`。用浏览器打开它，你会看到带示例文章、占位头像和占位横幅的示例站点。按 `Ctrl + C` 可以停止服务。

> 第一次 `pnpm install` 需要联网下载依赖包；之后可以离线开发。

### 第 2 步：改成你自己的站点

只需要改几个文件，都是纯文本，用任何编辑器（VS Code、记事本等）打开即可：

1. **`src/config.ts`**：把 `title`、`subtitle`、`tagline`、`homeOpening` 里的占位文字改成你的博客名与开场句；把 `profileConfig` 的 `name`、`bio`、`avatar`、社交链接改成你的信息。逐项解释见 [configuration.md](configuration.md)。
2. **替换图片与示例内容**：
   - 头像：用你的图片替换 `public/assets/images/avatar-placeholder.png`（或放到 `public/assets/images/` 并修改 `profileConfig.avatar`）。
   - 示例文章：`src/content/posts/` 里的三篇示例文章（`hello-world.md`、`markdown-showcase.md`、`mermaid-demo.md`）可以删除或改成你自己的文章；它们也正好演示了代码块、公式、Mermaid、GitHub 卡片等写法。
   - 关于页：编辑 `src/content/spec/about.md`。
   - 友链与项目：编辑 `src/config/links.ts`、`src/config/projects.ts`；不想要对应页面就从 `src/config.ts` 的 `navBarConfig` 里删掉那一项。
3. **`astro.config.mjs` 的站点地址**：覆盖层已经改成从环境变量 `SITE_URL` 读取（默认 `https://example.com`）。部署前往 `.env` 或托管平台的环境变量里填上你的真实地址，例如 `SITE_URL=https://blog.example.com`；这样 RSS、站点地图里的链接才正确。

改完后回到终端，如果 `pnpm dev` 还开着，保存文件页面会自动刷新。确认效果满意后继续下一步。

### 第 3 步：构建并部署

```bash
pnpm build
```

命令成功后，所有可部署的静态文件都生成在 `dist/` 目录里（包含搜索索引 `pagefind`）。你可以：

- 本地预览成品：`pnpm preview`（默认 `http://localhost:4321/`）。
- 或免费部署到 Cloudflare Pages、Vercel、GitHub Pages、Netlify 等托管平台，步骤见 [deploy.md](deploy.md)。

> 搜索功能依赖 Pagefind 索引，只有运行过 `pnpm build` 才能搜索；`pnpm dev` 下搜不到是正常的。站点地图 `/sitemap-index.xml` 也是生产构建（`pnpm build`）之后才生成，开发模式（`pnpm dev`）下访问它会返回 404，这是正常现象。

## 第一次写文章

最简单的做法是复制一篇示例文章作为模板，再改成你自己的内容：

```bash
cp src/content/posts/hello-world.md src/content/posts/my-first-post.md
```

（Windows PowerShell 可以用 `Copy-Item src\content\posts\hello-world.md src\content\posts\my-first-post.md`。）

然后打开新建的 `my-first-post.md`，修改开头两条 `---` 之间的 frontmatter（例如 `title`、`published`、`description`、`tags`、`category`）和正文。`title` 与 `published` 是必填的，其余字段按需使用；完整字段表见 [configuration.md](configuration.md#四文章与页面内容)。保存后首页与归档页就会多出这篇文章。

想放封面图？把你的图片放到 `public/` 下（例如 `public/assets/images/my-cover.png`），并在 frontmatter 写 `image: /assets/images/my-cover.png`（以 `/` 开头，相对 `public/`）。

## 常见问题

- **`pnpm install` 报错说只允许 pnpm**：请使用 `pnpm`，不要用 `npm install` 或 `yarn`。
- **端口 4321 被占用**：运行 `pnpm astro dev --port 4322`。
- **构建时提示找不到 `src/content/spec/about.md`**：关于页必须存在；请保留这个文件（内容可以改成你自己的），不要整个删掉 `src/content/spec/`。
- **页面样式或搜索没有更新**：先停掉 `pnpm dev` 再重新 `pnpm build` / `pnpm preview`；`dist/` 是旧产物时也可先删除 `dist/` 再构建。
- **改了 `banner` 没有出现横幅**：当前版式已去掉顶部横幅，这个配置只保留兼容，详见 [configuration.md](configuration.md)。
- **隐私相关**：天气与 GitHub 卡片会访问第三方服务，默认会发哪些请求、怎么关闭见 [privacy-and-network.md](privacy-and-network.md)。

## 下一步

- 想了解每个配置项：[configuration.md](configuration.md)
- 想了解界面与 Markdown 写法：[features.md](features.md)
- 想上线到公网：[deploy.md](deploy.md)
- 想接入评论、账号等后端功能：[roadmap.md](roadmap.md)
- 准备把仓库公开或推送：[CONTRIBUTING.md](../CONTRIBUTING.md) 里的提交邮箱提醒
