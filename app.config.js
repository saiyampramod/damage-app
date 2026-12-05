// app.json is the app's config. This file only adds one thing, and only when asked: the path the
// web build is served under.
//
// The website (bill-split) serves the web build at /app, on the same address as its API
// (`scripts/build-app-web.mjs` there). A build for that sets DAMAGE_WEB_BASE_URL=/app, and every
// script, font, image and in-app link then starts with /app. Nothing else sets it, so the phone
// builds, `npx expo start` and the demo build preview are exactly as they were.
module.exports = ({ config }) => {
  const base = (process.env.DAMAGE_WEB_BASE_URL ?? '').trim().replace(/\/+$/, '');
  if (!base) return config;
  if (!base.startsWith('/')) throw new Error('DAMAGE_WEB_BASE_URL must start with a slash, like /app');
  return { ...config, experiments: { ...config.experiments, baseUrl: base } };
};
