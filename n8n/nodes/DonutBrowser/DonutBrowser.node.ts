import {
	NodeConnectionTypes,
	NodeOperationError,
	type IDataObject,
	type IExecuteFunctions,
	type ILoadOptionsFunctions,
	type INodeExecutionData,
	type INodePropertyOptions,
	type INodeType,
	type INodeTypeDescription,
} from 'n8n-workflow';

import { request } from './api';
import type { Operation } from './operation';
import { profileFields, profileOperations } from './profile';
import { proxyFields, proxyOperations } from './proxy';
import { taskFields, taskOperations } from './task';

const OPERATIONS: Record<string, Record<string, Operation>> = {
	profile: profileOperations,
	proxy: proxyOperations,
	task: taskOperations,
};

const asOptions = (items: IDataObject[]): INodePropertyOptions[] =>
	items.map(({ id, name }) => ({ name: String(name), value: String(id) }));

export class DonutBrowser implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Donut Browser',
		name: 'donutBrowser',
		icon: {
			light: 'file:../../icons/donutbrowser.svg',
			dark: 'file:../../icons/donutbrowser.dark.svg',
		},
		group: ['transform'],
		version: 1,
		subtitle: '={{ $parameter["operation"] + ": " + $parameter["resource"] }}',
		description: 'Launch browser profiles and give them tasks',
		defaults: { name: 'Donut Browser' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [{ name: 'donutBrowserApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Agent Task', value: 'task' },
					{ name: 'Profile', value: 'profile' },
					{ name: 'Proxy', value: 'proxy' },
				],
				default: 'profile',
			},
			...profileFields,
			...proxyFields,
			...taskFields,
		],
	};

	methods = {
		loadOptions: {
			async getGroups(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return asOptions((await request.call(this, 'GET', '/v1/groups')) as unknown as IDataObject[]);
			},
			async getProfiles(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const { profiles } = await request.call(this, 'GET', '/v1/profiles');
				return asOptions(profiles as IDataObject[]);
			},
			async getProxies(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return asOptions(
					(await request.call(this, 'GET', '/v1/proxies')) as unknown as IDataObject[],
				);
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const resource = this.getNodeParameter('resource', 0) as string;
		const operation = this.getNodeParameter('operation', 0) as string;
		const run = OPERATIONS[resource][operation];

		const output: INodeExecutionData[] = [];
		for (let item = 0; item < this.getInputData().length; item++) {
			try {
				const result = this.helpers.returnJsonArray(await run.call(this, item));
				output.push(...this.helpers.constructExecutionMetaData(result, { itemData: { item } }));
			} catch (error) {
				if (!this.continueOnFail()) {
					throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: item });
				}
				output.push({ json: { error: (error as Error).message }, pairedItem: { item } });
			}
		}
		return [output];
	}
}
