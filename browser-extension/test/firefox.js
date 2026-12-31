/**
 * Firefox with the built extension. The click on the toolbar icon goes through
 * the browser window itself, so the tab access comes from the click.
 */
import { fileURLToPath } from "node:url";
import { Builder } from "selenium-webdriver";
import firefox from "selenium-webdriver/firefox.js";
import { until } from "./until.js";

const extension = fileURLToPath(new URL("../dist/firefox", import.meta.url));

export async function launch() {
  const options = new firefox.Options()
    .addArguments("-headless")
    .setPreference("network.dns.localDomains", "shop.donut.test,donut.test,other.test")
    // Firefox answers yes in place of a person when it does not ask.
    .setPreference("extensions.webextOptionalPermissionPrompts", false);
  if (process.env.FIREFOX) options.setBinary(process.env.FIREFOX);
  const service = new firefox.ServiceBuilder(process.env.GECKODRIVER).addArguments("--allow-system-access");
  const driver = /** @type {firefox.Driver} */ (
    await new Builder().forBrowser("firefox").setFirefoxOptions(options).setFirefoxService(service).build()
  );
  await driver.manage().setTimeouts({ pageLoad: 25_000, script: 30_000 });
  const id = await driver.installAddon(extension, true);
  const widget = `${id.replace(/[^\w-]/g, "_")}-browser-action`;

  /** Runs in the browser window. @param {string} body @param {...unknown} args @returns {Promise<any>} */
  const inWindow = async (body, ...args) => {
    await driver.setContext(firefox.Context.CHROME);
    try {
      return await driver.executeAsyncScript(body, ...args);
    } finally {
      await driver.setContext(firefox.Context.CONTENT);
    }
  };

  return {
    name: `Firefox ${(await driver.getCapabilities()).get("browserVersion")}`,
    close: () => driver.quit(),
    /** Opens a page, then the popup on it. @param {string} url */
    async open(url) {
      await driver.get(url);
      await inWindow(
        `const done = arguments[arguments.length - 1];
         CustomizableUI.addWidgetToArea(arguments[0], CustomizableUI.AREA_NAVBAR);
         const button = document.getElementById(arguments[0]);
         (button.querySelector(".unified-extensions-item-action-button") ?? button).click();
         done();`,
        widget,
      );
      const popup = {
        /** Counts as input of a person, which the question for access needs. @param {string} expression */
        evaluate: (expression) =>
          inWindow(
            `const done = arguments[arguments.length - 1];
             const popup = document.querySelector(".webextension-popup-browser");
             if (!popup?.messageManager) return done(null);
             const name = "donut-copy:" + Math.random();
             popup.messageManager.addMessageListener(name, function listen({ data }) {
               popup.messageManager?.removeMessageListener(name, listen);
               done(data);
             });
             const script = "const input = content.windowUtils.setHandlingUserInput(true); let value; try { value = ((document) => (" + arguments[0] + "))(content.document); } catch (error) { value = String(error); } finally { input.destruct(); } Promise.resolve(value).then((v) => sendAsyncMessage(" + JSON.stringify(name) + ", v))";
             popup.messageManager.loadFrameScript("data:text/javascript;charset=utf-8," + encodeURIComponent(script), false);
             setTimeout(() => done(null), 3000);`,
            expression,
          ),
        close: () =>
          inWindow(
            `const done = arguments[arguments.length - 1];
             const panel = document.querySelector(".webextension-popup-browser")?.closest("panel");
             if (!panel) return done();
             panel.addEventListener("popuphidden", () => setTimeout(done, 100), { once: true });
             panel.hidePopup();`,
          ),
      };
      // Before its panel is open, a popup cannot close.
      await until(() => popup.evaluate("document.querySelector('main:not([hidden])')?.id"));
      return popup;
    },
  };
}
