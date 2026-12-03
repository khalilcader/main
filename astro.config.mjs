import { defineConfig } from 'astro/config';

// One id per build: the page carries it, and /version.json serves it, so a
// page reopened from the browser's own saved copy can tell it's out of date
// (src/layouts/Base.astro).
const BUILD_ID = process.env.VERCEL_GIT_COMMIT_SHA || String(Date.now());

// Vercel builds every push to main and serves it at khalilcader.com, from the root.
// If the repo is renamed to khalilcader.github.io (or a custom domain is added),
// BASE becomes "/" and nothing here needs to change.
export default defineConfig({
  site: process.env.SITE || 'https://khalilcader.com',
  base: process.env.BASE || '/',
  // The dev toolbar sits over the page dots; it only ever shows in `npm run dev`.
  devToolbar: { enabled: false },
  vite: { define: { __BUILD_ID__: JSON.stringify(BUILD_ID) } },
});
