/** Second-level names under a country, such as `co.uk` and `com.br`. */
const SHARED = new Set(["ac", "co", "com", "edu", "go", "gob", "gov", "ne", "net", "nom", "or", "org"]);

/**
 * The part of a host that its owner registered, as far as the name shows it:
 * `shop.example.co.uk` is `example.co.uk`. An IP address and `localhost` stay whole.
 * @param {string} host
 */
export function baseOf(host) {
  const labels = host.split(".");
  if (labels.length < 3 || /^[\d.]+$/.test(host) || host.includes(":")) return host;
  const [second, top] = labels.slice(-2);
  return labels.slice(top.length === 2 && SHARED.has(second) ? -3 : -2).join(".");
}

/**
 * What the browser asks the person to allow: this site with its subdomains.
 * @param {string} url
 */
export function accessOf(url) {
  const { hostname } = new URL(url);
  const base = baseOf(hostname);
  const single = base === hostname && (/^[\d.]+$/.test(base) || !base.includes("."));
  return { origins: [`*://${single ? "" : "*."}${base}/*`] };
}

/**
 * The widest domain that the cookies of a page name. No browser takes a cookie
 * for a domain that many owners share, such as `github.io`, so the cookies of
 * another owner never match it.
 * @param {string} url
 * @param {readonly { domain: string }[]} cookies
 */
export function siteOf(url, cookies) {
  const domains = [new URL(url).hostname, ...cookies.map(({ domain }) => domain.replace(/^\./, ""))];
  return domains.reduce((widest, domain) => (domain.length < widest.length ? domain : widest));
}
