import type { IDataObject, IExecuteFunctions, INodeProperties } from 'n8n-workflow';

/** Runs one operation for one input item. An array becomes one output item for each entry. */
export type Operation = (
	this: IExecuteFunctions,
	item: number,
) => Promise<IDataObject | IDataObject[]>;

/** Shows a field only for these operations of a resource. */
export const on = (
	resource: string,
	operation: string[],
): INodeProperties['displayOptions'] => ({ show: { resource: [resource], operation } });

/** The path segment of an ID field. */
export function idOf(context: IExecuteFunctions, field: string, item: number): string {
	return encodeURIComponent(String(context.getNodeParameter(field, item)).trim());
}

/** The entries of a field with commas, such as tags. */
export function entries(text: unknown): string[] {
	return String(text ?? '')
		.split(',')
		.map((entry) => entry.trim())
		.filter(Boolean);
}

/** The first items of a list, as its Return All and Limit fields say. */
export function limited(
	context: IExecuteFunctions,
	item: number,
	items: IDataObject[],
): IDataObject[] {
	if (context.getNodeParameter('returnAll', item) as boolean) return items;
	return items.slice(0, context.getNodeParameter('limit', item) as number);
}

export const limitFields = (resource: string): INodeProperties[] => [
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: on(resource, ['getAll']),
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: { show: { resource: [resource], operation: ['getAll'], returnAll: [false] } },
	},
];

export const profileField = (displayOptions: INodeProperties['displayOptions']): INodeProperties => ({
	displayName: 'Profile Name or ID',
	name: 'profileId',
	type: 'options',
	typeOptions: { loadOptionsMethod: 'getProfiles' },
	default: '',
	required: true,
	description:
		'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
	displayOptions,
});

export const groupOption: INodeProperties = {
	displayName: 'Group Name or ID',
	name: 'groupId',
	type: 'options',
	typeOptions: { loadOptionsMethod: 'getGroups' },
	default: '',
	description:
		'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
};

export const proxyOption: INodeProperties = {
	displayName: 'Proxy Name or ID',
	name: 'proxyId',
	type: 'options',
	typeOptions: { loadOptionsMethod: 'getProxies' },
	default: '',
	description:
		'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
};
