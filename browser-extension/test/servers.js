import { createServer } from "node:http";

/** @param {import("node:http").RequestListener} listener */
async function serve(listener) {
  const server = createServer(listener);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(undefined)));
  const address = /** @type {import("node:net").AddressInfo} */ (server.address());
  return { port: address.port, close: () => new Promise((resolve) => (server.closeAllConnections(), server.close(resolve))) };
}

export const TOKEN = "test-token";

/** A stand-in for the local API of Donut. */
export async function startDonut() {
  /** @type {{ method: string, path: string, body: any }[]} */
  const calls = [];
  const profile = (/** @type {string} */ id, /** @type {string} */ name, more = {}) => ({ id, name, ephemeral: false, is_running: false, ...more });
  const profiles = [profile("p1", "Shop Berlin"), profile("p2", "Shop Paris", { is_running: true }), profile("p3", "Gone soon", { ephemeral: true })];
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "GET,POST,PUT,DELETE" };
  const server = await serve(async (request, response) => {
    let text = "";
    for await (const chunk of request) text += chunk;
    const answer = (/** @type {number} */ status, /** @type {unknown} */ body) => {
      response.writeHead(status, { ...cors, "content-type": "application/json" });
      response.end(body === undefined ? "" : JSON.stringify(body));
    };
    if (request.method === "OPTIONS") return answer(200, undefined);
    if (request.headers.authorization !== `Bearer ${TOKEN}`) return answer(401, undefined);
    const path = String(request.url).replace("/v1", "");
    const body = text ? JSON.parse(text) : undefined;
    calls.push({ method: String(request.method), path, body });
    if (path === "/profiles" && request.method === "GET") return answer(200, { profiles, total: profiles.length });
    if (path === "/profiles") return answer(200, { profile: profile("new", body.name) });
    if (path.endsWith("/storage-state")) {
      const items = body.origins.flatMap((/** @type {any} */ origin) => origin.localStorage).length;
      return answer(200, { origins: body.origins.length, items, cookies_imported: body.cookies.length, cookies_replaced: 0, cookie_errors: [], indexed_db_records: 0 });
    }
    return answer(402, undefined);
  });
  return { ...server, calls };
}

/** Sites: `/login` signs in on any host, and `/empty` keeps nothing. */
export const startSites = () =>
  serve((request, response) => {
    const signedIn = request.url === "/login";
    const domain = String(request.headers.host).split(":")[0].split(".").slice(-2).join(".");
    response.writeHead(200, {
      "content-type": "text/html",
      ...(signedIn && {
        "set-cookie": [
          `session=s3cret; Domain=${domain}; Path=/; HttpOnly; SameSite=Lax; Max-Age=3600`,
          "cart=2; Path=/; SameSite=Strict",
          "plain=1; Path=/",
        ],
      }),
    });
    response.end(`<!doctype html><title>Site</title><script>${signedIn ? 'localStorage.setItem("user", "42"); localStorage.setItem("theme", "dark");' : ""}</script>`);
  });
