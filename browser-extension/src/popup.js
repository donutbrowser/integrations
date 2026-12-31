import { DEFAULT_PORT, DonutError, listProfiles, openProfile } from "./donut.js";
import { accessOf } from "./site.js";
import { read } from "./store.js";

/** @import { Connection, Job, Outcome, Problem } from "./types.js" */

/** @param {string} name @param {...(string | number)} values */
const text = (name, ...values) => chrome.i18n.getMessage(name, values.map(String));

/** @template {Element} T @param {string} selector @param {new () => T} type @returns {T} */
function find(selector, type) {
  const element = document.querySelector(selector);
  if (!(element instanceof type)) throw new Error(`popup.html has no ${selector}`);
  return element;
}

/** @param {unknown} error @returns {Problem} */
const problemOf = (error) => (error instanceof DonutError ? error.problem : "problemOther");

/** @param {"notice" | "connect" | "copy"} id */
function showView(id) {
  for (const view of document.querySelectorAll("main")) view.hidden = view.id !== id;
}

/** @param {string} message */
function showNotice(message) {
  find("#notice p", HTMLElement).textContent = message;
  showView("notice");
}

/** @param {string} [problem] */
function showConnect(problem = "") {
  const form = find("#connect form", HTMLFormElement);
  const token = find("#connect [name=token]", HTMLInputElement);
  const port = find("#connect [name=port]", HTMLInputElement);
  const alert = find("#connect .problem", HTMLElement);
  const button = find("#connect button", HTMLButtonElement);
  port.value ||= String(DEFAULT_PORT);
  alert.textContent = problem;
  showView("connect");
  token.focus();

  form.onsubmit = async (event) => {
    event.preventDefault();
    button.disabled = true;
    alert.textContent = "";
    const connection = { port: port.valueAsNumber, token: token.value.trim() };
    try {
      await listProfiles(connection);
      await chrome.storage.local.set({ connection });
      token.value = "";
      await start();
    } catch (error) {
      alert.textContent = text(problemOf(error));
    } finally {
      button.disabled = false;
    }
  };
}

/** @param {Connection} connection @param {number} tabId @param {string} url */
async function showCopy(connection, tabId, url) {
  const { hostname } = new URL(url);
  const profiles = await listProfiles(connection);
  const form = find("#copy form", HTMLFormElement);
  const select = find("#copy select", HTMLSelectElement);
  const button = find("#copy form button", HTMLButtonElement);
  const alert = find("#copy .problem", HTMLElement);
  const open = find("#open", HTMLButtonElement);

  find("#copy h1", HTMLElement).textContent = text("copyTitle", hostname);
  select.replaceChildren(
    new Option(text("newProfile", hostname), ""),
    ...profiles.map(({ id, name, is_running: isRunning }) => {
      const option = new Option(isRunning ? text("profileOpen", name) : name, id);
      option.disabled = isRunning;
      return option;
    }),
  );

  /** @param {Outcome | undefined} outcome */
  const showOutcome = (outcome) => {
    const own = outcome?.url === url ? outcome : undefined;
    const done = own?.state === "done" ? own : undefined;
    button.disabled = own?.state === "working";
    find("#copy .outcome", HTMLElement).textContent = done
      ? text("done", done.profileName, done.cookies, done.items)
      : own?.state === "working"
        ? text("working")
        : "";
    find("#copy .after", HTMLElement).hidden = !done;
    alert.textContent = own?.state === "failed" ? text(own.problem) : "";
    open.hidden = !done;
    open.onclick = async () => {
      if (!done) return;
      open.disabled = true;
      alert.textContent = "";
      try {
        await openProfile(connection, done.profileId, url);
        window.close();
      } catch (error) {
        alert.textContent = text(problemOf(error));
        open.disabled = false;
      }
    };
  };

  form.onsubmit = async (event) => {
    event.preventDefault();
    const chosen = select.selectedOptions[0];
    /** @type {Job} */
    const job = {
      tabId,
      url,
      profileId: chosen.value || undefined,
      profileName: chosen.value ? chosen.text : hostname,
    };
    // Firefox takes this request only before the first `await` after the click, and
    // closes the popup to ask. So the worker finds the copy in the storage.
    const allowed = chrome.permissions.request(accessOf(url));
    const saved = chrome.storage.session.set({ job });
    if (await allowed) {
      await saved;
      await chrome.runtime.sendMessage("copy");
    } else {
      await chrome.storage.session.remove("job");
    }
  };

  chrome.storage.session.onChanged.addListener(({ outcome }) => {
    if (outcome) showOutcome(/** @type {Outcome | undefined} */ (outcome.newValue));
  });
  showOutcome(await read("outcome"));
  await chrome.action.setBadgeText({ text: "" });
  showView("copy");
}

async function start() {
  const [connection, [tab]] = await Promise.all([
    read("connection"),
    chrome.tabs.query({ active: true, currentWindow: true }),
  ]);
  if (!connection) return showConnect();
  if (tab?.id === undefined || !/^https?:/.test(tab.url ?? "")) return showNotice(text("noSite"));
  try {
    await showCopy(connection, tab.id, /** @type {string} */ (tab.url));
  } catch (error) {
    const problem = problemOf(error);
    if (problem === "problemToken") showConnect(text(problem));
    else showNotice(text(problem));
  }
}

document.documentElement.lang = chrome.i18n.getUILanguage();
for (const element of document.querySelectorAll("[data-text]")) {
  element.textContent = text(/** @type {HTMLElement} */ (element).dataset.text ?? "");
}
for (const button of document.querySelectorAll(".change")) {
  button.addEventListener("click", () => showConnect());
}
await start();
