// Runs both nodes in a real n8n. Usage: e2e.mjs N8N_URL [DONUT_URL DONUT_TOKEN]
// Without an address of Donut Browser it uses the stand-in API. With FROM_NPM set, n8n first installs the
// package of this version from npm, as a person does it under Settings > Community nodes.

import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { startFakeDonut, TOKEN } from './fake-donut.mjs';
import { connect } from './n8n.mjs';

const [url, donutUrl, donutToken] = process.argv.slice(2);
const SECRET = 'ab'.repeat(32);
const fake = donutUrl ? undefined : await startFakeDonut();
const api = { apiToken: donutToken ?? TOKEN, baseUrl: donutUrl ?? fake.url };
const n8n = await connect(url);

if (process.env.FROM_NPM) {
	const { name, version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
	const installed = await n8n.call('POST', '/community-packages', { name });
	assert.equal(installed.installedVersion, version);
	const types = installed.installedNodes.map(({ type }) => type).sort();
	assert.deepEqual(types, [`${name}.donutBrowser`, `${name}.donutBrowserTrigger`]);
	console.log(`ok: ${name}@${version} installed from npm`);
}

const secret = await n8n.credential('donutBrowserWebhookApi', { signingSecret: SECRET });
const token = await n8n.credential('donutBrowserApi', api);
const status = async ({ id }, type, data) => (await n8n.testCredential(id, type, data)).status;
assert.equal(await status(secret, 'donutBrowserWebhookApi', { signingSecret: SECRET }), 'OK');
assert.equal(await status(secret, 'donutBrowserWebhookApi', { signingSecret: 'hello' }), 'Error');
assert.equal(await status(token, 'donutBrowserApi', api), 'OK');
assert.equal(await status(token, 'donutBrowserApi', { ...api, apiToken: 'wrong' }), 'Error');
console.log('ok: credentials');

const webhookId = randomUUID();
const action = (name, parameters) => ({
	name,
	type: 'n8n-nodes-donutbrowser.donutBrowser',
	typeVersion: 1,
	parameters,
	credentials: { donutBrowserApi: { id: token.id, name: 'Donut Browser' } },
});
await n8n.activate([
	{
		name: 'Donut Browser Trigger',
		type: 'n8n-nodes-donutbrowser.donutBrowserTrigger',
		typeVersion: 1,
		webhookId,
		parameters: { events: ['run.finished'] },
		credentials: { donutBrowserWebhookApi: { id: secret.id, name: 'Donut Browser' } },
	},
	action('Create', { resource: 'profile', operation: 'create', name: '={{ $json.run.data.name }}', options: { tags: 'n8n, test' } }),
	action('Read', { resource: 'profile', operation: 'get', profileId: '={{ $json.id }}' }),
	action('List', { resource: 'profile', operation: 'getAll', returnAll: true, filters: {} }),
]);

async function deliver(event, signature) {
	const body = JSON.stringify(event);
	const response = await fetch(`${url}/webhook/${webhookId}/donutbrowser`, {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			'x-donut-event': event.event,
			'x-donut-signature': signature ?? `sha256=${createHmac('sha256', SECRET).update(body).digest('hex')}`,
		},
		body,
	});
	return [response.status, await response.json()];
}

const name = `n8n ${randomUUID().slice(0, 8)}`;
const event = {
	id: randomUUID(),
	event: 'run.finished',
	createdAt: new Date().toISOString(),
	routine: { id: 'r1', name: 'Orders' },
	run: { runId: 'run1', batchId: 'batch1', profileId: 'p1', status: 'done', data: { name } },
};
const forged = () => deliver(event, `sha256=${'0'.repeat(64)}`);
// A new n8n registers the webhook some moments after the activation.
let refused = await forged();
for (let tries = 0; tries < 20 && refused[0] === 404; tries++) {
	await new Promise((resolve) => setTimeout(resolve, 500));
	refused = await forged();
}
assert.equal(refused[0], 401, JSON.stringify(refused));
assert.deepEqual(await deliver({ ...event, id: randomUUID(), event: 'batch.finished' }), [200, { ok: true, ignored: 'batch.finished' }]);
assert.deepEqual(await deliver(event), [200, { ok: true }]);
// A second try of the same delivery has a new ID.
assert.deepEqual(await deliver({ ...event, id: randomUUID() }), [200, { ok: true, repeated: true }]);

let results = [];
for (let tries = 0; tries < 30 && !results.some(({ finished }) => finished); tries++) {
	await new Promise((resolve) => setTimeout(resolve, 500));
	({ results } = await n8n.call('GET', '/executions'));
}
// The refused, the ignored and the repeated delivery start nothing.
assert.equal(results.length, 1);
const { data, status: ended } = await n8n.call('GET', `/executions/${results[0].id}`);
if (!donutUrl) {
	// The stand-in API does not keep the new profile, so the second step ends with its 404.
	assert.equal(ended, 'error');
	assert.ok(data.includes('Donut Browser does not know this ID'), data.slice(0, 2000));
} else {
	assert.equal(ended, 'success', data.slice(0, 2000));
}
assert.ok(data.includes(name));
assert.ok(!data.includes(SECRET) && !data.includes(api.apiToken));
console.log('ok: trigger and actions');
await fake?.close();
