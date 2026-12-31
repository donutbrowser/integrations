import { createProfile, DonutError, importSession } from "./donut.js";
import { readSession } from "./session.js";
import { siteOf } from "./site.js";
import { read } from "./store.js";

/** @import { Job, Outcome } from "./types.js" */

/** @param {Job} job @returns {Promise<Outcome>} */
async function copy({ tabId, url, profileId, profileName }) {
  try {
    const connection = await read("connection");
    if (!connection) throw new DonutError("problemToken");
    const session = await readSession(tabId, url, siteOf);
    if (session.cookies.length === 0 && session.origins.length === 0) throw new DonutError("problemEmpty");
    const id = profileId ?? (await createProfile(connection, profileName)).id;
    const { items, cookies_imported: added, cookies_replaced: replaced } = await importSession(connection, id, session);
    return { state: "done", url, profileId: id, profileName, cookies: added + replaced, items };
  } catch (error) {
    console.error(error);
    return { state: "failed", url, problem: error instanceof DonutError ? error.problem : "problemOther" };
  }
}

/** @param {Outcome} outcome */
async function show(outcome) {
  await chrome.storage.session.set({ outcome });
  // The popup is gone when the browser asked for access in its place.
  const text = { working: "", done: "\u2713", failed: "!" }[outcome.state];
  await chrome.action.setBadgeText({ text });
}

let busy = false;

/** Does the waiting copy, once the person allowed access to its site. */
async function work() {
  if (busy) return;
  busy = true;
  try {
    const job = await read("job");
    if (!job) return;
    await chrome.storage.session.remove("job");
    await show({ state: "working", url: job.url });
    await show(await copy(job));
  } finally {
    busy = false;
  }
}

chrome.permissions.onAdded.addListener(() => void work());
chrome.runtime.onMessage.addListener((message) => {
  if (message === "copy") void work();
});
