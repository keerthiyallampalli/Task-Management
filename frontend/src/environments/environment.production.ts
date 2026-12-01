// Used by production builds (`ng build`).
// apiUrl '/api' means "same origin": the API is served behind the same domain as the app (the Vercel
// `services` setup in the root vercel.json). If the API lives on another domain, build with the API_URL
// environment variable set (scripts/set-api-url.mjs rewrites this file for that build).
// useHashRouting keeps deep links (e.g. /#/issues/7) working on static hosts without server-side rewrites.
export const environment = {
  production: true,
  apiUrl: '/api',
  useHashRouting: true,
};
