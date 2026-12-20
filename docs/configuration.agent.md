# Lineve Theme — Agent Configuration Guide

## 1. Purpose and scope

Lineve (package and example repository `lineve-theme`) is a static Astro 7 blog theme based on Fuwari. This guide is the executable reference for AI coding agents configuring or maintaining a Lineve site. All statements below were checked against `theme-export/overlay/src/config.ts`, `src/config/links.ts`, `src/config/projects.ts`, `src/types/config.ts`, `src/content.config.ts`, `astro.config.mjs` and `.env.example`.

Scope: site personalization, content, navigation, assets, environment, local build and deployment. The theme has no backend in v0 (no comments server, account service, analytics, database pages); do not assume backend endpoints exist.

Human-facing companion: [configuration.md](configuration.md). Feature details: [features.md](features.md). Deployment details: [deploy.md](deploy.md). Privacy/network behavior: [privacy-and-network.md](privacy-and-network.md).

## 2. Files you may modify vs. must not modify

### May modify (for site configuration)

- `src/config.ts` — site identity, theme/reading options, navigation, profile, license, code-block themes, comments (`commentConfig`).
- `src/config/links.ts` — `friendLinks`.
- `src/config/projects.ts` — `CATEGORY_LIST`, `projects`.
- `src/content/posts/**` — posts (`.md`/`.mdx`); `src/content/spec/about.md` and `src/content/spec/links.md` — required about/links page content.
- `public/assets/**`, `public/banner/**`, `public/favicon*` — replace placeholder images/icons (use neutral/self-owned assets).
- `.env`, `.env.local` — local-only configuration; never commit or print values. `.env.example` may be edited for documentation only.
- `src/constants/constants.ts` — `DEFAULT_THEME`, `PAGE_SIZE`; `src/styles/qijv/tokens.css` — accent colors.
- `src/components/widget/SideBar.astro`, `src/components/widget/Weather.astro`, `src/scripts/github-routes.ts` — only when a recipe explicitly requires source changes (e.g. disabling weather).
- `astro.config.mjs` — `site` is driven by `SITE_URL`; edit `base` only for subpath hosting (e.g. GitHub Pages project site).

### Do not modify (derived, generated, lock, secrets)

- **Derived files** produced by the upstream export/sync tooling: `astro.config.mjs`, `package.json`, `src/components/Footer.astro`, `src/components/widget/SideBar.astro`, `src/layouts/Layout.astro`, `src/pages/posts/[...slug].astro`, `src/pages/rss.xml.ts`, `src/pages/rss/[category].xml.ts`. Treat them as read-only unless a recipe explicitly requires an edit; keep edits minimal and report them so the maintainer can port them to the source repository (otherwise the next sync may overwrite them). Do not use them for per-site personalization that belongs in config/content/assets.
- **Generated files/directories**: `dist/**` (including `dist/pagefind/**`), `.astro/**`, `node_modules/**`, `public/mermaid.min.js`, `public/qrcode.min.js`, `functions/api/_post-access-manifest.gen.ts` (if created). Never hand-edit; regenerate via scripts/build.
- **Lockfile**: `pnpm-lock.yaml` — never edit manually. Change dependencies only with `pnpm add` / `pnpm remove` / `pnpm install`.
- **Secrets/private files**: never commit `.env`, `.env.local`, `.env.production`, `.dev.vars`, tokens, keys, or personal data; never print their values.

## 3. Hard constraints

- Node.js **>= 22.23.4** (24 LTS recommended); package manager **pnpm only**, pinned to `pnpm@9.14.4` (`corepack enable && corepack prepare pnpm@9.14.4 --activate`). Do not use npm or yarn (`preinstall` enforces pnpm).
- No personal information in tracked files, examples, screenshots, commits, or test fixtures: use placeholders (`Your Blog`, `Your Name`, `your-name`, `example.com`, `you@example.com`).
- Build command: `pnpm build` (runs copy scripts, `astro build`, `copy-vault`, `pagefind --site dist`). Output: `dist/`.
- Available package scripts in v0 export: only `dev`, `start`, `build`, `preview`, `astro`. `check`, `type-check`, `lint`, `format` are not provided in v0 and will return in the roadmap; do not run or depend on them — use `pnpm build` plus `dist/` inspection for validation.
- Never commit `dist/`, `.astro/`, `node_modules/`, `.env*` values; never skip hooks or force-add ignored files.
- Preserve upstream Fuwari MIT license and copyright in `LICENSE`.
- Keep changes minimal and scoped to the task; never rewrite unrelated files. No backend assumptions in v0.

## 4. Settings reference (complete key table)

Paths in `src/config.ts` use the exported object names. Types are TypeScript types from `src/types/config.ts`; "default" is the overlay/default value.

### 4.1 `src/config.ts`

| Setting | Key path | Type | Default | Effect |
| --- | --- | --- | --- | --- |
| Site title | `siteConfig.title` | `string` | `"Your Blog"` | Browser title, RSS title, page metadata. |
| Site subtitle | `siteConfig.subtitle` | `string` | `"你的副标题：一句话介绍这个站点"` | Site description / RSS description. |
| Header tagline | `siteConfig.tagline` | `string` | `"记录与思考"` | Small subtitle beside site mark in header. |
| Home opening lead | `siteConfig.homeOpening.lead` | `string` | `"把想法，"` | Deprecated / no effect: the homepage no longer renders the opening heading (HomeIntro was removed); field kept for config type compatibility. |
| Home opening accent | `siteConfig.homeOpening.accent` | `string` | `"慢慢写下来。"` | Deprecated / no effect: same as above; changing it does not change the homepage. |
| Home edition label | `siteConfig.homeEdition` | `string` | `"WRITING & MAKING"` | Deprecated / no effect: the homepage no longer renders this label; field kept for config type compatibility. |
| Site language | `siteConfig.lang` | `"en" \| "zh_CN" \| "ja" \| "ko" \| "es" \| "th" \| "vi" \| "tr" \| "id"` | `"zh_CN"` | `<html lang>` and RSS language; UI copy is mainly Simplified Chinese. Also sets Pagefind index language for posts whose frontmatter omits `lang`; frontmatter `lang` overrides it per post. Example posts omit `lang` (follow site language); if you set `lang` in your own posts, update those values when changing `siteConfig.lang`. |
| Legacy accent hue | `siteConfig.themeColor.hue` | `number` | `172` | Injects `--hue`; does not change Lineve accent color (edit `src/styles/qijv/tokens.css` instead). |
| Hide color picker | `siteConfig.themeColor.fixed` | `boolean` | `true` | `true` hides visitor color picker; keep `true`. |
| Banner enable | `siteConfig.banner.enable` | `boolean` | `true` | Reserved Fuwari field; Lineve layout does not render a banner, so changing it has no visible effect. |
| Banner image | `siteConfig.banner.src` | `string` | `"/banner/placeholder-banner.png"` | Banner image path (`/`-prefixed = `public/`, otherwise relative to `src/`); not rendered in current layout. |
| Banner position | `siteConfig.banner.position` | `"top" \| "center" \| "bottom"` (optional) | `"center"` | Object position if a banner component is added. |
| Banner credit enable | `siteConfig.banner.credit.enable` | `boolean` | `false` | Show credit text if banner is rendered. |
| Banner credit text | `siteConfig.banner.credit.text` | `string` | `""` | Credit text. |
| Banner credit URL | `siteConfig.banner.credit.url` | `string` (optional) | `""` | Credit link. |
| TOC enable | `siteConfig.toc.enable` | `boolean` | `true` | Show article table of contents. |
| TOC depth | `siteConfig.toc.depth` | `1 \| 2 \| 3` | `2` | 1 = H2 only; 2 = H2–H3; 3 = H2–H4. |
| Favicons | `siteConfig.favicon` | `Favicon[]` | `[{ src: "/favicon.ico" }]` | Each item: `src: string` (required), `theme?: "light" \| "dark"`, `sizes?: string`. |
| Nav links | `navBarConfig.links` | `(NavBarLink \| LinkPreset)[]` | Home, Archive, links `/links/`, projects `/projects/`, About | Header/mobile menu. `LinkPreset` values: `LinkPreset.Home`, `LinkPreset.Archive`, `LinkPreset.About`. `NavBarLink`: `name: string`, `url: string`, `external?: boolean`, `children?: NavBarLink[]`. |
| Profile avatar | `profileConfig.avatar` | `string` (optional) | `"/assets/images/avatar-placeholder.png"` | `/`-prefixed = `public/`, otherwise relative to `src/` (or absolute URL). |
| Profile name | `profileConfig.name` | `string` | `"Your Name"` | Sidebar/footer/author name. |
| Profile bio | `profileConfig.bio` | `string` (optional) | `"一句话简介"` | One-line bio. |
| Profile links | `profileConfig.links` | `{ name: string; url: string; icon: string }[]` | GitHub placeholder | Social links; `icon` uses bundled `fa6-brands` / `fa6-regular` / `fa6-solid` icon names. |
| License enable | `licenseConfig.enable` | `boolean` | `false` | Show license block under posts. |
| License name | `licenseConfig.name` | `string` | `"CC BY-NC-SA 4.0"` | License label. |
| License URL | `licenseConfig.url` | `string` | `"https://creativecommons.org/licenses/by-nc-sa/4.0/"` | License link. |
| Light code theme | `expressiveCodeConfig.theme` | `string` | `"min-dark"` | Code syntax theme on light pages (must remain dark-background). |
| Dark code theme | `expressiveCodeConfig.darkTheme` | `string` | `"github-dark-dimmed"` | Code syntax theme on dark pages (must remain dark-background). |
| Comment service | `commentConfig.twikoo` | `TwikooConfig` (optional; `commentConfig` default `{}`) | absent (comments off) | Presence enables comments. `TwikooConfig`: `envId: string` (required endpoint), `envPath?: string` (same-origin proxy path; do not set without a proxy), `region?: string`, `lang?: string`, `qualityGuard?: { enable: boolean }` (keep `false` in v0; no guard backend). |
| Weather auto-locate | `weatherConfig.autoLocate` | `boolean` | `false` | Controls whether the sidebar weather widget auto-locates on page load. When `true`, it first tries precise GPS silently if the browser has already granted geolocation permission, and only falls back to coarse IP-based geolocation (same-origin `/api/geo`, then public IP services) when GPS is unavailable; when `false` (export default), the widget shows the settings panel by default (「精确定位」 button `#weather-geolocate-btn` + city search input `#weather-city-input`, placeholder 「搜索城市」); visitors can still click 「精确定位」 to use precise GPS location. |

### 4.2 Other configuration files

| Setting | File | Key path | Type | Default | Effect |
| --- | --- | --- | --- | --- | --- |
| Friend links | `src/config/links.ts` | `friendLinks[]` | `{ name: string; url: string; description: string; avatar?: string }[]` | one Example Friend with placeholder avatar | Cards on `/links/`; `avatar` accepts URL, `/`-prefixed `public/` path, or `src/`-relative path. |
| Project categories | `src/config/projects.ts` | `CATEGORY_LIST` | readonly tuple of strings | `["Studies", "Tools", "Games"]` | `/projects/` section order; uncategorized goes to `Others` last. |
| Projects | `src/config/projects.ts` | `projects[]` | `{ name: string; description: string; category?: ProjectCategory; published: Date; url?: string; github?: string; image?: string; tags?: string[]; pinned?: boolean; post?: string }` | one Example Project | Project cards. `name`, `description`, `published` required; `category` must be in `CATEGORY_LIST`. |
| Default theme | `src/constants/constants.ts` | `DEFAULT_THEME` | `LIGHT_MODE \| DARK_MODE \| AUTO_MODE` | `DARK_MODE` | First-visit theme; visitor choice is stored in `localStorage.theme`. |
| Page size | `src/constants/constants.ts` | `PAGE_SIZE` | `number` | `8` | Posts per home page. |
| Accent colors | `src/styles/qijv/tokens.css` | `--accent`, `--accent-hover`, `--selection` (light; dark under `:root.dark`) | CSS color | Lineve palette | Main accent color; keep text contrast >= 4.5:1. |
| Site URL | `astro.config.mjs` / env | `site` (from `SITE_URL`) | `string` | `https://example.com` | Canonical URL, RSS, sitemap; set `SITE_URL` at build time. |
| Base path | `astro.config.mjs` | `base` | `string` | `"/"` | Set `"/<repo>/"` for GitHub Pages project sites; keep `"/"` otherwise. |
| Auth origin | `astro.config.mjs` / env | `vite.define["import.meta.env.PUBLIC_AUTH_ORIGIN"]` (from `PUBLIC_AUTH_ORIGIN`) | `string` | `""` | Only for a self-hosted account service; empty is safe. |

### 4.3 Environment variables (`.env.example`, all optional)

| Variable | File | Type | Default | Effect |
| --- | --- | --- | --- | --- |
| `SITE_URL` | `.env` / build env | `string` (URL, no trailing slash) | `https://example.com` | Final site URL used by `astro.config.mjs` for RSS/sitemap/canonical. |
| `PUBLIC_SUPABASE_URL` | `.env` / build env | `string` | empty | Reserved for self-wired Supabase features; v0 pages do not use it. Not needed for build. |
| `PUBLIC_SUPABASE_ANON_KEY` | `.env` / build env | `string` | empty | Public browser anon key paired with above; never `service_role`. |
| `PUBLIC_AUTH_ORIGIN` | `.env` / build env | `string` | empty | Base origin for a self-hosted login/account service; empty disables external redirects. |

### 4.4 Post frontmatter (`src/content/posts/*.md`, schema in `src/content.config.ts`)

| Key | Required | Type | Default | Effect |
| --- | --- | --- | --- | --- |
| `title` | **yes** | `string` | — | Post title. |
| `published` | **yes** | date string (`YYYY-MM-DD`) | — | Publication date. |
| `updated` | no | date | none | Updated date shown when different. |
| `draft` | no | `boolean` | `false` | Excluded from production build when `true`. |
| `pinned` | no | `boolean` | `false` | Pin near top of lists. |
| `description` | no | `string` | `""` | Excerpt; first sentence becomes home quote. |
| `image` | no | `string` | `""` | Cover path: relative to post folder or `/`-prefixed `public/`. |
| `tags` | no | `string[]` | `[]` | Post tags. |
| `category` | no | `string \| null` | `""` | Post category. |
| `lang` | no | `string` | `""` | Per-post language override. |
| `aiRating` | no | `number` (0–4) | `0` | Internal rating field; safe to omit. |
| `password` | no | `string` | none | Reserved for restricted posts; v0 has no secure backend gate — do not use for ordinary posts. |
| `access` | no | `"login" \| string[]` | none | Reserved access gate; requires your own backend — omit. |
| `assets` | no | `string[]` | `[]` | Internal asset list; normally omit. |

## 5. Task recipes (exact file, key, build, verify)

Run all commands from the repository root. After edits, run `pnpm build`; verify by searching `dist/` (generated output).

### 5.1 Change site title and subtitle

- Edit `src/config.ts` → `siteConfig.title`, `siteConfig.subtitle`.
- Build: `pnpm build`.
- Verify: `grep -r "<new title>" dist/index.html dist/rss.xml` (or `grep -rl "<new title>" dist`) and check no old placeholder title remains in `dist/index.html`; `node`/browser preview via `pnpm preview`.

### 5.2 Change avatar and banner

- Avatar: edit `src/config.ts` → `profileConfig.avatar`; either replace `public/assets/images/avatar-placeholder.png` with your image or place `public/assets/images/<your-avatar>.png` and set `avatar: "/assets/images/<your-avatar>.png"`.
- Banner: edit `src/config.ts` → `siteConfig.banner.src` (and `banner.position`, `banner.credit.*`); replace `public/banner/placeholder-banner.png` if desired. **Lineve's current layout does not render the banner**; changing these keys does not make a banner appear. Do not claim banner is visible.
- Build: `pnpm build`.
- Verify avatar: file exists at `dist/assets/images/<name>.<ext>` and `grep -o 'avatar[^>]*' dist/index.html | head` contains the new path; verify banner note: absent from rendered homepage unless a banner component exists.

### 5.3 Add/remove navigation items and friend links

- Navigation: edit `src/config.ts` → `navBarConfig.links` (add/remove `LinkPreset.*` or `{ name, url, external, children? }`). Keep `url` starting with `/` for internal paths.
- Friend links: edit `src/config/links.ts` → `friendLinks` entries (`name`, `url`, `description`, `avatar`). Do not delete `src/content/spec/links.md` (links page build dependency); edit its prose if needed.
- Build: `pnpm build`.
- Verify: `grep -o 'href="/links/"' dist/index.html` (or grep removed label absent); `grep "<friend name>" dist/links/index.html`; `test -f dist/links/index.html`.

### 5.4 Write a new post with cover

- Create `src/content/posts/<slug>.md` (slug = filename without extension; use lowercase ASCII/hyphen for predictable URLs).
- Required frontmatter: `title: ...`, `published: YYYY-MM-DD`. Optional: `description`, `image`, `tags`, `category`, `draft`, `pinned`.
- Cover: put image in `public/assets/images/<cover>.png` and set `image: /assets/images/<cover>.png`, or put it in the post's own folder and set `image: "./cover.png"`. Never use `password`/`access`.
- Build: `pnpm build`.
- Verify: `test -f dist/posts/<slug>/index.html`; `grep "<title>" dist/posts/<slug>/index.html`; cover file exists under `dist/`; no console errors in browser. Example template: `src/content/posts/hello-world.md`.

### 5.5 Toggle weather

- There is **no whole-widget weather toggle in `src/config.ts`**. To disable the whole widget, edit `src/components/widget/SideBar.astro` (derived file; keep minimal): remove `import Weather from "./Weather.astro";` and `<Weather />`.
- To disable only automatic IP geolocation (keep manual city search), set `weatherConfig.autoLocate` in `src/config.ts` (see 5.9). Alternatively, self-host `GET /api/geo` returning `{ success: true, latitude, longitude, city, country }`; third-party fallback routes are `GEO_ROUTES` in `src/scripts/weather-geo.ts`. Do not add config keys that do not exist in `src/config.ts`.
- Build: `pnpm build`.
- Verify disabled: `grep -c 'id="weather-content"' dist/index.html` returns `0`; enabled baseline returns `>0`. For auto-location-only change, verify as in 5.9.

### 5.6 Enable comments

- Edit `src/config.ts` → `commentConfig`: set `twikoo: { envId: "https://<your-twikoo-host>/.netlify/functions/twikoo" }` (optionally `lang`, `region`). Leave `envPath` unset unless you deployed a same-origin proxy. Keep `qualityGuard: { enable: false }` (v0 has no guard service). Set `commentConfig = {}` to disable again.
- Build: `pnpm build`.
- Verify: `grep -c 'post-comments' dist/posts/<slug>/index.html` is `>0`; confirm `commentConfig.twikoo` appears in built config/script; test in browser with a mock/real Twikoo endpoint; confirm no requests to `/api/twikoo` unless `envPath` is configured.

### 5.7 Set `SITE_URL`

- Create `.env` locally (never commit) with `SITE_URL=https://your.domain` (no trailing slash, no path), or set it in the deployment environment.
- `astro.config.mjs` already reads `process.env.SITE_URL || "https://example.com"`; do not hardcode a URL in `site`.
- For GitHub Pages project site, also edit `astro.config.mjs` → `base: "/<repo>/"`; for user site/custom domain keep `base: "/"`.
- Build: `pnpm build` with the env present; verify `grep -o 'https://your.domain[^"<]*' dist/rss.xml dist/sitemap-index.xml | head`; check canonical/og URLs in `dist/index.html`.

### 5.8 Deploy

- Universal settings: build command `pnpm build`; output/publish directory `dist`; install `pnpm install --frozen-lockfile`; Node `24` (must be >=22.23.4; set host var `NODE_VERSION=24` where supported); set `SITE_URL`; set `PNPM_VERSION=9.14.4` only if host does not honor `packageManager`.
- Cloudflare Pages / Vercel / Netlify: connect repo, set build command + output dir + env; Cloudflare reads `public/_headers` automatically; Netlify does not.
- GitHub Pages: set `SITE_URL` and `astro.config.mjs` `base` as in 5.7; use Actions workflow from [deploy.md](deploy.md) (`upload-pages-artifact` path `dist`, `deploy-pages`), enable Pages Source = GitHub Actions.
- Build locally: `pnpm build`; verify `test -f dist/index.html`, `test -f dist/pagefind/pagefind.js`, and deployed URL returns 200; check `/rss.xml` links use chosen domain.

### 5.9 Toggle weather auto-locate

- Edit `src/config.ts` → `weatherConfig.autoLocate` (`true` = on page load, silently use precise GPS if browser geolocation permission is already granted, and fall back to coarse IP-based location only when GPS is unavailable; `false` = do not auto-locate). With `false`, the sidebar weather widget shows the settings panel by default: the 「精确定位」 button (`#weather-geolocate-btn`) plus a city search input (`#weather-city-input`, placeholder 「搜索城市」); visitors can still click 「精确定位」 (`#weather-geolocate-btn`) to use precise GPS location. A cached precise location is used regardless of `autoLocate`.
- Build: `pnpm build`.
- Verify: use an offline browser (or block/capture traffic for `ipwho.is`, `ipinfo.io`, `api.ip.sb`, `get.geojs.io`) on a fresh session after `pnpm build` + `pnpm preview` (or a static server). Clear site storage or use a new profile so the cached location (`weather-geo-v2`) does not mask behavior, then open the homepage and check the network panel: with `autoLocate: false`, no automatic requests to those IP-geolocation hosts should be sent on load; with `true`, they are attempted (unless the visitor already granted precise browser location or has a valid cached location).

## 6. Validation checklist

1. `pnpm build` exits 0 and prints `Complete!` / page count; `dist/` contains `index.html`, `rss.xml`, `sitemap-index.xml`, `pagefind/pagefind.js`.
2. Targeted greps in `dist/` show new values and no leftover placeholders.
3. `pnpm dev` or `pnpm preview` loads `/`, `/about/`, `/posts/<slug>/` without console errors; theme toggle works; 320px and 1440px have no horizontal overflow.
4. `git status --short` contains only intended files; no `.env`, `dist/`, `.astro/`, `node_modules/`, secrets, or personal data.
5. If a derived file was edited, report the exact change so it can be ported to the source repository.

## 7. Common errors and handling

| Symptom | Cause | Handling |
| --- | --- | --- |
| `ERR_PNPM_...` / `pnpm: command not found` | pnpm missing | `corepack enable && corepack prepare pnpm@9.14.4 --activate` (or install pnpm 9.14.4). |
| `only-allow` error during install | Ran `npm install` or `yarn` | Use `pnpm install` only. |
| Node engine / syntax error during build | Node older than 22.23.4 | Upgrade to Node 24 LTS (>=22.23.4). |
| Build throws `About page content not found` or `Links page content not found` | Deleted `src/content/spec/about.md` or `links.md` | Restore both files (they are required even if minimal). |
| `pnpm dev` port conflict | Port 4321 busy | `pnpm astro dev --port 4322` (or another free port). |
| `pnpm new-post` fails / script missing | `scripts/new-post.js` is not part of exported theme | Create `src/content/posts/<slug>.md` manually. |
| Changing `siteConfig.banner` shows nothing | Current Lineve layout intentionally does not render a banner | Expected; use avatar/site content for branding or add a banner component separately (not a config-only change). |
| Comments missing after config edit | `commentConfig` invalid or `twikoo` missing/empty `envId` | Set `commentConfig = { twikoo: { envId: "https://..." } }`; remove `envPath` unless a same-origin proxy exists; keep `qualityGuard.enable` false. |
| Comments request `/api/twikoo` 404 | `envPath` set without a deployed proxy | Delete `envPath` or implement the proxy endpoint. |
| Search returns nothing in dev | Pagefind index is only generated by `pnpm build` | Run `pnpm build`, then use `pnpm preview` / deployed site. |
| `SITE_URL` change not visible in RSS/sitemap | Env not passed to build or stale `dist/` | Re-run `pnpm build` with `SITE_URL` exported; inspect `dist/rss.xml`. |
| Images 404 after placing file | Path wrong: `/` paths resolve from `public/`, others from `src/` | Put file under `public/assets/images/...` and use `/assets/images/...`; rebuild. |
| GitHub Pages CSS/JS 404 under project URL | Missing `base` for subpath | Set `astro.config.mjs` `base: "/<repo>/"`, `SITE_URL=https://<user>.github.io/<repo>`, rebuild. |
| GitHub card / activity chart missing or placeholder | Offline/blocked third-party routes; failure degrades gracefully | Expected in offline/restricted networks; check [privacy-and-network.md](privacy-and-network.md); do not remove graceful fallbacks. |
| Weather shows settings panel instead of weather | Geolocation and IP routes unavailable | Expected graceful degradation; user can search a city; do not add config keys that do not exist. |
| Derived file edit disappears after sync | Changed file is generated by export tooling | Port the change to the source repository; report it; avoid personalization edits in derived files. |
| `public/mermaid.min.js` / `qrcode.min.js` edits overwritten | Files copied from `node_modules` by scripts | Edit the generator/copy script or dependency instead; never hand-edit generated copies. |
