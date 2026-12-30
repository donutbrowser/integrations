// A stand-in for the local API of Donut Browser, with the answers that the app gives.

import { createServer } from 'node:http';

export const TOKEN = 'test-token';

const profile = (id, name, more = {}) => ({
	id,
	name,
	browser: 'wayfern',
	group_id: null,
	is_running: false,
	proxy_id: null,
	tags: [],
	...more,
});

export async function startFakeDonut() {
	const calls = [];
	const profiles = [
		profile('p1', 'Shop One', { group_id: 'g1', tags: ['shop'] }),
		profile('p2', 'Shop Two', { is_running: true, tags: ['shop', 'eu'] }),
		profile('p3', 'Mail'),
	];
	const reads = new Map();

	const routes = [
		['GET', /^\/v1\/groups$/, () => [200, [{ id: 'g1', name: 'Shops', profile_count: 1 }]]],
		['GET', /^\/v1\/profiles$/, () => [200, { profiles, total: profiles.length }]],
		['POST', /^\/v1\/profiles$/, ({ body }) => [200, { profile: profile('new', body.name, { tags: body.tags ?? [] }) }]],
		[
			'GET',
			/^\/v1\/profiles\/(\w+)$/,
			({ id }) => {
				const found = profiles.find((entry) => entry.id === id);
				return found ? [200, { profile: found }] : [404];
			},
		],
		['DELETE', /^\/v1\/profiles\/(\w+)$/, () => [204]],
		[
			'POST',
			/^\/v1\/profiles\/(\w+)\/run$/,
			({ id, body }) =>
				id === 'free'
					? [402]
					: [200, { profile_id: id, remote_debugging_port: 53127, headless: body.headless, attached: false }],
		],
		['POST', /^\/v1\/profiles\/(\w+)\/kill$/, () => [204]],
		['POST', /^\/v1\/profiles\/(\w+)\/open-url$/, () => [200]],
		['POST', /^\/v1\/profiles\/(\w+)\/cookies\/import$/, ({ id }) => (id === 'p2' ? [409] : [200, { cookies_imported: 2, cookies_replaced: 0, errors: [] }])],
		['GET', /^\/v1\/proxies$/, () => [200, [{ id: 'x1', name: 'Paris', proxy_settings: { proxy_type: 'http' } }]]],
		['POST', /^\/v1\/proxies$/, ({ body }) => [200, { id: 'x2', ...body }]],
		['DELETE', /^\/v1\/proxies\/(\w+)$/, () => [204]],
		[
			'POST',
			/^\/v1\/agent\/tasks$/,
			({ body }) =>
				body.task === 'too much'
					? [402, { code: 'NO_CREDITS', message: 'No credits are left.', buy_url: 'https://donutbrowser.com/account' }]
					: [200, { task_id: body.task === 'ask' ? 'ask' : 't1', state: 'running', profiles: 1 }],
		],
		[
			'GET',
			/^\/v1\/agent\/tasks\/(\w+)$/,
			({ id, query }) => {
				if (id === 'ask') {
					const waiting = [{ profile_id: 'p1', question_id: 'q1', kind: 'question', text: 'Which code?', answered_by: 'you' }];
					return [200, { task_id: id, state: 'waiting', summary: '', credits_used: 1, profiles: [], waiting }];
				}
				if (query.get('cursor') === '0:2') {
					return [200, { task_id: id, state: 'finished', summary: 'Done', credits_used: 3, profiles: [{ profile_id: 'p1', data: [{ n: 3 }] }, { profile_id: 'p2', data: [{ n: 4 }] }] }];
				}
				const count = (reads.get(id) ?? 0) + 1;
				reads.set(id, count);
				if (count === 1) return [200, { task_id: id, state: 'running', summary: '', credits_used: 0, profiles: [] }];
				return [200, { task_id: id, state: 'finished', summary: 'Done', credits_used: 3, profiles: [{ profile_id: 'p1', data: [{ n: 1 }, { n: 2 }] }], next_cursor: '0:2' }];
			},
		],
		['POST', /^\/v1\/agent\/tasks\/(\w+)\/answer$/, ({ id, body }) => [200, { task_id: id, profile_id: body.profile_id, answered: true }]],
		['POST', /^\/v1\/agent\/tasks\/(\w+)\/stop$/, ({ id }) => [200, { task_id: id, state: 'stopping' }]],
	];

	const server = createServer(async (request, response) => {
		const url = new URL(request.url, 'http://localhost');
		let text = '';
		for await (const chunk of request) text += chunk;
		const body = text ? JSON.parse(text) : undefined;
		calls.push({ method: request.method, path: url.pathname, query: url.search, body });
		const send = (status, answer) => {
			response.writeHead(status, answer === undefined ? {} : { 'content-type': 'application/json' });
			response.end(answer === undefined ? undefined : JSON.stringify(answer));
		};
		if (request.headers.authorization !== `Bearer ${TOKEN}`) return send(401);
		for (const [method, pattern, answer] of routes) {
			const match = method === request.method && pattern.exec(url.pathname);
			if (match) return send(...answer({ id: match[1], body, query: url.searchParams }));
		}
		return send(404);
	});
	await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
	return {
		calls,
		url: `http://127.0.0.1:${server.address().port}`,
		close: () => new Promise((resolve) => server.close(resolve)),
	};
}
