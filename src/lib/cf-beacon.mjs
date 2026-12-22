// Cloudflare Web Analytics beacon token (public value - safe to commit).
// Get it from the Cloudflare dashboard → Web Analytics → add agentscli.com → copy token.
// Set CF_BEACON_TOKEN in the build env. Leave it empty to disable the beacon
// (keeps local dev clean). Shared by astro.config.mjs (Starlight routes) and
// src/components/Head.astro (homepage and blog) so every route is tracked.
export const CF_BEACON_TOKEN = process.env.CF_BEACON_TOKEN ?? '';
