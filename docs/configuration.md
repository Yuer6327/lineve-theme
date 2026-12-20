# 配置说明（人类版）

这是 **Lineve** 主题（包名与示例仓库名 `lineve-theme`）的配置说明。你不需要懂编程，只要会复制、粘贴、改文字，就能把示例站点变成自己的博客。

大部分设置都在 `src/config.ts` 一个文件里；另外几处分别在 `src/config/links.ts`（友链）、`src/config/projects.ts`（项目）、文章文件开头的说明区（frontmatter）、根目录的 `.env`（少量可选项）和 `astro.config.mjs`（站点地址）。改完任何一处，都可以运行 `pnpm dev` 看效果、运行 `pnpm build` 检查是否能正常生成。

> 如果你是 AI 编程助手，或者想一次看全所有字段与操作步骤，请看 [configuration.agent.md](configuration.agent.md)。

## 一、先认识要改的几种文件

- `src/config.ts`：站点名字、首页文案、导航、个人资料、目录、评论等总设置。
- `src/config/links.ts`：友链页里展示的朋友列表。
- `src/config/projects.ts`：项目页里展示的作品列表。
- `src/content/posts/`：每一篇文章是一个 `.md` 文本文件，文件开头用 `---` 包起来的部分写标题、日期、封面等。
- `src/content/spec/about.md`、`links.md`：关于页和友链页顶部的介绍文字。
- `public/assets/images/`、`public/banner/` 等：图片文件。替换占位图片时保持文件名不变最省事，也可以改路径。
- `.env`（自己新建，别提交到 Git）：站点地址等环境变量。
- `astro.config.mjs`：站点网址与部署子路径；通常只为了 GitHub Pages 才需要改。

下面按主题逐项说明怎么改。

## 二、站点名字与首页文案（`src/config.ts` 的 `siteConfig`）

在 `src/config.ts` 里找到 `export const siteConfig`，你会看到：

```ts
export const siteConfig: SiteConfig = {
  title: "Your Blog",
  subtitle: "你的副标题：一句话介绍这个站点",
  tagline: "记录与思考",
  homeOpening: { lead: "把想法，", accent: "慢慢写下来。" },
  homeEdition: "WRITING & MAKING",
  lang: "zh_CN",
  themeColor: { hue: 172, fixed: true },
  banner: {
    enable: true,
    src: "/banner/placeholder-banner.png",
    position: "center",
    credit: { enable: false, text: "", url: "" },
  },
  toc: { enable: true, depth: 2 },
  favicon: [{ src: "/favicon.ico" }],
};
```

- `title`：网站名称，显示在浏览器标签、RSS 订阅标题等地方。把 `"Your Blog"` 换成你的名字。
- `subtitle`：一句话介绍，用在搜索引擎与 RSS 的描述里。
- `tagline`：页头站名旁边的小副标题，越短越好。
- `homeOpening.lead` 与 `homeOpening.accent`：**已停用**。旧版首页大字的开场白；当前首页不再渲染开场白，修改这两项不会生效（字段保留仅为兼容旧配置）。
- `homeEdition`：**已停用**。旧版开场白旁的小号英文装饰字；当前首页不再显示，修改不会生效（字段保留仅为兼容旧配置）。
- `lang`：网页语言。中文站点保持 `"zh_CN"` 即可，也可选 `en`、`ja`、`ko` 等。修改 `siteConfig.lang` 后，文章开头单独写的 `lang` 会决定 Pagefind 搜索索引按哪种语言处理；示例文章没有写 `lang`，会自动跟随站点语言；如果你自己的文章写了 `lang`，修改站点语言时请把这些文章的 `lang` 一并改掉，否则搜索索引的语言会不一致。

### 外观与阅读设置

- `themeColor.hue`：旧版主题色相（0 到 360）。Lineve 新版式的主色来自样式文件，改这里不会改变界面强调色；要换主色请改 `src/styles/qijv/tokens.css` 里的 `--accent` 等颜色值。
- `themeColor.fixed`：保持 `true` 即可，表示不显示访客取色器。
- `toc.enable`：文章页右侧的目录是否显示；`true` 显示，`false` 关闭。
- `toc.depth`：目录收录到几级标题：`1` 只收大标题，`2` 收大标题和小标题，`3` 再收更小一级。
- `favicon`：浏览器标签上的小图标列表。每项有 `src`（放在 `public/` 里的路径）、可选的 `sizes`、可选的 `theme`（`light` 或 `dark`）。保持至少一项。
- `banner`：**保留的上游配置，当前 Lineve 版式不显示顶部横幅**。`enable`、`src`、`position`（`top`/`center`/`bottom`）和 `credit`（图片版权说明的 `enable`、`text`、`url`）改了也不会自动出现横幅；示例横幅图在 `public/banner/placeholder-banner.png`。

## 三、导航菜单（`src/config.ts` 的 `navBarConfig`）

页头和手机菜单里的链接来自 `navBarConfig.links`：

```ts
export const navBarConfig: NavBarConfig = {
  links: [
    LinkPreset.Home,       // 首页
    LinkPreset.Archive,    // 归档
    { name: "友链", url: "/links/", external: false },
    { name: "项目", url: "/projects/", external: false },
    LinkPreset.About,      // 关于
  ],
};
```

- 三个预设：`LinkPreset.Home`、`LinkPreset.Archive`、`LinkPreset.About`。
- 自己加一项就写 `{ name: "显示文字", url: "/站内路径/", external: false }`；外站链接把 `external` 改 `true` 并写完整网址。
- 想做成下拉菜单，就加 `children: [ { name: "子项", url: "...", external: false } ]`。
- 删除某一项，对应页面仍然存在，只是菜单里不再有入口。

## 四、个人资料与侧栏（`src/config.ts` 的 `profileConfig`）

```ts
export const profileConfig: ProfileConfig = {
  avatar: "/assets/images/avatar-placeholder.png",
  name: "Your Name",
  bio: "一句话简介",
  links: [
    { name: "GitHub", icon: "fa6-brands:github", url: "https://github.com/your-name" },
  ],
};
```

- `avatar`：侧栏头像。以 `/` 开头时表示 `public/` 里的文件；示例占位图是 `public/assets/images/avatar-placeholder.png`，直接用你的方形图片覆盖它即可，也可以改这里的路径。
- `name`、`bio`：显示的名字与简介，也会出现在页脚和文章作者信息里。
- `links`：社交链接。`name` 是文字，`url` 是网址，`icon` 是图标代码（主题自带 `fa6-brands`、`fa6-regular`、`fa6-solid` 三套，例如 `fa6-brands:github`、`fa6-solid:link`）。不需要社交链接就改成空数组 `[]`。

## 五、版权与代码块配色（`licenseConfig` 与 `expressiveCodeConfig`）

- `licenseConfig.enable`：是否在文章底部显示版权许可；默认 `false` 不显示。`name` 与 `url` 是许可名称和全文地址。
- `expressiveCodeConfig`：代码块的语法高亮配色。`theme` 用于浅色页面，`darkTheme` 用于深色页面。Lineve 的代码块在两种页面里都是深色底，所以两个值都应是深色主题名（默认 `"min-dark"` 与 `"github-dark-dimmed"`），不要换成浅底配色，否则字会看不清。

## 六、友链与项目

### 友链：`src/config/links.ts`

```ts
export const friendLinks: FriendLink[] = [
  {
    name: "Example Friend",
    url: "https://example.com/",
    description: "示例友链，请替换",
    avatar: "/assets/images/avatar-placeholder.png",
  },
];
```

`avatar` 可以写完整网址，也可以写 `public/` 里的路径（以 `/` 开头）。友链页上方的说明文字在 `src/content/spec/links.md`，可以直接改。不想显示友链页时，把 `navBarConfig.links` 里 `友链` 那一行删掉。

### 项目：`src/config/projects.ts`

`CATEGORY_LIST` 决定项目页分成哪些分类以及顺序，默认是 `["Studies", "Tools", "Games"]`；没写分类的项目会归到最后的 `Others`。每个项目在 `projects` 数组里：

```ts
{
  name: "Example Project",
  description: "一句话说明",
  category: "Tools",
  published: new Date("2025-01-01"),
  url: "https://example.com/your-project",
  github: "https://github.com/your-name/your-project",
  image: "/assets/images/sample-cover.png",
  tags: ["Astro", "Theme"],
  pinned: true,
}
```

`name`、`description`、`published` 必填；`category`、`url`、`github`、`image`、`tags`、`pinned`、`post`（关联文章路径）都可以省略。不需要项目页时从导航里删掉「项目」即可。

## 七、写文章（`src/content/posts/`）

在 `src/content/posts/` 新建一个 `.md` 文件，开头用两条 `---` 写信息：

```markdown
---
title: 我的第一篇文章
published: 2025-01-01
description: 一句话概括这篇文章。第二句会作为导语显示在首页。
tags: [随笔]
category: 生活
image: /assets/images/sample-cover.png
---

## 从这里开始写

正文内容……
```

必填只有两项：`title`（标题）和 `published`（发布日期）。其余常见可选项：

- `description`：摘要；第一句会在首页作为引句，后面的作为导语。
- `image`：封面图。以 `/` 开头表示 `public/` 里的文件；也可以把图片放在文章同目录，写 `image: "./cover.png"`。
- `tags`：标签数组；`category`：分类名称。
- `draft: true`：草稿，正式构建时不会展示。
- `pinned: true`：在列表里置顶。
- `updated`：更新日期（可选）。
- `lang`：单独指定这篇文章的语言（可选）。
- `aiRating`、`assets` 是内部保留字段，普通写文章不用填写。

文章正文里的标题请从 `##` 开始写，目录会自动收集它们。`password`、`access` 是受限文章用的字段，当前纯静态主题没有配套后端校验，普通文章不要填写。受限文章（`password` / `access`）不显示评论区：受限文章的评论读写需要服务端按路径做授权校验（例如自建评论代理），纯静态主题不包含这部分；请不要通过自建代理为受限文章开放评论，除非代理已对受限文章路径的评论读取和提交完成服务端授权。

## 八、环境变量（`.env`，可选）

根目录的 `.env.example` 列出了全部变量。把需要的填好后复制成 `.env` 或 `.env.local`；**这些文件不要提交到 Git**。所有变量都可以不填，不填也能构建：

| 变量名 | 作用 |
| --- | --- |
| `SITE_URL` | 你的最终网址，例如 `https://blog.example.com`（不要以 `/` 结尾）。用于生成 RSS、站点地图和绝对链接；不填会退回 `https://example.com`。 |
| `PUBLIC_SUPABASE_URL` | 只有你自己接入 Supabase 数据库（留言板、反应等）时才需要填。当前版本页面默认不使用它。 |
| `PUBLIC_SUPABASE_ANON_KEY` | 与上一项配套的公开浏览器端密钥；绝对不能填 `service_role` 密钥。 |
| `PUBLIC_AUTH_ORIGIN` | 只有你自己搭建统一登录 / 头像服务时才填；留空不会跳转到任何外部账号服务。 |

`astro.config.mjs` 里的站点地址读取 `SITE_URL`；如果部署到 GitHub Pages 的仓库子路径，还要把其中的 `base: "/"` 改成 `"/你的仓库名/"`。

## 九、功能开关

当前版本没有单独的「功能总开关」面板，实际能直接改的开关如下：

| 想做什么 | 改哪里 | 说明 |
| --- | --- | --- |
| 显示或隐藏文章目录 | `src/config.ts` → `siteConfig.toc.enable` | `false` 关闭；`siteConfig.toc.depth` 控制层级。 |
| 显示或隐藏版权许可 | `src/config.ts` → `licenseConfig.enable` | 默认 `false`。 |
| 开启评论 | `src/config.ts` → `commentConfig` | 默认 `{}` 表示不显示评论。接入自己的 Twikoo 后端后填 `twikoo: { envId: "你的后端地址" }`；可选 `region`（后端区域）、`lang`（界面语言）。`envPath` 只在你自建了同域代理时填写，否则不要写；`qualityGuard.enable` 需要配套的评论质量服务，当前版本没有，不要开启。 |
| 横幅开关 | `src/config.ts` → `siteConfig.banner.enable` | 保留字段，当前版式不渲染横幅，改变它不会有效果。 |
| 默认深浅色 | `src/constants/constants.ts` → `DEFAULT_THEME` | 默认 `DARK_MODE`（深色）；可改 `LIGHT_MODE` 或 `AUTO_MODE`。访客自己切换后的选择保存在浏览器里。 |
| 每页文章数 | `src/constants/constants.ts` → `PAGE_SIZE` | 默认 8。 |
| 天气是否自动定位 | `src/config.ts` → `weatherConfig.autoLocate` | 示例配置默认 `false`：打开页面不会自动定位，默认显示设置面板（「精确定位」按钮 + 占位文字为「搜索城市」的输入框）；改成 `true` 后打开页面会按网络地址（IP）粗略定位天气。访客随时可点「精确定位」用 GPS。 |
| 关闭天气小部件 | 没有配置开关；从 `src/components/widget/SideBar.astro` 移除 `Weather` 的引入与 `<Weather />` | 会同时去掉侧栏天气，属于改源码。 |
| 关闭 GitHub 镜像 | 没有配置开关；见 [privacy-and-network.md](privacy-and-network.md) | 不使用 GitHub 卡片 / 活跃度图语法就不会请求。 |

### 天气小部件（`weatherConfig.autoLocate`）

在 `src/config.ts` 里找到 `weatherConfig`，其中 `autoLocate` 是一个开 / 关选项（`true` 或 `false`），示例配置默认为 `false`：

- `autoLocate: false`（默认）：页面打开时不会自动定位，天气小部件默认显示设置面板：一个「精确定位」按钮，以及占位文字为「搜索城市」的输入框；访客仍然可以点「精确定位」，同意浏览器提示后用设备的 GPS 定位，或在输入框里搜索城市。
- `autoLocate: true`：页面一打开，会优先使用浏览器已授权的精确定位（访客之前点过同意时，页面会静默尝试 GPS）；没有权限或拿不到 GPS 时，再根据访客的网络地址（IP）粗略判断所在城市并显示当地天气。访客同样可以手动搜索城市，或点「精确定位」用 GPS。已经点过「精确定位」并留有缓存、或者刚授权成功时，会优先用 GPS / 缓存，而不是用 IP 定位代替 GPS。

默认关闭是为了避免在访客不知情时向第三方定位服务发送其 IP；打开后涉及哪些服务见 [privacy-and-network.md](privacy-and-network.md)。不管怎么设置，定位和天气结果都只缓存在访客自己的浏览器里。

## 十、改完后的检查

1. `pnpm dev` 本地预览，确认页面没有报错、深色和浅色都正常。
2. `pnpm build` 必须成功；产物在 `dist/`，可用 `pnpm preview` 预览成品。
3. 部署前把 `SITE_URL` 设成真实网址，并确认仓库里没有提交 `.env`、真实邮箱、密钥或不想公开的个人信息。
4. 更多界面功能与部署方法见 [features.md](features.md)、[deploy.md](deploy.md) 与 [quick-start.md](quick-start.md)。

## 十一、开发脚本

v0 导出版本只保留了 `dev`、`start`、`build`、`preview`、`astro` 这几个脚本。`check`、`type-check`、`lint`、`format` 暂时不提供，后续会在路线图里恢复；检查和验证请以 `pnpm build` 与在 `dist/` 中查找结果为准，不要依赖上述未提供的命令。
