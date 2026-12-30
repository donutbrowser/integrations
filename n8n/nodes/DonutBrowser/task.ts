import type { IDataObject, IExecuteFunctions, INodeProperties } from 'n8n-workflow';

import { request } from './api';
import { entries, idOf, on, type Operation } from './operation';

/** The most seconds that one read of a task waits in the app. */
const READ_SECONDS = 25;

interface Column {
	name: string;
	type: string;
}

interface StartOptions {
	columns?: { column?: Column[] };
	effort?: string;
	mostCredits?: number;
	startUrl?: string;
}

export const taskOperations: Record<string, Operation> = {
	async answer(item) {
		return await request.call(this, 'POST', `/v1/agent/tasks/${idOf(this, 'taskId', item)}/answer`, {
			body: {
				profile_id: this.getNodeParameter('profileId', item) as string,
				question_id: this.getNodeParameter('questionId', item) as string,
				text: this.getNodeParameter('text', item) as string,
			},
		});
	},

	async get(item) {
		return await readTask(this, idOf(this, 'taskId', item), 0);
	},

	async start(item) {
		const { columns, effort, mostCredits, startUrl } = this.getNodeParameter(
			'options',
			item,
			{},
		) as StartOptions;
		const started = await request.call(this, 'POST', '/v1/agent/tasks', {
			body: {
				task: this.getNodeParameter('task', item) as string,
				...profilesOf(this, item),
				...(columns?.column?.length && { columns: columns.column.map(({ name, type }) => ({ name, type })) }),
				...(effort && { effort }),
				...(mostCredits && { most_credits: mostCredits }),
				...(startUrl && { start_url: startUrl }),
			},
		});
		const minutes = this.getNodeParameter('waitMinutes', item) as number;
		return minutes > 0 ? await waitForEnd(this, String(started.task_id), minutes) : started;
	},

	async stop(item) {
		return await request.call(this, 'POST', `/v1/agent/tasks/${idOf(this, 'taskId', item)}/stop`);
	},
};

function profilesOf(context: IExecuteFunctions, item: number): IDataObject {
	const by = context.getNodeParameter('profilesBy', item) as string;
	if (by === 'ids') {
		return { profile_ids: entries(context.getNodeParameter('profileIds', item)) };
	}
	return { [by]: context.getNodeParameter(by, item) as string };
}

/** Reads until the task ends, or until it has a question that this workflow can answer. */
async function waitForEnd(
	context: IExecuteFunctions,
	id: string,
	minutes: number,
): Promise<IDataObject> {
	const end = Date.now() + minutes * 60_000;
	let task: IDataObject;
	do {
		const left = Math.max(1, Math.ceil((end - Date.now()) / 1000));
		task = await readTask(context, encodeURIComponent(id), Math.min(READ_SECONDS, left));
	} while (task.state !== 'finished' && !hasQuestion(task) && Date.now() < end);
	return task;
}

function hasQuestion({ waiting }: IDataObject): boolean {
	return ((waiting as IDataObject[] | undefined) ?? []).some(
		({ answered_by }) => answered_by === 'you',
	);
}

/** A task with the rows of all its profiles. */
async function readTask(
	context: IExecuteFunctions,
	id: string,
	waitSeconds: number,
): Promise<IDataObject> {
	const path = `/v1/agent/tasks/${id}`;
	const { next_cursor, ...task } = await request.call(context, 'GET', path, {
		qs: { wait_seconds: waitSeconds },
	});
	const rows = task.profiles as IDataObject[];
	let cursor = next_cursor;
	while (cursor) {
		const page = await request.call(context, 'GET', path, { qs: { cursor } });
		for (const row of page.profiles as IDataObject[]) add(rows, row);
		cursor = page.next_cursor;
	}
	return task;
}

/** A list that is too long for one page goes on in the next one. */
function add(rows: IDataObject[], row: IDataObject): void {
	const last = rows[rows.length - 1];
	if (last?.profile_id !== row.profile_id || !Array.isArray(last.data) || !Array.isArray(row.data)) {
		rows.push(row);
		return;
	}
	last.data = [...last.data, ...row.data] as IDataObject[];
}

export const taskFields: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['task'] } },
		options: [
			{
				name: 'Answer',
				value: 'answer',
				action: 'Answer a question of a task',
				description: 'Answer a question that the agent asked, for example with a code',
			},
			{
				name: 'Get',
				value: 'get',
				action: 'Get a task',
				description: 'Retrieve the state and the results of a task',
			},
			{
				name: 'Start',
				value: 'start',
				action: 'Start a task',
				description: "Give Donut's agent a job in one or more profiles. This uses credits.",
			},
			{
				name: 'Stop',
				value: 'stop',
				action: 'Stop a task',
				description: 'Stop a task in all its profiles',
			},
		],
		default: 'start',
	},
	{
		displayName: 'Task ID',
		name: 'taskId',
		type: 'string',
		default: '',
		required: true,
		displayOptions: on('task', ['answer', 'get', 'stop']),
	},
	{
		displayName: 'Profile ID',
		name: 'profileId',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'e.g. {{ $json.waiting[0].profile_id }}',
		displayOptions: on('task', ['answer']),
	},
	{
		displayName: 'Question ID',
		name: 'questionId',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'e.g. {{ $json.waiting[0].question_id }}',
		displayOptions: on('task', ['answer']),
	},
	{
		displayName: 'Answer',
		name: 'text',
		type: 'string',
		default: '',
		required: true,
		displayOptions: on('task', ['answer']),
	},
	{
		displayName: 'Task',
		name: 'task',
		type: 'string',
		typeOptions: { rows: 4 },
		default: '',
		required: true,
		placeholder: 'e.g. Open the orders page and list all orders that are not sent',
		description: 'What to do in each profile, in plain words',
		displayOptions: on('task', ['start']),
	},
	{
		displayName: 'Profiles By',
		name: 'profilesBy',
		type: 'options',
		default: 'ids',
		options: [
			{ name: 'Group', value: 'group' },
			{ name: 'ID', value: 'ids' },
			{ name: 'Tag', value: 'tag' },
		],
		description: 'How to choose the profiles that do the task',
		displayOptions: on('task', ['start']),
	},
	{
		displayName: 'Profile IDs',
		name: 'profileIds',
		type: 'string',
		default: '',
		required: true,
		description: 'One or more profile IDs with commas between them',
		displayOptions: { show: { resource: ['task'], operation: ['start'], profilesBy: ['ids'] } },
	},
	{
		displayName: 'Group',
		name: 'group',
		type: 'string',
		default: '',
		required: true,
		description: 'The name or ID of a group. All its profiles do the task.',
		displayOptions: { show: { resource: ['task'], operation: ['start'], profilesBy: ['group'] } },
	},
	{
		displayName: 'Tag',
		name: 'tag',
		type: 'string',
		default: '',
		required: true,
		description: 'All profiles with this tag do the task',
		displayOptions: { show: { resource: ['task'], operation: ['start'], profilesBy: ['tag'] } },
	},
	{
		displayName: 'Wait for the Result (Minutes)',
		name: 'waitMinutes',
		type: 'number',
		typeOptions: { minValue: 0 },
		default: 10,
		description:
			'How long to wait for the end of the task. With 0, the node returns the task ID at once. The node also returns when the agent has a question.',
		displayOptions: on('task', ['start']),
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add option',
		default: {},
		displayOptions: on('task', ['start']),
		options: [
			{
				displayName: 'Columns',
				name: 'columns',
				type: 'fixedCollection',
				typeOptions: { multipleValues: true },
				default: {},
				placeholder: 'Add column',
				description: 'The fields of the result',
				options: [
					{
						displayName: 'Column',
						name: 'column',
						values: [
							{
								displayName: 'Name',
								name: 'name',
								type: 'string',
								default: '',
							},
							{
								displayName: 'Type',
								name: 'type',
								type: 'options',
								default: 'text',
								options: [
									{ name: 'Number', value: 'number' },
									{ name: 'Text', value: 'text' },
									{ name: 'URL', value: 'url' },
									{ name: 'Yes or No', value: 'bool' },
								],
							},
						],
					},
				],
			},
			{
				displayName: 'Effort',
				name: 'effort',
				type: 'options',
				default: 'standard',
				options: [
					{ name: 'Fast', value: 'fast' },
					{ name: 'Standard', value: 'standard' },
					{ name: 'Thorough', value: 'thorough' },
				],
			},
			{
				displayName: 'Most Credits',
				name: 'mostCredits',
				type: 'number',
				typeOptions: { minValue: 1 },
				default: 50,
				description: 'About the most credits that the task uses, over all profiles',
			},
			{
				displayName: 'Start URL',
				name: 'startUrl',
				type: 'string',
				default: '',
				placeholder: 'e.g. https://example.com/orders',
			},
		],
	},
];
