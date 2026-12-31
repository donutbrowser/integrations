import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import { storageState } from "../src/session.js";
import { accessOf, baseOf, siteOf } from "../src/site.js";

test("the base of a host is the part that its owner registered", () => {
  const bases = { "example.com": "example.com", "shop.eu.example.com": "example.com", "a.example.co.uk": "example.co.uk", "loja.example.com.br": "example.com.br", "t.co": "t.co", "www.t.co": "t.co", "192.168.1.20": "192.168.1.20", localhost: "localhost" };
  for (const [host, base] of Object.entries(bases)) assert.equal(baseOf(host), base, host);
});

test("access is asked for one site only", () => {
  assert.deepEqual(accessOf("https://shop.example.com/cart?x=1"), { origins: ["*://*.example.com/*"] });
  assert.deepEqual(accessOf("http://192.168.1.20:8080/"), { origins: ["*://192.168.1.20/*"] });
  assert.deepEqual(accessOf("http://localhost:3000/"), { origins: ["*://localhost/*"] });
});

test("the site is the widest domain that a cookie of the page names", () => {
  const url = "https://app.example.com/";
  assert.equal(siteOf(url, [{ domain: "app.example.com" }, { domain: ".example.com" }]), "example.com");
  assert.equal(siteOf(url, []), "app.example.com");
  // Pages of other people on a shared domain stay out.
  assert.equal(siteOf("https://me.github.io/", [{ domain: "me.github.io" }]), "me.github.io");
});

test("a session has the format that Donut imports", () => {
  const cookie = { name: "a", value: "1", domain: ".example.com", hostOnly: false, path: "/", secure: true, httpOnly: true, session: false, storeId: "0" };
  const state = storageState(
    [
      { ...cookie, sameSite: "no_restriction", expirationDate: 1900000000.5 },
      { ...cookie, sameSite: "unspecified", session: true },
    ],
    "https://example.com",
    [{ name: "k", value: "v" }],
  );
  assert.deepEqual(state, {
    cookies: [
      { name: "a", value: "1", domain: ".example.com", path: "/", expires: 1900000000.5, httpOnly: true, secure: true, sameSite: "None" },
      { name: "a", value: "1", domain: ".example.com", path: "/", expires: -1, httpOnly: true, secure: true },
    ],
    origins: [{ origin: "https://example.com", localStorage: [{ name: "k", value: "v" }] }],
  });
  assert.deepEqual(storageState([], "https://example.com", []).origins, []);
});

test("each language has each text with the same placeholders", async () => {
  const folder = new URL("../src/_locales/", import.meta.url);
  const read = async (/** @type {string} */ locale) => JSON.parse(await readFile(new URL(`${locale}/messages.json`, folder), "utf8"));
  const english = await read("en");
  const shape = (/** @type {any} */ texts) =>
    Object.entries(texts).map(([key, { message, placeholders }]) => [key, Object.keys(placeholders ?? {}).filter((name) => message.includes(`$${name.toUpperCase()}$`))]);
  for (const locale of await readdir(folder)) {
    const texts = await read(locale);
    assert.deepEqual(shape(texts), shape(english), locale);
    for (const [key, { message }] of Object.entries(texts)) assert.ok(message.trim(), `${locale} ${key}`);
  }
  const used = (await Promise.all(["popup.js", "popup.html", "types.d.ts", "manifest.json"].map((file) => readFile(new URL(`../src/${file}`, import.meta.url), "utf8")))).join("\n");
  for (const key of Object.keys(english)) assert.ok(used.includes(key), `no code shows ${key}`);
});
