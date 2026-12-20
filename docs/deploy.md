# 部署指南

「Lineve」构建后是纯静态文件（`dist/`），可以放在任何静态托管服务上。下面四节分别给出 Cloudflare Pages、Vercel、GitHub Pages 与 Netlify 的完整设置。

## 通用准备

无论用哪个平台：

1. **先本地构建成功**：
   ```bash
   pnpm install
   pnpm build
   ```
   产物在 `dist/`。确认 `dist/index.html` 存在、本地 `pnpm preview` 能正常打开。
2. **设置站点地址 `SITE_URL`**：在托管平台的环境变量里填你的最终网址（如 `https://blog.example.com`，不要带结尾斜杠，也不要带路径；GitHub Pages 项目页除外，见该节）。不填会使用 `https://example.com`，RSS 与 sitemap 的链接会指错。
3. **构建环境**：推荐 Node.js 24 LTS（至少 22.23.4，这是当前 Astro 版本的要求）。`package.json` 已用 `packageManager` 固定 pnpm 9.14.4，平台一般会自动识别 pnpm；如果日志显示用了不匹配的 pnpm 版本，在环境变量里加 `PNPM_VERSION=9.14.4`。

### 环境变量

| 变量名 | 是否必需 | 说明 |
| --- | --- | --- |
| `SITE_URL` | 正式部署建议填写 | 最终站点地址，用于 RSS、sitemap 与绝对链接。`astro.config.mjs` 在构建时读取。 |
| `PUBLIC_SUPABASE_URL` | 可选 | 当前版本没有页面使用，仅保留给自行接入后端（如文章反应、留言板）时填写；不填不影响构建与页面。 |
| `PUBLIC_SUPABASE_ANON_KEY` | 可选 | Supabase 浏览器端 anon key，仅配合上一项与自行接入的后端功能；**绝不能填 service_role key**。 |
| `PUBLIC_AUTH_ORIGIN` | 可选 | 只有你接入了自己的统一账号服务才填。留空时账号相关入口不请求任何地址。 |
| `NODE_VERSION` | 视平台 | 部分平台用这个变量指定 Node 版本，填 `24`（见各平台小节）。 |

> 所有 `PUBLIC_` 开头的变量都会写进前端构建产物，任何人都能在浏览器里看到，**不要放密钥或私密令牌**。如果以后接入需要密钥的后端，请把密钥放在平台的服务端环境变量里，并只由后端函数读取，不要加 `PUBLIC_` 前缀。
>
> 本页所有平台都不需要配置 `pages` 目录、函数或数据库；纯静态构建设置即可。

---

## 一、Cloudflare Pages

适合希望免费、全球加速且配置简单的静态博客。仓库里的 `public/_headers` 在 Cloudflare Pages 上会自动生效（缓存与基础安全响应头），无需额外设置。

1. 登录 Cloudflare 控制台 → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**，选择你的主题仓库。
2. 构建设置：
   - **Framework preset**：选 **Astro**（或 None，手动填写下面两项）。
   - **Build command**：`pnpm build`
   - **Build output directory**：`dist`
   - **Root directory**：留空（仓库根目录）。
3. **Environment variables**（Production 与 Preview 都建议加）：
   - `NODE_VERSION` = `24`
   - `SITE_URL` = `https://你的域名`
   - 如自行接入了可选后端功能，再填对应的 `PUBLIC_AUTH_ORIGIN` 或 `PUBLIC_SUPABASE_URL`、`PUBLIC_SUPABASE_ANON_KEY`（Supabase 两个变量当前版本没有页面使用）。
4. 点击 **Save and Deploy**。首次构建约需 1–2 分钟，完成后会得到一个 `*.pages.dev` 地址。
5. 需要绑定自己的域名时，在项目的 **Custom domains** 里添加；绑定后把 `SITE_URL` 改成该域名并重新部署一次。

> 如果希望先不公开，Cloudflare Pages 项目默认可以关闭预览或配合访问策略；本项目本身是公开内容型站点，是否公开由你决定。

## 二、Vercel

1. 登录 Vercel → **Add New…** → **Project**，导入你的 Git 仓库。
2. 项目设置：
   - **Framework Preset**：**Astro**（或 Other）。
   - **Build Command**：`pnpm build`（覆盖默认值，确保包含 Pagefind 搜索索引生成）。
   - **Output Directory**：`dist`
   - **Install Command**：`pnpm install`
   - **Root Directory**：`./`
3. **Environment Variables**：
   - `NODE_VERSION` = `24`（或在项目 Settings → General → Node.js Version 里选 24.x）
   - `SITE_URL` = `https://你的域名`
   - 可选变量按需填写。
4. 点击 **Deploy**。构建完成后 Vercel 会给出 `*.vercel.app` 地址；在 **Domains** 里绑定自己的域名后，记得更新 `SITE_URL` 再部署。

> Vercel 的默认无障碍地址与路由可以正常承载带结尾斜杠的静态页面（本主题 `trailingSlash: "always"`）；无需添加 `vercel.json` 重写规则。

## 三、GitHub Pages

GitHub Pages 免费且与仓库集成，但它是**项目子路径**托管（除非仓库名就是 `<用户名>.github.io` 或绑定了自定义域名），需要同时修改 `base`。

### 1. 修改配置

编辑 `astro.config.mjs`：

```js
export default defineConfig({
  site: process.env.SITE_URL || "https://example.com",
  base: "/你的仓库名/",   // 若是 <用户名>.github.io 仓库或绑定自定义域名，保持 "/"
  // ...其余不变
});
```

部署时把 `SITE_URL` 设为：

- 项目页：`https://<用户名>.github.io/<仓库名>`（base 为 `/<仓库名>/`）
- 用户页或自定义域名：`https://<用户名>.github.io` 或 `https://你的域名`（base 为 `/`）

### 2. 添加工作流

在仓库里新建 `.github/workflows/deploy.yml`：

```yaml
name: Deploy to GitHub Pages

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: true

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with:
          version: 9.14.4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm build
        env:
          SITE_URL: https://<用户名>.github.io/<仓库名>
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist

  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
```

### 3. 开启 Pages

仓库 **Settings → Pages → Build and deployment → Source** 选 **GitHub Actions**。推送到 `main` 分支或在 Actions 里手动运行工作流即可；成功后站点地址是 `https://<用户名>.github.io/<仓库名>/`。

> 构建命令里的 `SITE_URL` 请替换成你的实际地址；工作流文件里的 `<用户名>`、`<仓库名>` 也要替换。若仓库默认分支不是 `main`，同步修改 `branches`。

## 四、Netlify

### 方式 A：连接 Git 仓库（推荐）

1. 登录 Netlify → **Add new site** → **Import an existing project**，选择你的仓库。
2. 构建设置：
   - **Build command**：`pnpm build`
   - **Publish directory**：`dist`
3. **Environment variables** → **Add a variable**：
   - `NODE_VERSION` = `24`
   - `SITE_URL` = `https://你的域名`
   - 可选变量按需填写。
4. 点击 **Deploy site**。完成后在 **Domain management** 绑定自己的域名并更新 `SITE_URL`。

### 方式 B：使用 `netlify.toml`

如果希望在仓库里固定构建设置，可在仓库根目录新建 `netlify.toml`（本主题默认不包含这个文件）：

```toml
[build]
  command = "pnpm build"
  publish = "dist"

[build.environment]
  NODE_VERSION = "24"
  # SITE_URL = "https://你的域名"
```

然后在 Netlify 导入仓库即可，环境变量中的 `SITE_URL` 建议仍在网页控制台填写。

> `public/_headers` 是 Cloudflare Pages 的语法，Netlify 默认不会读取；如果需要自定义响应头，请按 Netlify 的 `_headers` 规则自行调整 `public/_headers` 或删掉它。

## 部署后检查清单

- [ ] `src/config.ts` 里的占位文字（站名、副标题、简介、头像与社交链接）已换成你自己的内容。
- [ ] 占位图片已替换：`public/favicon.ico`、`public/apple-touch-icon.png`、`public/assets/images/avatar-placeholder.png`（头像）与 `public/assets/images/sample-cover.png`（示例封面）；不用的示例文章或图片可以一并删除。
- [ ] `package.json` 里的占位字段（`author`、`repository`、`homepage`、`bugs`）已改成你自己的信息（不需要的字段可以删除）。
- [ ] 仓库里没有真实邮箱、密钥或未公开信息。
- [ ] 首页、归档、关于页能打开，封面与头像正常显示（不是裂图）。
- [ ] 深色默认显示正常；页头主题按钮能在深色 / 跟随系统 / 浅色之间切换。
- [ ] 刷新文章页后，搜索能搜到文章（说明 `pagefind` 索引生成成功）。
- [ ] `SITE_URL` 正确：查看 `/rss.xml` 与 `/sitemap-index.xml` 里的链接是你的域名。
- [ ] 如果部署在子路径（GitHub Pages 项目页），CSS、JS 与 `/pagefind/` 都能加载，没有 404。
- [ ] 仓库里没有提交 `.env`、`dist/` 与 `node_modules/`。
- [ ] 推送代码前已把本仓库的 Git 提交邮箱改为 GitHub 的 noreply 地址（见 [CONTRIBUTING.md](../CONTRIBUTING.md)）。
