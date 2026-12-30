// Runs each operation against Donut Browser itself. Use an app with test data: it makes and deletes
// profiles and proxies, and a task uses credits. Usage: app.mjs DONUT_URL DONUT_TOKEN [launch|refused] [task] [question]
// `question` needs an agent that asks: the mock of the app's test build does when a task has "[question]".

import assert from 'node:assert/strict';

import { run } from './context.mjs';

const [baseUrl, token, ...parts] = process.argv.slice(2);
const donut = (resource, operation, parameters = {}, options = {}) =>
	run({ resource, operation, ...parameters }, { baseUrl, token, ...options });
const step = async (name, work) => {
	const value = await work();
	console.log(`ok: ${name}`);
	return value;
};

const proxy = await step('create a proxy', async () => {
	const [made] = await donut('proxy', 'create', { name: 'n8n test', proxyType: 'http', host: '127.0.0.1', port: 9 });
	assert.ok(made.id);
	return made;
});
await step('list proxies', async () => {
	const proxies = await donut('proxy', 'getAll', { returnAll: true });
	assert.ok(proxies.some(({ id }) => id === proxy.id));
});

const profile = await step('create a profile', async () => {
	const [made] = await donut('profile', 'create', { name: 'n8n test', options: { tags: 'n8n, test' } });
	assert.ok(made.id);
	assert.deepEqual([...made.tags].sort(), ['n8n', 'test']);
	return made;
});
const profileId = profile.id;
await step('get and filter profiles', async () => {
	assert.equal((await donut('profile', 'get', { profileId }))[0].name, 'n8n test');
	const found = await donut('profile', 'getAll', { returnAll: true, filters: { tag: 'n8n', name: 'N8N', running: false } });
	assert.ok(found.some(({ id }) => id === profileId));
});
await step('import cookies', async () => {
	const cookies = [{ name: 'a', value: '1', domain: '.example.com', path: '/', secure: true, expirationDate: 4102444800 }];
	const [answer] = await donut('profile', 'importCookies', { profileId, cookies });
	assert.equal(answer.cookies_imported, 1);
});

if (parts.includes('launch')) {
	await step('launch, open a page and stop', async () => {
		const [launched] = await donut('profile', 'launch', { profileId, headless: true, url: 'about:blank' });
		assert.equal(launched.profile_id, profileId);
		const version = await (await fetch(`${launched.cdp_url}/json/version`)).json();
		assert.ok(version.webSocketDebuggerUrl);
		await donut('profile', 'openUrl', { profileId, url: 'https://example.com' });
		assert.equal((await donut('profile', 'get', { profileId }))[0].is_running, true);
		await donut('profile', 'stop', { profileId });
	});
}
if (parts.includes('refused')) {
	await step('a plan without automation gets a clear message', async () => {
		const [answer] = await donut('profile', 'launch', { profileId, headless: true }, { continueOnFail: true });
		assert.match(answer.error, /Pro, Team or Enterprise/);
	});
}

if (parts.includes('task')) {
	await step('give a task and wait for its end', async () => {
		const [task] = await donut('task', 'start', {
			task: 'Read the title of the page',
			profilesBy: 'ids',
			profileIds: profileId,
			waitMinutes: 1,
			options: { startUrl: 'https://example.com', mostCredits: 50, columns: { column: [{ name: 'title', type: 'text' }] } },
		});
		console.log(`   ${task.state}: ${task.summary}`);
		assert.equal(task.state, 'finished');
		assert.equal(task.profiles[0].profile_id, profileId);
		assert.equal(task.profiles[0].state, 'done');
		assert.ok(task.profiles[0].data ?? task.profiles[0].answer);
		assert.equal((await donut('task', 'get', { taskId: task.task_id }))[0].task_id, task.task_id);
		await donut('task', 'stop', { taskId: task.task_id });
	});
}

if (parts.includes('question')) {
	await step('answer a question of the agent', async () => {
		const [task] = await donut('task', 'start', {
			task: 'Sign in [question]',
			profilesBy: 'tag',
			tag: 'n8n',
			waitMinutes: 1,
			options: { startUrl: 'https://example.com', mostCredits: 50 },
		});
		assert.equal(task.state, 'waiting');
		const [{ profile_id, question_id, kind, text }] = task.waiting;
		console.log(`   ${kind}: ${text}`);
		const answer = { taskId: task.task_id, profileId: profile_id, questionId: question_id, text: '1234' };
		assert.equal((await donut('task', 'answer', answer))[0].answered, true);
		let state;
		for (let tries = 0; tries < 30 && state !== 'finished'; tries++) {
			await new Promise((resolve) => setTimeout(resolve, 1000));
			[{ state }] = await donut('task', 'get', { taskId: task.task_id });
		}
		assert.equal(state, 'finished');
	});
}

await step('a wrong token and an unknown profile get clear messages', async () => {
	const message = async (parameters, options) =>
		(await donut('profile', 'get', parameters, { continueOnFail: true, ...options }))[0].error;
	assert.match(await message({ profileId }, { token: 'wrong' }), /token is wrong/);
	assert.ok(await message({ profileId: '00000000-0000-4000-8000-000000000000' }));
});
await step('delete the profile and the proxy', async () => {
	await donut('profile', 'delete', { profileId });
	await donut('proxy', 'delete', { proxyId: proxy.id });
	assert.ok(!(await donut('proxy', 'getAll', { returnAll: true })).some(({ id }) => id === proxy.id));
});
