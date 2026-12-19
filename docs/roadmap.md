# 路线图与可选后端功能

「Lineve」v0 只包含**前端主题**：静态生成、无需数据库、无需服务器逻辑即可完整运行。博客系统常见的账号、评论、留言板、门禁文章、访问统计等功能需要后端配合，因此 v0 默认关闭或隐藏了这些入口，只保留前端页面代码与清晰的接入位置。

这份文档列出这些功能原来依赖什么、如何接回你自己的后端。所有方案都是建议，不是必需；你可以只用主题，也可以按需选择其中几项。

## 一、v0 不包含 / 默认关闭的功能

| 功能 | 依赖 | v0 中的表现 | 接入思路 |
| --- | --- | --- | --- |
| 评论系统 | 评论后端（原实现为 Twikoo）与配套代理 | 不配置 `commentConfig.twikoo` 时文章页不渲染评论区 | 见下文「评论」 |
| 统一账号 / 账户面板 | 登录服务、会话校验、头像映射接口 | 不包含账号后端；`PUBLIC_AUTH_ORIGIN` 留空时不会跳转到外部服务。账户面板组件文件仍在 `src/components/widget/`，需要时自行接回 `SideBar.astro` | 自建登录服务并实现 `GET /api/comment-identity` 等接口，并把 `AccountPanel` 接回 `SideBar.astro` |
| Issues 反馈页 | 数据库、`/api/issues` 系列接口 | 导航不提供入口，`/issues/` 仍可移除或保留占位 | 自己实现 Issues 接口后恢复页面与导航 |
| 说说 / 留言板 | 数据库（原实现为 Supabase `messages` 表） | 导航不提供入口 | 配置 `PUBLIC_SUPABASE_*` 并建表，或改成你自己的接口 |
| 文章反应 | 数据库（原实现为 Supabase `reactions` 表） | 当前版本文章页不渲染反应组件；相关前端脚本保留在 `Layout.astro` 中，但页面没有对应容器时不会发请求 | 配置 Supabase，或替换 `Layout.astro` 里的请求接口后自行接回组件 |
| 稍后再读 | 浏览器 `localStorage`（实际无需后端） | v0 默认未挂载：侧栏没有 `ReadLater` 小部件，文章页也没有收藏按钮（组件文件仍在仓库中） | 需要时恢复 `ReadLaterButton`（文章页）、侧栏 `ReadLater` 与 `/js/readlater.js` 即可，无需后端 |
| 门禁 / 受限文章 | 密码验证、登录态校验、内容权限过滤 | 不推荐在纯静态主题中使用；需要时只作为前端遮挡，并非安全边界 | 要真正保护内容，必须在构建前或服务端完成权限校验 |
| 在线人数、阅读量、运行时长 | 第三方计数服务或个人接口 | v0 隐藏 / 停用页脚与卡片上的计数占位 | 换成你自己的统计服务，或保留纯前端展示 |
| 评论质量门禁 | 评论代理函数与判定服务 | v0 不包含 | 如自建评论代理，可在提交前调用自己的判定接口 |
| `/api/geo` 定位代理 | 自己的 Functions / Worker | 自动定位默认关闭；在 `src/config.ts` 打开 `weatherConfig.autoLocate` 后，同域请求失败才会回退到浏览器直连第三方 IP 定位 | 见 [privacy-and-network.md](privacy-and-network.md) |
| 统一头像映射 | 登录服务与 `/api/comment-avatars` | 头像直接使用文章 / 评论平台返回的地址 | 可自建接口把评论邮箱哈希映射到统一头像 |

> 说明：具体哪些入口在你的导出里出现，以仓库中的 `src/config.ts`、`src/pages/` 与 `src/components/widget/SideBar.astro` 为准。纯静态主题可以只保留前面介绍的前端功能。

## 二、接入思路示例

### 1. 评论（Twikoo）

Twikoo 是轻量评论后端，前端只需一个部署好的服务地址。若你的主题版本仍保留 `src/config.ts` 中的 `commentConfig`：

```ts
export const commentConfig: CommentConfig = {
  twikoo: {
    envId: "https://your-twikoo.example.com/.netlify/functions/twikoo",
    // 可选：同域代理路径；没有自建代理时删掉这一项或留空
    // envPath: "/api/twikoo",
  },
};
```

- 不需要评论时，保持 `commentConfig = {}` 或删除 `twikoo` 字段，文章页会完全跳过评论区域。
- 如果启用了评论，评论后端会看到访客的评论内容、昵称、邮箱、IP 等；Twikoo 默认可能使用第三方头像服务。请在你的隐私说明中告知访客，并在自建 Twikoo 中配置头像来源。
- Twikoo 的前端 SDK 文件与样式应在你自己的静态资源里提供，不要依赖别人的站点。

### 2. 统一账号与头像

原实现通过几个同域接口串联登录身份、评论预填与头像：

- `GET /api/comment-identity`：返回 `{ loggedIn, username, mail, email, avatar, frame }`；未登录返回 `{ loggedIn: false }`。
- `POST /api/comment-avatars`：入参为邮箱哈希列表，返回 `{ 哈希: 头像地址 }`。
- 登录页与账户页地址通过 `PUBLIC_AUTH_ORIGIN` 配置。

想接入自己的系统时，实现这些接口并让它们读你的数据库即可。若不想做账号系统，无需接回侧栏的 `AccountPanel`（组件文件仍在 `src/components/widget/`）；评论也可以仅使用访客填写昵称与邮箱。

### 3. Issues 反馈页

`src/pages/issues.astro` 是前端页面，数据来自同域 `/api/issues`。接入时需要考虑最小权限、输入校验、防刷与数据清理；若没有后端，建议从导航中移除该入口并删除页面，避免出现空页面。

### 4. 说说 / 留言板与文章反应

这两项通过 Supabase REST 接口直接访问数据库，使用公开的 `PUBLIC_SUPABASE_URL` 与 `PUBLIC_SUPABASE_ANON_KEY`。接入步骤简述：

1. 创建 Supabase 项目，得到 URL 与 anon key，填入 `.env`。
2. 建立 `messages`、`reactions` 表（字段可参考前端代码中的读写字段）。
3. 为两张表开启 RLS，只开放必要的 `select` / `insert` / `delete` 策略；不要在实践中关闭 RLS。
4. 重新构建。不填变量时前端脚本会直接返回，不会产生控制台报错。

## 三、维护与升级

- 主题会继续打磨版式、无障碍、性能与文档。
- **v0.1 计划**：恢复 `check`、`type-check`、`lint`、`format` 脚本（需要先修复现有的类型错误与格式差异）。
- 欢迎提交真实使用中遇到的问题（附带可公开的最小复现）。
- 若你实现了稳定的通用后端接入方案，也欢迎以文档或可选模板的形式贡献，但请保持「默认不启用、不强制依赖第三方服务」的原则。
