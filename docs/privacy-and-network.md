# 隐私与第三方网络请求

「Lineve」是静态站点：构建完成后只有 HTML、CSS、JavaScript 与图片，没有自己的服务器和数据库。但页面里有两个功能会在访客浏览器里直接访问第三方服务，另外 GitHub 相关组件为了防止部分网络环境下图片加载失败，会通过公共镜像下载。

本页说明**默认情况下会访问哪些第三方服务、它们能看到什么、如何关闭或替换**。所有清单都可以在仓库源码中搜索对应域名核实。

## 一、总览

| 功能 | 访问的服务 | 什么时候会请求 | 对方能看到什么 |
| --- | --- | --- | --- |
| 侧栏天气 | `api.open-meteo.com`、`geocoding-api.open-meteo.com` | 默认关闭自动定位时，刚打开首页不会请求 Open-Meteo；要等访客自己搜索城市、点「精确定位」，或把 `weatherConfig.autoLocate` 改成 `true` 并定位成功之后才会请求；转换中文城市名时也会请求 | 访客 IP（当然）、大致坐标（天气请求只发两位小数的经纬度，约 1 公里精度）、城市搜索词；不带 Cookie、不发送来源页 |
| 自动定位 | 先是同域 `/api/geo`，失败后尝试 `ipwho.is`、`ipinfo.io`、`api.ip.sb`、`get.geojs.io` | 默认不请求；在 `src/config.ts` 打开 `weatherConfig.autoLocate` 后，首次打开页面且没有缓存、没有已授权的浏览器精确定位时 | 访客 IP 与常规请求头；返回大致城市与经纬度。请求不带 Cookie、不发送来源页 |
| GitHub 头像 / 仓库卡片 / 活跃度图 | `gh-proxy.org` 的多个子域（`hk.`、`v4.`、`cdn.`、主域、`edgeone.`）、`wsrv.nl`、`api.github.com`、`avatars.githubusercontent.com`、`github.com`、`ghchart.rshah.org` | 文章里出现 GitHub 卡片、GitHub 头像或活跃度图，且直连失败或按线路顺序竞速时 | 访客 IP 与请求头；镜像与图片代理还会看到被代理的原始 GitHub 地址（活跃度图会带上用户名与尺寸）；GitHub 直连时看到访客 IP |
| 友链延迟检测 | 你在 `src/config/links.ts` 里填写的友链站点 | 访客打开友链页时，逐个对友链地址发一个 `no-cors` 探测请求 | 友链站点能看到访客 IP、请求时间与浏览器发出的基本请求头（跨站引用来源地址受浏览器默认策略限制，通常只带本站根地址） |
| 评论（可选，v0 默认不启用） | 你配置的 Twikoo 后端，及其配置的头像服务 | 访客打开带评论区的文章并加载评论时 | 评论内容、昵称、邮箱、IP、浏览器信息等，取决于你的后端配置 |
| Supabase 相关功能（可选，当前版本没有页面使用） | 你配置的 `PUBLIC_SUPABASE_URL` 所指项目 | 仅保留给自行接入后端后使用；当前版本页面不会发起请求 | 访客 IP 与提交的内容；anon key 是公开的浏览器端密钥 |
| 评论 / 账号接口（仅自建后端时） | 你自己域名下的 `/api/*` | 对应功能启用时 | 由你自己的后端决定，主题不向第三方转发 |

> **自动定位默认关闭**：主题默认不自动定位（`weatherConfig.autoLocate: false`），这是为了减少默认情况下向第三方定位服务暴露访客 IP；需要时可在 `src/config.ts` 里把 `weatherConfig.autoLocate` 改成 `true` 打开。访客仍可主动点「精确定位」用浏览器 GPS。

除此之外：

- **友链延迟检测**：友链页会主动探测每个友链的可达性以显示延迟指示灯。没有友链或删除友链页时不会发请求。不想发这些探测请求时，可在 `src/layouts/Layout.astro` 中搜索 `friend-link-card` / `data-latency-url` 相关初始化代码并停用（或把 `src/config/links.ts` 清空）。这些请求由访客浏览器直接发往友链站点，主题作者不经手。
- 字体、图标、KaTeX、Mermaid、JSXGraph、搜索索引都由构建产物本地提供，**不使用第三方 CDN 字体或脚本**。
- v0 默认不包含站点统计（如 Umami）、会话录制（如 Clarity）、评论质量门控或个人统计脚本。
- 托管平台（Cloudflare Pages、Vercel、GitHub Pages、Netlify 等）作为网站服务器，仍会按其自身日志政策看到访客 IP 与访问记录，这是任何网站都不可避免的。

本地会用到 `localStorage` 保存主题模式、天气与定位缓存、GitHub 卡片与竞速结果缓存等；这些数据留在访客自己的浏览器里，不会上传到主题作者处（主题没有作者服务器）。

## 二、天气与自动定位

### 会看到什么

1. **IP 定位**：自动定位打开时会发生；或者关闭自动定位但访客主动点「精确定位」且授权成功、本地又没有城市名缓存时，也会请求一次 IP 定位服务来取城市名（只是给 GPS 坐标配一个人类可读的地名，不是用 IP 定位代替 GPS）。自动定位打开时，天气小部件首次打开，如果浏览器里没有有效缓存，且访客没有已授权的精确定位权限，会先请求同域的 `/api/geo`（v0 没有后端，该请求通常 404 并被忽略），随后按竞速/记忆顺序尝试第三方 IP 定位服务：
   - `https://ipwho.is/?lang=zh-CN`
   - `https://ipinfo.io/json`
   - `https://api.ip.sb/geoip`
   - `https://get.geojs.io/v1/ip/geo.json`

   它们根据访客 IP 返回大致城市与经纬度。请求使用 `credentials: "omit"` 与 `referrerPolicy: "no-referrer"`，不携带你的 Cookie，也不把当前页面地址发给对方。

   浏览器控制台里看到同域 `/api/geo` 的 404 是预期现象：静态站没有这个接口，随后会改用上面的第三方定位服务。
2. **天气查询**：把经纬度发给 `https://api.open-meteo.com/v1/forecast`，坐标会四舍五入到两位小数（约 1 公里），请求当前温度、湿度、天气代码、风速与体感温度。无需 API Key。
3. **城市搜索 / 中文名转换**：向 `https://geocoding-api.open-meteo.com/v1/search` 发送访客输入的搜索词（至少 2 个字符，300ms 防抖），或把英文城市名换成中文名。同样不带 Cookie、不带来源页。
4. **浏览器精确定位**：访客主动点击侧栏「设置」→「精确定位」时，浏览器才会弹出授权提示；打开自动定位且访客**已经授权**过定位权限时，页面加载也会静默尝试。拒绝授权不影响使用，会回到手动搜索城市（打开自动定位时也可退回 IP 定位）。精确定位得到的坐标保存在浏览器本地（原始坐标不发给 IP 定位服务），但发往 Open-Meteo 的天气请求同样只保留两位小数。
5. **本地缓存**：定位结果缓存 6 小时（键名 `weather-geo-v2`），天气结果缓存 24 小时并在后台刷新（键名 `weather_data`）。缓存只保存在当前浏览器。

### 如何关闭或替换

- **完全关闭天气小部件**：编辑 `src/components/widget/SideBar.astro`，移除（或注释掉）`import Weather from "./Weather.astro";` 与 `<Weather />`。这样不会发起任何天气或定位请求。
- **不用第三方 IP 定位**：自己部署一个同域接口 `GET /api/geo`，返回形如：
  ```json
  { "success": true, "latitude": 30.0, "longitude": 120.0, "city": "示例城市", "country": "示例国家" }
  ```
  页面会先请求它（2500ms 超时）；成功即直接使用，不再访问第三方 IP 服务。你的后端可以通过托管平台提供的请求头（如 `CF-Connecting-IP`）判断位置，或查自己的数据库。注意只返回城市级大致位置，不要记录访客精确坐标。
- **替换定位线路**：第三方 IP 定位列表在 `src/scripts/weather-geo.ts` 的 `GEO_ROUTES` 常量里，可以改成你自己的服务地址或删掉不想用的线路。
- **替换天气 / 地理编码接口**：接口地址在 `src/components/widget/Weather.astro` 顶部（`WEATHER_API` 与 `GEOCODING_API`）以及 `src/scripts/weather-geo.ts` 中的 `GEOCODING_API`。换成你自己的 API 时注意返回字段需与当前解析逻辑一致（见这两个文件）。
- **只保留手动搜索城市**：示例配置默认已是这种模式（`src/config.ts` 的 `weatherConfig.autoLocate: false`），打开页面时不会自动发起 IP 定位；如果你之前打开过，把它改回 `false` 即可。访客仍可主动点「精确定位」用浏览器 GPS。

## 三、GitHub 卡片、头像与活跃度图

GitHub 相关资源在部分网络环境下直连较慢或不可达，所以主题内置了「多线路竞速」：

- 镜像节点来自 gh-proxy 公共实例：`hk.gh-proxy.org`、`v4.gh-proxy.org`、`cdn.gh-proxy.org`、`gh-proxy.org`、`edgeone.gh-proxy.org`。
- 图片与活跃度图还会用到 `wsrv.nl`（图片缩放/格式转换代理）。
- 头像地址来自 `avatars.githubusercontent.com/u/<数字>?v=4&s=<尺寸>` 或 `github.com/<用户名>.png`；仓库信息来自 `api.github.com/repos/<owner>/<repo>`；活跃度图来自 `ghchart.rshah.org/<用户名>`。

### 会看到什么

- **镜像节点与 wsrv.nl**：能看到访客 IP、常规请求头（含浏览器 UA），以及被代理的原始 GitHub 地址；活跃度图请求还带用户名与目标宽度。它们看不到你的 Cookie，但请求默认由浏览器直接发出。
- **GitHub 官方域名**：直连线路成功时，GitHub 看到访客 IP；走镜像时 GitHub 看到的是镜像服务器的 IP。
- **本地缓存**：仓库信息缓存 12 小时（键名 `qj-gh-card:<owner/repo>`），线路胜出/失败记忆保存在 `localStorage` 的 `qj-route:*` 键里（不会在会话之间上传）。

### 如何关闭或替换

- **不展示就不请求**：不写 `::github{repo="owner/repo"}` 指令、不插入 GitHub 头像图片、不添加 `data-gh-chart` 活跃度图，页面就不会访问任何 GitHub 线路。GitHub 卡片是文章里的可选语法，不是全站必需功能。
- **替换为自己的镜像**：编辑 `src/scripts/github-routes.ts` 中的 `PROXY_NODES` 与 `WSRV_ENDPOINT`。若把镜像换成自己的域名，还要同步更新 `src/scripts/github-card.ts` 里的 `AVATAR_HOSTS` 白名单（否则卡片头像地址会被安全检查拒绝）。同时确认你的镜像不会记录访客 IP 日志，或在隐私说明中披露。
- **只用 GitHub 直连**：如果你面向的网络环境可以稳定访问 GitHub，可修改 `src/scripts/github-routes.ts` 的线路拼装逻辑，只保留直连线路（即 `direct`），并去掉镜像与 `wsrv` 路由。注意其他函数（头像、仓库、活跃度图）的排序逻辑也要一起改，否则会访问到未列出的主机。改动后请用目标网络环境自查头像、卡片、活跃度图是否仍能显示。
- **排除某些线路**：在路由数组里删掉对应节点即可；例如只想去掉其中一个镜像子域，就从 `PROXY_NODES` 中删除那一项，并同步调整 `AVATAR_HOSTS`。

## 四、可选功能与站点自己的隐私说明

如果你启用了评论、Supabase、账号、统计等可选功能，请在自己的站点上补充隐私说明，至少写明：

- 你收集哪些数据（评论内容、邮箱、IP 等）、存在哪里、保存多久。
- 是否使用第三方头像服务（如 WeAvatar、Gravatar）、评论后端（如自建 Twikoo）和统计服务。
- 如何联系你删除数据。

主题本身不代替你履行这些告知义务。
