/** @import { StorageState, StoredItem } from "./types.js" */

const SAME_SITE = { strict: "Strict", lax: "Lax", no_restriction: "None" };

/**
 * A session in the format that Donut imports.
 * @param {readonly chrome.cookies.Cookie[]} cookies
 * @param {string} origin
 * @param {readonly StoredItem[]} items
 * @returns {StorageState}
 */
export function storageState(cookies, origin, items) {
  return {
    cookies: cookies.map((cookie) => ({
      name: cookie.name,
      value: cookie.value,
      domain: cookie.domain,
      path: cookie.path,
      // -1 is a cookie that ends with the browser.
      expires: cookie.expirationDate ?? -1,
      httpOnly: cookie.httpOnly,
      secure: cookie.secure,
      ...(cookie.sameSite in SAME_SITE && {
        sameSite: SAME_SITE[/** @type {keyof typeof SAME_SITE} */ (cookie.sameSite)],
      }),
    })),
    origins: items.length > 0 ? [{ origin, localStorage: [...items] }] : [],
  };
}

/** Runs in the page. */
function readLocalStorage() {
  return Object.entries(localStorage).map(([name, value]) => ({ name, value: String(value) }));
}

/**
 * The cookie jar of a tab. A private window and a Firefox container have their own.
 * @param {number} tabId
 */
async function storeOf(tabId) {
  const stores = await chrome.cookies.getAllCookieStores();
  return stores.find(({ tabIds }) => tabIds.includes(tabId))?.id;
}

/**
 * Reads the session of the page in a tab.
 * @param {number} tabId
 * @param {string} url
 * @param {(url: string, cookies: readonly chrome.cookies.Cookie[]) => string} siteOf
 */
export async function readSession(tabId, url, siteOf) {
  const store = await storeOf(tabId);
  const inStore = store === undefined ? {} : { storeId: store };
  const site = siteOf(url, await chrome.cookies.getAll({ url, ...inStore }));
  const [cookies, [page]] = await Promise.all([
    chrome.cookies.getAll({ domain: site, ...inStore }),
    chrome.scripting.executeScript({ target: { tabId }, func: readLocalStorage }),
  ]);
  return storageState(cookies, new URL(url).origin, page?.result ?? []);
}
