// The current build's id (astro.config.mjs). Base.astro compares it with the
// one the page was built with, and reloads a page that's out of date.
declare const __BUILD_ID__: string;
export const GET = () => new Response(JSON.stringify({ v: __BUILD_ID__ }), { headers: { 'Content-Type': 'application/json' } });
