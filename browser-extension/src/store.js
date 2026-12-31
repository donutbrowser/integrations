/** @import { Stored } from "./types.js" */

/** @template {keyof Stored} K @param {K} key @returns {Promise<Stored[K]>} */
export async function read(key) {
  const area = key === "connection" ? chrome.storage.local : chrome.storage.session;
  /** @type {Stored} */
  const stored = await area.get(key);
  return stored[key];
}
