/**
 * Copies `src` to one folder for each browser family and zips it. The code
 * ships as it is written. Only the manifest differs: Chromium runs the worker
 * as a service worker, and Firefox as an event page, with an ID and a data statement.
 */
import { execFileSync } from "node:child_process";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = async (/** @type {string} */ file) => JSON.parse(await readFile(`${root}${file}`, "utf8"));
const { version } = await read("package.json");
const manifest = { ...(await read("src/manifest.json")), version };

const PACKAGES = {
  chromium: {
    minimum_chrome_version: "125",
    background: { service_worker: "background.js", type: "module" },
  },
  firefox: {
    background: { scripts: ["background.js"], type: "module" },
    browser_specific_settings: {
      gecko: {
        id: "session-copy@donutbrowser.com",
        strict_min_version: "142.0",
        // The session leaves the browser, for the Donut app on the same computer.
        data_collection_permissions: { required: ["authenticationInfo", "websiteContent"] },
      },
    },
  },
};

await rm(`${root}dist`, { recursive: true, force: true });
for (const [name, own] of Object.entries(PACKAGES)) {
  const folder = `${root}dist/${name}`;
  await mkdir(folder, { recursive: true });
  await cp(`${root}src`, folder, { recursive: true, filter: (path) => !/\.d\.ts$|\.DS_Store$/.test(path) });
  await cp(`${root}LICENSE`, `${folder}/LICENSE`);
  await writeFile(`${folder}/manifest.json`, `${JSON.stringify({ ...manifest, ...own }, null, 2)}\n`);
  const zip = `${root}dist/copy-session-to-donut-browser-${name}-${version}.zip`;
  execFileSync("zip", ["-q", "-r", "-X", zip, "."], { cwd: folder });
  console.log(zip);
}
