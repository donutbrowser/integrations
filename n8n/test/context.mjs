import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { DonutBrowser } = createRequire(import.meta.url)('../dist/nodes/DonutBrowser/DonutBrowser.node.js');

export const node = { id: '1', name: 'Donut Browser', type: 'donutBrowser', typeVersion: 1, position: [0, 0], parameters: {} };

/** Runs the node with the parts of n8n that it uses. */
export async function run(parameters, { token, baseUrl, continueOnFail = false }) {
	const context = {
		getNode: () => node,
		getInputData: () => [{ json: {} }],
		continueOnFail: () => continueOnFail,
		getCredentials: async () => ({ apiToken: token, baseUrl }),
		getNodeParameter(name, _item, fallback) {
			const value = parameters[name] ?? fallback;
			assert.notEqual(value, undefined, `parameter ${name}`);
			return value;
		},
		helpers: {
			returnJsonArray: (data) => (Array.isArray(data) ? data : [data]).map((json) => ({ json })),
			constructExecutionMetaData: (items) => items,
			async httpRequestWithAuthentication(_type, { method, url, body, qs }) {
				const address = new URL(url);
				for (const [key, value] of Object.entries(qs ?? {})) address.searchParams.set(key, value);
				const response = await fetch(address, {
					method,
					headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
					body: body && JSON.stringify(body),
				});
				const text = await response.text();
				if (!response.ok) {
					throw Object.assign(new Error(`Request failed with status code ${response.status}`), {
						httpCode: String(response.status),
						response: { status: response.status, data: text && JSON.parse(text) },
					});
				}
				return text ? JSON.parse(text) : '';
			},
		},
	};
	const [items] = await new DonutBrowser().execute.call(context);
	return items.map(({ json }) => json);
}
