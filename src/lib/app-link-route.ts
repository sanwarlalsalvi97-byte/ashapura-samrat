/** Native Google sign-in uses an ID token, never bearer sessions from arbitrary links. */
export function appLinkRoute(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (url.username || url.password || /access_token|refresh_token|id_token|code=/.test(url.search + url.hash)) return null;
    if (url.protocol !== "https:" || url.hostname !== "ashapurapro.com" || url.port) return null;
    return ["/app", "/aasa-ai", "/app-links-diagnostic", "/material-entry"].includes(url.pathname) ? url.pathname : null;
  } catch { return null; }
}