import type { IDataObject, INodeProperties } from 'n8n-workflow';

import { baseUrl, request } from './api';
import {
	entries,
	groupOption,
	idOf,
	limited,
	limitFields,
	on,
	profileField,
	proxyOption,
	type Operation,
} from './operation';

interface CreateOptions {
	groupId?: string;
	os?: string;
	proxyId?: string;
	tags?: string;
	temporary?: boolean;
}

interface Filters {
	groupId?: string;
	name?: string;
	running?: boolean;
	tag?: string;
}

const pathOf = (id: string): string => `/v1/profiles/${id}`;

export const profileOperations: Record<string, Operation> = {
	async create(item) {
		const { groupId, os, proxyId, tags, temporary } = this.getNodeParameter(
			'options',
			item,
			{},
		) as CreateOptions;
		const { profile } = await request.call(this, 'POST', '/v1/profiles', {
			body: {
				name: this.getNodeParameter('name', item) as string,
				browser: 'wayfern',
				...(groupId && { group_id: groupId }),
				...(proxyId && { proxy_id: proxyId }),
				...(temporary && { temporary }),
				...(entries(tags).length > 0 && { tags: entries(tags) }),
				...(os && { wayfern_config: { os } }),
			},
		});
		return profile as IDataObject;
	},

	async delete(item) {
		await request.call(this, 'DELETE', pathOf(idOf(this, 'profileId', item)));
		return { deleted: true };
	},

	async get(item) {
		const { profile } = await request.call(this, 'GET', pathOf(idOf(this, 'profileId', item)));
		return profile as IDataObject;
	},

	async getAll(item) {
		const filters = this.getNodeParameter('filters', item, {}) as Filters;
		const { profiles } = await request.call(this, 'GET', '/v1/profiles');
		return limited(this, item, (profiles as IDataObject[]).filter(matches(filters)));
	},

	async importCookies(item) {
		const cookies = this.getNodeParameter('cookies', item) as unknown;
		return await request.call(
			this,
			'POST',
			`${pathOf(idOf(this, 'profileId', item))}/cookies/import`,
			{ body: { content: typeof cookies === 'string' ? cookies : JSON.stringify(cookies) } },
		);
	},

	async launch(item) {
		const url = this.getNodeParameter('url', item, '') as string;
		const answer = await request.call(
			this,
			'POST',
			`${pathOf(idOf(this, 'profileId', item))}/run`,
			{ body: { headless: this.getNodeParameter('headless', item) as boolean, ...(url && { url }) } },
		);
		const { protocol, hostname } = new URL(await baseUrl(this));
		return { ...answer, cdp_url: `${protocol}//${hostname}:${answer.remote_debugging_port}` };
	},

	async openUrl(item) {
		const url = this.getNodeParameter('url', item) as string;
		await request.call(this, 'POST', `${pathOf(idOf(this, 'profileId', item))}/open-url`, {
			body: { url },
		});
		return { opened: true, url };
	},

	async stop(item) {
		await request.call(this, 'POST', `${pathOf(idOf(this, 'profileId', item))}/kill`);
		return { stopped: true };
	},
};

function matches({ groupId, name, running, tag }: Filters): (profile: IDataObject) => boolean {
	const text = name?.trim().toLowerCase();
	return (profile) =>
		(!groupId || profile.group_id === groupId) &&
		(!text || String(profile.name).toLowerCase().includes(text)) &&
		(running === undefined || profile.is_running === running) &&
		(!tag?.trim() || (profile.tags as string[]).includes(tag.trim()));
}

export const profileFields: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['profile'] } },
		options: [
			{
				name: 'Create',
				value: 'create',
				action: 'Create a profile',
				description: 'Create a profile with its own fingerprint',
			},
			{
				name: 'Delete',
				value: 'delete',
				action: 'Delete a profile',
				description: 'Delete a profile and its browser data permanently',
			},
			{
				name: 'Get',
				value: 'get',
				action: 'Get a profile',
				description: 'Retrieve one profile',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many profiles',
				description: 'Retrieve a list of profiles',
			},
			{
				name: 'Import Cookies',
				value: 'importCookies',
				action: 'Import cookies into a profile',
				description: 'Add cookies to a closed profile, as JSON or cookies.txt',
			},
			{
				name: 'Launch',
				value: 'launch',
				action: 'Launch a profile',
				description: 'Open the browser of a profile and get its DevTools address',
			},
			{
				name: 'Open URL',
				value: 'openUrl',
				action: 'Open a URL in a profile',
				description: 'Open a page in the browser of a profile',
			},
			{
				name: 'Stop',
				value: 'stop',
				action: 'Stop a profile',
				description: 'Close the browser of a profile',
			},
		],
		default: 'getAll',
	},
	profileField(
		on('profile', ['delete', 'get', 'importCookies', 'launch', 'openUrl', 'stop']),
	),
	{
		displayName: 'Name',
		name: 'name',
		type: 'string',
		default: '',
		required: true,
		displayOptions: on('profile', ['create']),
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add option',
		default: {},
		displayOptions: on('profile', ['create']),
		options: [
			groupOption,
			{
				displayName: 'Operating System',
				name: 'os',
				type: 'options',
				default: 'windows',
				description:
					'The system that websites see. A system other than that of your computer needs Pro.',
				options: [
					{ name: 'Android', value: 'android' },
					{ name: 'iOS', value: 'ios' },
					{ name: 'Linux', value: 'linux' },
					{ name: 'macOS', value: 'macos' },
					{ name: 'Windows', value: 'windows' },
				],
			},
			proxyOption,
			{
				displayName: 'Tags',
				name: 'tags',
				type: 'string',
				default: '',
				placeholder: 'e.g. client-1, shop',
				description: 'Tags with commas between them',
			},
			{
				displayName: 'Temporary',
				name: 'temporary',
				type: 'boolean',
				default: false,
				description: 'Whether to keep the data in memory and delete the profile when its browser stops',
			},
		],
	},
	...limitFields('profile'),
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add filter',
		default: {},
		displayOptions: on('profile', ['getAll']),
		options: [
			groupOption,
			{
				displayName: 'Name Contains',
				name: 'name',
				type: 'string',
				default: '',
			},
			{
				displayName: 'Running',
				name: 'running',
				type: 'boolean',
				default: true,
				description: 'Whether the browser of the profile is open',
			},
			{
				displayName: 'Tag',
				name: 'tag',
				type: 'string',
				default: '',
			},
		],
	},
	{
		displayName: 'Cookies',
		name: 'cookies',
		type: 'string',
		typeOptions: { rows: 5 },
		default: '',
		required: true,
		description: 'A JSON list of cookies, or the content of a cookies.txt file',
		displayOptions: on('profile', ['importCookies']),
	},
	{
		displayName: 'URL',
		name: 'url',
		type: 'string',
		default: '',
		placeholder: 'e.g. https://example.com',
		description: 'The page to open. Without one, the profile opens as you left it.',
		displayOptions: on('profile', ['launch']),
	},
	{
		displayName: 'Headless',
		name: 'headless',
		type: 'boolean',
		default: false,
		description: 'Whether to run the browser without a window',
		displayOptions: on('profile', ['launch']),
	},
	{
		displayName: 'URL',
		name: 'url',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'e.g. https://example.com',
		displayOptions: on('profile', ['openUrl']),
	},
];
