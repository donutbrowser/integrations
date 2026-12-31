export interface Connection {
  port: number;
  token: string;
}

export interface Profile {
  id: string;
  name: string;
  ephemeral: boolean;
  is_running: boolean;
}

export interface StoredItem {
  name: string;
  value: string;
}

export interface StorageState {
  cookies: {
    name: string;
    value: string;
    domain: string;
    path: string;
    expires: number;
    httpOnly: boolean;
    secure: boolean;
    sameSite?: string;
  }[];
  origins: { origin: string; localStorage: StoredItem[] }[];
}

export interface ImportResult {
  items: number;
  cookies_imported: number;
  cookies_replaced: number;
  cookie_errors: string[];
}

/** Each name is a text in `_locales`. */
export type Problem =
  | "problemClosed"
  | "problemEmpty"
  | "problemGone"
  | "problemOpen"
  | "problemOther"
  | "problemPlan"
  | "problemRefused"
  | "problemTerms"
  | "problemToken";

/** A copy that the person asked for. Without a profile, Donut makes one with this name. */
export interface Job {
  tabId: number;
  url: string;
  profileId?: string;
  profileName: string;
}

/** What the popup shows about the last copy. */
export type Outcome =
  | { state: "working"; url: string }
  | { state: "done"; url: string; profileId: string; profileName: string; cookies: number; items: number }
  | { state: "failed"; url: string; problem: Problem };

/** What the extension keeps. `job` and `outcome` go when the browser closes. */
export interface Stored {
  connection?: Connection;
  job?: Job;
  outcome?: Outcome;
}
