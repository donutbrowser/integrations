import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createRequire } from 'node:module';
import { after, before, beforeEach, test } from 'node:test';

import { node, run as runNode } from './context.mjs';
import { startFakeDonut, TOKEN } from './fake-donut.mjs';

const require = createRequire(import.meta.url);
const { isSignatureValid } = require('../dist/nodes/DonutBrowserTrigger/signature.js');

let donut;
before(async () => {
	donut = await startFakeDonut();
});
beforeEach(() => {
	donut.calls.length = 0;
});
after(() => donut.close());

const run = (parameters, options) =>
	runNode(parameters, { token: TOKEN, baseUrl: `${donut.url}/`, ...options });

const last = () => donut.calls.at(-1);

test('launch gives the DevTools address on the host of the API', async () => {
	const [answer] = await run({ resource: 'profile', operation: 'launch', profileId: ' p1 ', url: 'https://example.com', headless: true });
	assert.equal(answer.cdp_url, 'http://127.0.0.1:53127');
	assert.deepEqual(last(), { method: 'POST', path: '/v1/profiles/p1/run', query: '', body: { headless: true, url: 'https://example.com' } });
});

test('the filters choose profiles', async () => {
	const names = async (filters, more = { returnAll: true }) =>
		(await run({ resource: 'profile', operation: 'getAll', filters, ...more })).map(({ name }) => name);
	assert.deepEqual(await names({}), ['Shop One', 'Shop Two', 'Mail']);
	assert.deepEqual(await names({}, { returnAll: false, limit: 2 }), ['Shop One', 'Shop Two']);
	assert.deepEqual(await names({ tag: 'shop', running: false }), ['Shop One']);
	assert.deepEqual(await names({ groupId: 'g1' }), ['Shop One']);
	assert.deepEqual(await names({ name: 'MAIL' }), ['Mail']);
});

test('create sends only the options that are set', async () => {
	await run({ resource: 'profile', operation: 'create', name: 'A' });
	assert.deepEqual(last().body, { name: 'A', browser: 'wayfern' });
	await run({ resource: 'profile', operation: 'create', name: 'B', options: { groupId: 'g1', os: 'macos', proxyId: 'x1', tags: 'a, b ,', temporary: true } });
	assert.deepEqual(last().body, { name: 'B', browser: 'wayfern', group_id: 'g1', proxy_id: 'x1', temporary: true, tags: ['a', 'b'], wayfern_config: { os: 'macos' } });
});

test('cookies go as text, from text or from a list', async () => {
	const cookies = [{ name: 'a', value: '1', domain: 'example.com' }];
	await run({ resource: 'profile', operation: 'importCookies', profileId: 'p1', cookies });
	assert.deepEqual(last().body, { content: JSON.stringify(cookies) });
	await run({ resource: 'profile', operation: 'importCookies', profileId: 'p1', cookies: '# Netscape' });
	assert.deepEqual(last().body, { content: '# Netscape' });
});

test('answers without a body are clear', async () => {
	assert.deepEqual(await run({ resource: 'profile', operation: 'stop', profileId: 'p1' }), [{ stopped: true }]);
	assert.deepEqual(await run({ resource: 'profile', operation: 'delete', profileId: 'p1' }), [{ deleted: true }]);
	assert.deepEqual(await run({ resource: 'proxy', operation: 'delete', proxyId: 'x1' }), [{ deleted: true }]);
	assert.deepEqual(await run({ resource: 'profile', operation: 'openUrl', profileId: 'p1', url: 'https://example.com' }), [{ opened: true, url: 'https://example.com' }]);
});

test('a proxy without a login has no empty strings', async () => {
	await run({ resource: 'proxy', operation: 'create', name: 'P', proxyType: 'socks5', host: 'h', port: 1080 });
	assert.deepEqual(last().body.proxy_settings, { proxy_type: 'socks5', host: 'h', port: 1080, username: null, password: null });
	assert.equal((await run({ resource: 'proxy', operation: 'getAll', returnAll: true }))[0].name, 'Paris');
});

const start = { resource: 'task', operation: 'start', task: 'list', profilesBy: 'ids', profileIds: 'p1, p2', waitMinutes: 1 };

test('a task waits for its end and joins the pages of its rows', async () => {
	const [task] = await run({
		...start,
		options: { columns: { column: [{ name: 'n', type: 'number' }] }, effort: 'fast', mostCredits: 5, startUrl: 'https://example.com' },
	});
	assert.equal(task.state, 'finished');
	assert.deepEqual(task.profiles, [
		{ profile_id: 'p1', data: [{ n: 1 }, { n: 2 }, { n: 3 }] },
		{ profile_id: 'p2', data: [{ n: 4 }] },
	]);
	assert.deepEqual(donut.calls[0].body, {
		task: 'list',
		profile_ids: ['p1', 'p2'],
		columns: [{ name: 'n', type: 'number' }],
		effort: 'fast',
		most_credits: 5,
		start_url: 'https://example.com',
	});
});

test('a task returns at once with 0 minutes, and stops waiting at a question', async () => {
	const [started] = await run({ ...start, profilesBy: 'tag', tag: 'shop', waitMinutes: 0 });
	assert.equal(started.task_id, 't1');
	assert.deepEqual(donut.calls.map(({ body }) => body), [{ task: 'list', tag: 'shop' }]);
	const [asked] = await run({ ...start, task: 'ask' });
	assert.equal(asked.waiting[0].question_id, 'q1');
	await run({ resource: 'task', operation: 'answer', taskId: 'ask', profileId: 'p1', questionId: 'q1', text: '1234' });
	assert.deepEqual(last().body, { profile_id: 'p1', question_id: 'q1', text: '1234' });
	assert.equal((await run({ resource: 'task', operation: 'stop', taskId: 't1' }))[0].state, 'stopping');
});

test('a refusal says what to do', async () => {
	const failure = (parameters, options) => run(parameters, options).then(() => assert.fail('no error'), (error) => error.message);
	const launch = { resource: 'profile', operation: 'launch', profileId: 'free', headless: false };
	assert.match(await failure(launch), /Pro, Team or Enterprise/);
	assert.match(await failure({ ...launch, profileId: 'p1' }, { token: 'wrong' }), /token is wrong/);
	assert.match(await failure({ resource: 'profile', operation: 'importCookies', profileId: 'p2', cookies: '[]' }), /busy/);
	assert.match(await failure({ ...start, task: 'too much' }), /No credits are left/);
	const [item] = await run(launch, { continueOnFail: true });
	assert.match(item.error, /Pro, Team or Enterprise/);
});

test('only the signature of the exact body is valid', () => {
	const body = Buffer.from('{"id":"1"}');
	const sign = (secret) => `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
	assert.equal(isSignatureValid(body, sign('secret'), 'secret'), true);
	assert.equal(isSignatureValid(Buffer.from('{"id":"2"}'), sign('secret'), 'secret'), false);
	assert.equal(isSignatureValid(body, sign('other'), 'secret'), false);
	assert.equal(isSignatureValid(body, undefined, 'secret'), false);
	assert.equal(isSignatureValid(body, sign(''), ''), false);
	assert.equal(isSignatureValid(body, 'sha256=zz', 'secret'), false);
});

/** A trigger as after a start of n8n: only the saved data is left. */
function startTrigger(saved, { mode = 'webhook', workflow = 'w1' } = {}) {
	const path = require.resolve('../dist/nodes/DonutBrowserTrigger/DonutBrowserTrigger.node.js');
	delete require.cache[path];
	const { DonutBrowserTrigger } = require(path);
	const secret = 'ab'.repeat(32);
	return async (event, { signedWith = secret } = {}) => {
		const rawBody = Buffer.from(JSON.stringify(event));
		const signature = `sha256=${createHmac('sha256', signedWith).update(rawBody).digest('hex')}`;
		let answer;
		const response = { status: (code) => ({ json: (body) => (answer = [code, body]) }) };
		const { workflowData } = await new DonutBrowserTrigger().webhook.call({
			getRequestObject: () => ({ rawBody, headers: { 'x-donut-signature': signature } }),
			getResponseObject: () => response,
			getCredentials: async () => ({ signingSecret: secret }),
			getNodeParameter: () => ['run.finished', 'run.needs_you'],
			getWorkflowStaticData: () => saved(),
			getWorkflow: () => ({ id: workflow }),
			getNode: () => node,
			getMode: () => mode,
			helpers: { returnJsonArray: (json) => [{ json }] },
		});
		return { answer, starts: workflowData !== undefined };
	};
}

test('a run that ended starts the workflow once, also before n8n saved it', async () => {
	const finished = (id) => ({ id, event: 'run.finished', run: { runId: 'r1' } });
	// n8n gives each delivery the last saved data, which stays empty while the first execution runs.
	const deliver = startTrigger(() => ({}));
	assert.deepEqual(await deliver(finished('a')), { answer: [200, { ok: true }], starts: true });
	assert.deepEqual(await deliver(finished('b')), { answer: [200, { ok: true, repeated: true }], starts: false });
	assert.equal((await deliver({ id: 'c', event: 'run.finished', run: { runId: 'r2' } })).starts, true);
	// A run can need its person many times.
	const asks = { id: 'd', event: 'run.needs_you', run: { runId: 'r1' }, question: 'Which code?' };
	assert.equal((await deliver(asks)).starts, true);
	assert.equal((await deliver(asks)).starts, true);

	const saved = {};
	assert.equal((await startTrigger(() => saved)(finished('a'))).starts, true);
	assert.equal((await startTrigger(() => saved)(finished('b'))).starts, false);
});

test('a test in the editor always starts, and a refused delivery never does', async () => {
	const event = { id: 'a', event: 'run.finished', run: { runId: 'r1' } };
	const editor = startTrigger(() => ({}), { mode: 'manual' });
	assert.equal((await editor(event)).starts, true);
	assert.equal((await editor(event)).starts, true);
	const deliver = startTrigger(() => ({}));
	assert.deepEqual(await deliver(event, { signedWith: 'other' }), {
		answer: [401, { ok: false, error: 'The signature is not valid.' }],
		starts: false,
	});
	assert.equal((await deliver({ id: 'b', event: 'batch.finished', batch: { batchId: 'b1' } })).starts, false);
	assert.equal((await deliver(event)).starts, true);
});
