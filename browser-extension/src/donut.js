/** @import { Connection, ImportResult, Problem, Profile, StorageState } from "./types.js" */

export const DEFAULT_PORT = 10108;

/** A refusal of Donut, as the name of the text that explains it. */
export class DonutError extends Error {
  /** @param {Problem} problem @param {string} [detail] */
  constructor(problem, detail) {
    super(detail ?? problem);
    this.problem = problem;
  }
}

/** @type {Record<number, Problem>} */
const PROBLEMS = {
  400: "problemRefused",
  401: "problemToken",
  402: "problemPlan",
  403: "problemTerms",
  404: "problemGone",
  409: "problemOpen",
};

/**
 * One request to the local API of Donut, which only this computer can reach.
 * @param {Connection} connection
 * @param {string} method
 * @param {string} path
 * @param {unknown} [body]
 */
async function request({ port, token }, method, path, body) {
  /** @type {Response} */
  let response;
  try {
    response = await fetch(`http://127.0.0.1:${port}/v1${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    throw new DonutError("problemClosed", String(error));
  }
  const text = await response.text();
  if (!response.ok) {
    // Donut names each other reason for a 403. Without the terms, the answer is empty.
    const problem = response.status === 403 && text ? "problemRefused" : (PROBLEMS[response.status] ?? "problemOther");
    throw new DonutError(problem, `${response.status} ${text}`);
  }
  return text ? JSON.parse(text) : undefined;
}

/** @param {Connection} connection @returns {Promise<Profile[]>} */
export async function listProfiles(connection) {
  const { profiles } = await request(connection, "GET", "/profiles");
  // A profile that keeps nothing on the disk cannot take a session.
  return profiles.filter((/** @type {Profile} */ { ephemeral }) => !ephemeral);
}

/** @param {Connection} connection @param {string} name @returns {Promise<Profile>} */
export async function createProfile(connection, name) {
  return (await request(connection, "POST", "/profiles", { name, browser: "wayfern" })).profile;
}

/** @param {Connection} connection @param {string} id @param {StorageState} state @returns {Promise<ImportResult>} */
export function importSession(connection, id, state) {
  return request(connection, "POST", `/profiles/${encodeURIComponent(id)}/storage-state`, state);
}

/** @param {Connection} connection @param {string} id @param {string} url */
export async function openProfile(connection, id, url) {
  await request(connection, "POST", `/profiles/${encodeURIComponent(id)}/run`, { url });
}
