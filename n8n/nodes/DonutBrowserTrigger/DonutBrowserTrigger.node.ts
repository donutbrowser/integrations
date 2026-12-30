import {
	NodeConnectionTypes,
	type ICredentialsDecrypted,
	type ICredentialTestFunctions,
	type IDataObject,
	type INodeCredentialTestResult,
	type INodeType,
	type INodeTypeDescription,
	type IWebhookFunctions,
	type IWebhookResponseData,
} from 'n8n-workflow';

import { isSignatureValid } from './signature';

const ENDS_KEPT = 100;
const ENDS_KEPT_IN_PROCESS = 1000;

/** n8n saves the data of a node when its execution ends, and a repeated delivery can come before that. */
const endsInProcess = new Set<string>();

export class DonutBrowserTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Donut Browser Trigger',
		name: 'donutBrowserTrigger',
		icon: {
			light: 'file:../../icons/donutbrowser.svg',
			dark: 'file:../../icons/donutbrowser.dark.svg',
		},
		group: ['trigger'],
		version: 1,
		subtitle: '={{ $parameter["events"].join(", ") }}',
		description: 'Starts the workflow when a routine in Donut Browser ends or needs you',
		defaults: { name: 'Donut Browser Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{ name: 'donutBrowserWebhookApi', required: true, testedBy: 'donutBrowserSecretTest' },
		],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'donutbrowser',
				rawBody: true,
			},
		],
		properties: [
			{
				displayName:
					'In Donut Browser, open a routine and add the production URL of this node under <b>Send results to</b>. Donut shows the signing secret once: save it in the credential. Then activate the workflow and click <b>Test</b>.',
				name: 'notice',
				type: 'notice',
				default: '',
			},
			{
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				required: true,
				default: ['run.finished'],
				description: 'Donut sends the event that you selected for the URL. Other events are ignored.',
				options: [
					{
						name: 'All Runs Finished',
						value: 'batch.finished',
						description: 'A routine ended in all its profiles',
					},
					{
						name: 'Run Finished',
						value: 'run.finished',
						description: 'A routine ended in one profile',
					},
					{
						name: 'Run Needs You',
						value: 'run.needs_you',
						description: 'A profile waits for an approval, an answer or a captcha',
					},
				],
			},
		],
	};

	methods = {
		credentialTest: {
			async donutBrowserSecretTest(
				this: ICredentialTestFunctions,
				credential: ICredentialsDecrypted,
			): Promise<INodeCredentialTestResult> {
				// Donut has no address to test a signing secret against, so only its form is checked.
				const secret = String(credential.data?.signingSecret ?? '').trim();
				return secret.length >= 32
					? { status: 'OK', message: 'The secret has the correct form' }
					: { status: 'Error', message: 'This is not a signing secret of Donut Browser' };
			},
		},
	};

	// A person adds the URL in Donut Browser, so there is nothing to register or remove here.
	webhookMethods = {
		default: {
			async checkExists(): Promise<boolean> {
				return true;
			},
			async create(): Promise<boolean> {
				return true;
			},
			async delete(): Promise<boolean> {
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const request = this.getRequestObject();
		const answer = (status: number, body: IDataObject): IWebhookResponseData => {
			this.getResponseObject().status(status).json(body);
			return { noWebhookResponse: true };
		};

		const { signingSecret } = await this.getCredentials<{ signingSecret: string }>(
			'donutBrowserWebhookApi',
		);
		if (!request.rawBody) await request.readRawBody();
		const signature = request.headers['x-donut-signature'];
		if (!isSignatureValid(request.rawBody, String(signature ?? ''), signingSecret.trim())) {
			return answer(401, { ok: false, error: 'The signature is not valid.' });
		}

		const event = parseEvent(request.rawBody);
		if (typeof event?.id !== 'string' || typeof event.event !== 'string') {
			return answer(400, { ok: false, error: 'The body is not a known event.' });
		}
		const wanted = this.getNodeParameter('events', []) as string[];
		if (!wanted.includes(event.event)) return answer(200, { ok: true, ignored: event.event });

		const key = endOf(event);
		if (key && this.getMode() !== 'manual' && isRepeated(this, key)) {
			return answer(200, { ok: true, repeated: true });
		}

		return {
			...answer(200, { ok: true }),
			workflowData: [this.helpers.returnJsonArray(event)],
		};
	}
}

/** Donut sends an event again when it did not get the first answer, with a new event ID. */
function isRepeated(context: IWebhookFunctions, key: string): boolean {
	const memory = context.getWorkflowStaticData('node') as { ended?: string[] };
	const ended = memory.ended ?? [];
	const keyInProcess = [context.getWorkflow().id, context.getNode().id, key].join(' ');
	if (ended.includes(key) || endsInProcess.has(keyInProcess)) return true;

	memory.ended = [...ended, key].slice(-ENDS_KEPT);
	endsInProcess.add(keyInProcess);
	if (endsInProcess.size > ENDS_KEPT_IN_PROCESS) {
		endsInProcess.delete(endsInProcess.values().next().value as string);
	}
	return false;
}

/** What ended, for an event that comes once. A run can need its person many times. */
function endOf({ event, run, batch }: IDataObject): string | undefined {
	const id = event === 'run.finished' ? (run as IDataObject)?.runId : (batch as IDataObject)?.batchId;
	return typeof id === 'string' ? `${event as string}:${id}` : undefined;
}

function parseEvent(rawBody: Buffer): IDataObject | null {
	try {
		const body: unknown = JSON.parse(rawBody.toString('utf8'));
		return typeof body === 'object' ? (body as IDataObject | null) : null;
	} catch {
		// The caller answers 400.
		return null;
	}
}
