/**
 * Chromium with the built extension. `open` clicks the toolbar icon through the
 * DevTools protocol, so the tab access comes from the click, as it does for a person.
 */
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { until } from "./until.js";

const built = fileURLToPath(new URL("../dist/chromium", import.meta.url));

/** No script can answer the question for access, so this copy of the extension has it already. */
async function withAccess(folder) {
  await cp(built, folder, { recursive: true });
  const file = join(folder, "manifest.json");
  const manifest = JSON.parse(await readFile(file, "utf8"));
  manifest.host_permissions.push("*://*/*");
  await writeFile(file, JSON.stringify(manifest));
}

export async function launch() {
  const folder = await mkdtemp(join(tmpdir(), "donut-copy-"));
  const extension = join(folder, "extension");
  await withAccess(extension);
  const context = await chromium.launchPersistentContext(join(folder, "profile"), {
    channel: "chromium",
    args: [
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
      "--enable-unsafe-extension-debugging",
      "--host-resolver-rules=MAP *.test 127.0.0.1",
    ],
  });
  const browser = /** @type {import("playwright").Browser} */ (context.browser());
  const cdp = await browser.newBrowserCDPSession();
  // @ts-expect-error: newer than the types of Playwright.
  const { extensions } = await cdp.send("Extensions.getExtensions");
  const { id } = extensions[0];

  return {
    name: `Chromium ${browser.version()}`,
    async close() {
      await context.close();
      await rm(folder, { recursive: true, force: true });
    },
    /** Opens a page, then the popup on it. @param {string} url */
    async open(url) {
      const page = await context.newPage();
      await page.goto(url);
      const { targetInfos } = await cdp.send("Target.getTargets", { filter: [{ type: "tab" }] });
      const tab = targetInfos.find((target) => target.url === page.url());
      // @ts-expect-error: newer than the types of Playwright.
      await cdp.send("Extensions.triggerAction", { id, targetId: tab?.targetId });
      const popup = await attach(cdp, `chrome-extension://${id}/popup.html`);
      return { ...popup, close: async () => { await popup.close(); await page.close(); } };
    },
  };
}

/** @param {import("playwright").CDPSession} cdp @param {string} url */
async function attach(cdp, url) {
  const { targetId } = await until(async () => (await cdp.send("Target.getTargets")).targetInfos.find((target) => target.url === url));
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: false });
  let next = 0;
  /** @param {string} method @param {object} [params] @returns {Promise<any>} */
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const call = ++next;
      const listen = (/** @type {{ sessionId: string, message: string }} */ event) => {
        const message = JSON.parse(event.message);
        if (event.sessionId !== sessionId || message.id !== call) return;
        cdp.off("Target.receivedMessageFromTarget", listen);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
      };
      cdp.on("Target.receivedMessageFromTarget", listen);
      cdp.send("Target.sendMessageToTarget", { sessionId, message: JSON.stringify({ id: call, method, params }) }).catch(reject);
    });
  return {
    /** @param {string} expression */
    async evaluate(expression) {
      const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    },
    close: () => cdp.send("Target.closeTarget", { targetId }).catch(() => undefined),
  };
}
