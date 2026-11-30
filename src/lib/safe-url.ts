// Redirects internos seguros: o parâmetro ?next= do login só pode apontar para
// um caminho DO PRÓPRIO APP — nunca para outro domínio (open redirect).
const FALLBACK = '/'

export function toSafeRedirect(
  raw: string | null | undefined,
  fallback: string = FALLBACK,
): string {
  if (!raw) return fallback
  try {
    const url = new URL(raw, window.location.origin)
    if (url.origin !== window.location.origin) return fallback
    // "/.//evil.com" parses to the path "//evil.com", which the browser reads as another host
    return url.pathname.replace(/^[/\\]+/, '/') + url.search + url.hash
  } catch {
    return fallback
  }
}
