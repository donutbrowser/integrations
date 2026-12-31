import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startDonut, startSites, TOKEN } from "./servers.js";
import { until } from "./until.js";

/** Another browser: `BROWSER=firefox npm test`. */
const { launch } = await import(process.env.BROWSER === "firefox" ? "./firefox.js" : "./chromium.js");

/** @type {any} */ let browser;
/** @type {any} */ let donut;
/** @type {any} */ let sites;
before(async () => {
  [browser, donut, sites] = await Promise.all([launch(), startDonut(), startSites()]);
  console.log(browser.name);
});
after(async () => {
  await browser?.close();
  await Promise.all([donut?.close(), sites?.close()]);
});

const VISIBLE = "[...document.querySelectorAll('main')].find((view) => !view.hidden)";
const read = (/** @type {any} */ popup) => popup.evaluate(`${VISIBLE}?.innerText`);
const shows = (/** @type {any} */ popup, /** @type {RegExp} */ words) =>
  until(async () => words.test((await read(popup)) ?? "") && (await read(popup)));
/** Fills a field and sends its form. @param {any} popup @param {Record<string, string>} values */
const submit = (popup, values) =>
  popup.evaluate(`(() => {
    const form = ${VISIBLE}.querySelector("form");
    for (const [name, value] of Object.entries(${JSON.stringify(values)})) form.elements[name].value = value;
    form.querySelector("button").click();
  })()`);
const site = (/** @type {string} */ host, /** @type {string} */ path) => `http://${host}:${sites.port}${path}`;

test("the first start connects to Donut, and a wrong token is refused", async () => {
  const popup = await browser.open(site("shop.donut.test", "/login"));
  assert.match(await shows(popup, /Connect to Donut Browser/), /Enable local API server/);
  await submit(popup, { token: "wrong", port: String(donut.port) });
  await shows(popup, /The token is wrong/);
  await submit(popup, { token: ` ${TOKEN} `, port: String(donut.port) });
  await shows(popup, /Copy your session on shop\.donut\.test/);
  const options = await popup.evaluate("[...document.querySelectorAll('option')].map((o) => [o.text, o.disabled].join('|')).join('\\n')");
  assert.equal(options, "New profile: shop.donut.test|false\nShop Berlin|false\nShop Paris (open)|true");
  await popup.close();
});

test("the session of the site goes into the profile, and nothing of another site", async () => {
  await (await browser.open(site("other.test", "/login"))).close();
  donut.calls.length = 0;
  const popup = await browser.open(site("shop.donut.test", "/login"));
  await shows(popup, /Copy session/);
  await submit(popup, { profile: "p1" });
  await shows(popup, /Copied to Shop Berlin\. Cookies: 3\. Saved items: 2\./);
  const { path, body } = donut.calls.find((/** @type {any} */ { method }) => method === "POST");
  assert.equal(path, "/profiles/p1/storage-state");
  const cookies = Object.fromEntries(body.cookies.map((/** @type {any} */ cookie) => [cookie.name, cookie]));
  assert.deepEqual(Object.keys(cookies).sort(), ["cart", "plain", "session"]);
  assert.ok(cookies.session.expires > Date.now() / 1000);
  assert.deepEqual({ ...cookies.session, expires: 0 }, { name: "session", value: "s3cret", domain: ".donut.test", path: "/", expires: 0, httpOnly: true, secure: false, sameSite: "Lax" });
  assert.deepEqual([cookies.cart.domain, cookies.cart.expires, cookies.cart.sameSite], ["shop.donut.test", -1, "Strict"]);
  const [{ origin, localStorage }] = body.origins;
  assert.equal(origin, `http://shop.donut.test:${sites.port}`);
  assert.deepEqual(localStorage.toSorted((/** @type {any} */ a, /** @type {any} */ b) => a.name.localeCompare(b.name)), [{ name: "theme", value: "dark" }, { name: "user", value: "42" }]);

  await popup.evaluate("document.getElementById('open').click()");
  await shows(popup, /you need Pro, Team or Enterprise/);
  assert.deepEqual(donut.calls.at(-1), { method: "POST", path: "/profiles/p1/run", body: { url: site("shop.donut.test", "/login") } });
  await popup.close();
});

test("without a choice, Donut makes a profile with the name of the site", async () => {
  donut.calls.length = 0;
  const popup = await browser.open(site("other.test", "/login"));
  await shows(popup, /Copy your session on other\.test/);
  assert.doesNotMatch(await read(popup), /Copied/);
  await submit(popup, {});
  await shows(popup, /Copied to other\.test\. Cookies: 3/);
  const posts = donut.calls.filter((/** @type {any} */ { method }) => method === "POST");
  assert.deepEqual(posts[0], { method: "POST", path: "/profiles", body: { name: "other.test", browser: "wayfern" } });
  assert.equal(posts[1].path, "/profiles/new/storage-state");
  await popup.close();
});

test("a site without a session, and a closed Donut, get clear words", async () => {
  donut.calls.length = 0;
  let popup = await browser.open(site("donut.test", "/empty").replace("donut.test", "localhost"));
  await shows(popup, /Copy your session on localhost/);
  await submit(popup, { profile: "p1" });
  await shows(popup, /has saved nothing in this browser yet/);
  assert.equal(donut.calls.some((/** @type {any} */ { method }) => method === "POST"), false);
  await popup.close();

  await donut.close();
  popup = await browser.open(site("other.test", "/login"));
  await shows(popup, /Donut Browser does not answer/);
  await popup.close();
});
