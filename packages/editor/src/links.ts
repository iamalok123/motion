const ALLOWED = /^(https?|mailto|tel):/i;
const HOST_AND_PORT = /^[^/:?#]+:\d+(?=[/?#]|$)/;
const EMAIL = /^[^\s@/:?#]+@[^\s@/:?#]+\.[^\s@/:?#]+$/;
const PHONE = /^\+?[\d ()-]+$/;
const ANY_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/** For links that arrive already complete, such as pasted ones. */
export function isAllowedLink(href: string): boolean {
  return ALLOWED.test(href);
}

/** Returns a cleaned link, or null when it is not a web, email or phone link. */
export function safeLink(input: string): string | null {
  const value = input.trim();
  if (EMAIL.test(value)) return `mailto:${value}`;
  if (PHONE.test(value) && value.replace(/\D/g, "").length >= 7) {
    return `tel:${value.replace(/[^\d+]/g, "")}`;
  }
  if (value === "" || /\s/.test(value)) return null;
  const hasAllowedScheme = ALLOWED.test(value);
  if (!hasAllowedScheme && ANY_SCHEME.test(value) && !HOST_AND_PORT.test(value)) return null;
  const url = URL.parse(hasAllowedScheme ? value : `https://${value}`);
  return url && ALLOWED.test(url.protocol) ? url.href : null;
}
