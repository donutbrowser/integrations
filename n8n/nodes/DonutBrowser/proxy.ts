import type { IDataObject, INodeProperties } from 'n8n-workflow';

import { request } from './api';
import { idOf, limited, limitFields, on, type Operation } from './operation';

export const proxyOperations: Record<string, Operation> = {
	async create(item) {
		const text = (field: string): string => this.getNodeParameter(field, item, '') as string;
		return await request.call(this, 'POST', '/v1/proxies', {
			body: {
				name: text('name'),
				proxy_settings: {
					proxy_type: text('proxyType'),
					host: text('host'),
					port: this.getNodeParameter('port', item) as number,
					username: text('username') || null,
					password: text('password') || null,
				},
			},
		});
	},

	async delete(item) {
		await request.call(this, 'DELETE', `/v1/proxies/${idOf(this, 'proxyId', item)}`);
		return { deleted: true };
	},

	async getAll(item) {
		// The answer is the list itself.
		const proxies = (await request.call(this, 'GET', '/v1/proxies')) as unknown as IDataObject[];
		return limited(this, item, proxies);
	},
};

export const proxyFields: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['proxy'] } },
		options: [
			{
				name: 'Create',
				value: 'create',
				action: 'Create a proxy',
				description: 'Save a proxy that profiles can use',
			},
			{
				name: 'Delete',
				value: 'delete',
				action: 'Delete a proxy',
				description: 'Delete a proxy permanently',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many proxies',
				description: 'Retrieve a list of proxies',
			},
		],
		default: 'getAll',
	},
	{
		displayName: 'Proxy Name or ID',
		name: 'proxyId',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getProxies' },
		default: '',
		required: true,
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
		displayOptions: on('proxy', ['delete']),
	},
	{
		displayName: 'Name',
		name: 'name',
		type: 'string',
		default: '',
		required: true,
		displayOptions: on('proxy', ['create']),
	},
	{
		displayName: 'Type',
		name: 'proxyType',
		type: 'options',
		default: 'http',
		options: [
			{ name: 'HTTP', value: 'http' },
			{ name: 'HTTPS', value: 'https' },
			{ name: 'SOCKS4', value: 'socks4' },
			{ name: 'SOCKS5', value: 'socks5' },
		],
		displayOptions: on('proxy', ['create']),
	},
	{
		displayName: 'Host',
		name: 'host',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'e.g. proxy.example.com',
		displayOptions: on('proxy', ['create']),
	},
	{
		displayName: 'Port',
		name: 'port',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 65535 },
		default: 8080,
		required: true,
		displayOptions: on('proxy', ['create']),
	},
	{
		displayName: 'Username',
		name: 'username',
		type: 'string',
		default: '',
		displayOptions: on('proxy', ['create']),
	},
	{
		displayName: 'Password',
		name: 'password',
		type: 'string',
		typeOptions: { password: true },
		default: '',
		displayOptions: on('proxy', ['create']),
	},
	...limitFields('proxy'),
];
