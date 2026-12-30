# n8n-nodes-donutbrowser

[n8n](https://n8n.io) community nodes for [Donut Browser](https://donutbrowser.com), an open source
anti-detect browser for macOS, Windows and Linux. Each Donut profile has its own fingerprint, cookies and
proxy, and stays signed in to its accounts. With these nodes, your workflow uses those profiles on sites that
have no API.

- **Donut Browser** launches, stops, creates and lists profiles, imports cookies, manages proxies, and
  gives tasks to Donut's agent. An AI agent in n8n can use it as a tool.
- **Donut Browser Trigger** starts a workflow when a routine in Donut ends or needs you.

The nodes have no dependencies. The action node talks only to the Donut app on your computer.

## Install

In n8n, open **Settings > Community nodes > Install** and enter `n8n-nodes-donutbrowser`. The
[n8n guide](https://docs.n8n.io/integrations/community-nodes/installation/) has more ways.

n8n 3 refuses packages that n8n has not verified yet. To allow them, start n8n with
`N8N_UNVERIFIED_PACKAGES_ENABLED=true`.

n8n must reach the computer that runs Donut, because Donut's API listens on `127.0.0.1` only. So use the
action node in an n8n that runs on that computer. The trigger node works in each n8n that has a public
address, also n8n Cloud.

Tested with n8n 1.123, 2.50 and 3.7. Agent tasks need Donut Browser 0.39 or newer.

## Donut Browser node

### Set up the node

1. In Donut Browser, open **Integrations > Local API** and turn on **Enable local API server**.
2. Copy the authentication token.
3. In n8n, make a **Donut Browser API** credential with the token. When n8n runs in Docker Desktop, set the
   address to `http://host.docker.internal:10108`.

### Operations

| Resource | Operation | Plan |
| --- | --- | --- |
| Profile | Get, Get Many, Create, Delete, Import Cookies | Every plan |
| Profile | Launch, Stop, Open URL | Pro, Team or Enterprise |
| Proxy | Get Many, Create, Delete | Every plan |
| Agent Task | Start, Get, Answer, Stop | Solo, Pro, Team or Enterprise, with [credits](https://donutbrowser.com/docs/credits/) |

**Launch** returns `cdp_url`, the DevTools address of the browser. Playwright and Puppeteer connect to it.

**Start** gives a job to Donut's agent in one or more profiles, in plain words. It waits for the result, up
to the minutes that you set. Add **Columns** to get the result as fields. When the agent asks something, the
node returns with `waiting`, and **Answer** sends your answer. Before a payment, a post, a message or a
deletion, the agent asks you in Donut, and n8n cannot approve that for you. Set **Most Credits**, because a
workflow in a loop can start many tasks.

### Example: orders of three shops each morning

1. **Schedule Trigger**, each day at 8:00
2. **Donut Browser**, Agent Task: Start, **Task** *Open the orders page and list all orders that are not
   sent*, **Profiles By** *Tag*, **Tag** `shop`, columns `order`, `buyer` and `total`
3. **Split Out**, field `profiles`, then **Split Out**, field `data`
4. **Google Sheets**, *Append row*

## Donut Browser Trigger node

### Set up the trigger

1. Add the **Donut Browser Trigger** node to a workflow and copy its **production URL**.
2. In Donut Browser, open a routine and add the URL under **Send results to**. Donut shows the signing
   secret once.
3. In the node, make a **Donut Browser Webhook API** credential with that secret.
4. Activate the workflow. Click **Test** in Donut.

### Output

| Field | |
| --- | --- |
| `event` | `run.finished`, `batch.finished` or `run.needs_you` |
| `id`, `createdAt` | the delivery and its time |
| `routine` | `id` and `name` of the routine |
| `run` | for one profile: its status, result and `data`, the row with your columns |
| `batch` | for all profiles: `batchId`, `runs` and `statuses` |
| `question` | what the run waits for |
| `test` | `true` for a delivery from the **Test** button |

The node refuses a delivery with a wrong signature with `401`, and starts the workflow once for each
run that ends. The [webhook reference](https://donutbrowser.com/docs/agent-integrations/) has all fields.

## Help

Open an [issue](https://github.com/donutbrowser/integrations/issues) or write to contact@donutbrowser.com.

MIT license.
