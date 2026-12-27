# AGENTS.md — Lineve Theme

Lineve (`lineve-theme`) is a static Astro 7 + Tailwind 4 + Swup blog theme based on Fuwari (MIT). There is no backend in v0: personalization lives in `src/config.ts`, `src/config/*`, `src/content/**`, `public/**`, `.env` (local only), and `astro.config.mjs`.

**Start here for any setup/change task:** read [`docs/configuration.agent.md`](docs/configuration.agent.md). It contains the full settings table (exact keys/defaults), task recipes with build + verification steps, validation checklist, and error table. Human docs: [`docs/configuration.md`](docs/configuration.md), [`docs/features.md`](docs/features.md), [`docs/deploy.md`](docs/deploy.md), [`docs/privacy-and-network.md`](docs/privacy-and-network.md).

## Commands

- Install: `pnpm install` (pnpm 9.14.4 only; `preinstall` enforces pnpm)
- Dev: `pnpm dev` (or `pnpm astro dev --port 4322` if 4321 is busy)
- Build: `pnpm build` → output `dist/` (includes Pagefind search index)
- Preview: `pnpm preview`
- Available scripts in v0 export: `dev`, `start`, `build`, `preview`, `astro` only (`check`, `type-check`, `lint`, `format` are not provided yet).
- Language note: posts without frontmatter `lang` follow `siteConfig.lang` for Pagefind indexing; update post `lang` values if you change site language.
- There is no `new-post` script in the exported theme: create `src/content/posts/<slug>.md` manually.

## Hard rules

- Node.js **>= 22.23.4** (24 LTS recommended); use **pnpm only**, never npm/yarn.
- Never commit `.env`, `.env.local`, `.env.production`, `.dev.vars`, tokens, keys, `dist/`, `.astro/`, or `node_modules/`.
- Never put personal data in tracked files, examples, fixtures, screenshots, or commits: use `Your Blog`, `Your Name`, `your-name`, `example.com`, `you@example.com`.
- Do not hand-edit generated files (`dist/**`, `.astro/**`, `public/mermaid/`, `public/qrcode.min.js`, `functions/api/_post-access-manifest.gen.ts`) or the lockfile (`pnpm-lock.yaml`); use pnpm/build scripts.
- Tailwind CSS 4 is CSS-first: config, `@plugin`, `@custom-variant dark`, and custom utilities live in `src/styles/main.css` (loaded via `src/styles/markdown.css`). There is no `tailwind.config.*` or `postcss.config.*`; run Tailwind through `@tailwindcss/vite` (already in `astro.config.mjs`).
- Treat these export-derived files as read-only for site personalization and keep any required edits tiny: `astro.config.mjs`, `package.json`, `src/components/Footer.astro`, `src/components/widget/SideBar.astro`, `src/layouts/Layout.astro`, `src/pages/posts/[...slug].astro`, `src/pages/rss.xml.ts`, `src/pages/rss/[category].xml.ts`.
- Config edits belong in `src/config.ts` / `src/config/*`, content in `src/content/**`, assets in `public/**`. Do not invent config keys that are absent from `src/config.ts` (for example there is no whole-widget weather toggle key; use `weatherConfig.autoLocate` to control automatic location on page load only — `true` silently tries already-authorized GPS first and falls back to coarse IP geolocation only when GPS is unavailable; `false` (default) shows manual city search and the 「精确定位」 button — see the agent guide, recipe 5.9).
- Required files: `src/content/spec/about.md` and `src/content/spec/links.md` must exist or the build fails.
- Do not use `password`/`access` for normal posts; v0 has no secure gate backend.
- Preserve the upstream Fuwari MIT copyright/license in `LICENSE`.
- After changes: run `pnpm build`, verify new values by searching `dist/`, and check `git status --short` has only intended files.
