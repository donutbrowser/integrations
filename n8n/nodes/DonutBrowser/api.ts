import {
	NodeApiError,
	type IDataObject,
	type IExecuteFunctions,
	type IHttpRequestMethods,
	type ILoadOptionsFunctions,
	type JsonObject,
} from 'n8n-workflow';

type Context = IExecuteFunctions | ILoadOptionsFunctions;

interface RequestParts {
	body?: IDataObject;
	qs?: IDataObject;
}

/** What to do about a refusal that comes without words. */
const HINTS: Record<number, string> = {
	401: 'The API token is wrong. Copy it again from Integrations > Local API in Donut Browser.',
	402: 'Your plan does not include this. To launch profiles from n8n you need Pro, Team or Enterprise.',
	403: 'Open Donut Browser and accept the Wayfern terms, then try again.',
	404: 'Donut Browser does not know this ID.',
	409: 'The profile is busy. Close its browser, or wait until its task has ended.',
	429: 'The hourly limit of automation calls is reached. Try again later.',
};

/** The address of the local API, without a slash at the end. */
export async function baseUrl(context: Context): Promise<string> {
	const credentials = await context.getCredentials<{ baseUrl: string }>('donutBrowserApi');
	return credentials.baseUrl.trim().replace(/\/+$/, '');
}

export async function request(
	this: Context,
	method: IHttpRequestMethods,
	path: string,
	{ body, qs }: RequestParts = {},
): Promise<IDataObject> {
	try {
		const answer: unknown = await this.helpers.httpRequestWithAuthentication.call(
			this,
			'donutBrowserApi',
			{ method, url: `${await baseUrl(this)}${path}`, json: true, body, qs },
		);
		return (answer ?? {}) as IDataObject;
	} catch (error) {
		const failure = new NodeApiError(this.getNode(), error as JsonObject);
		const { message, description } = explain(error, failure);
		// Set here, because n8n ignores the options for an error that it wrapped before.
		if (message) failure.message = message;
		if (description) failure.description = description;
		throw failure;
	}
}

interface Explanation {
	message?: string;
	description?: string;
}

function explain(error: unknown, { httpCode }: NodeApiError): Explanation {
	const { code, cause, response, context } = error as {
		code?: string;
		cause?: { code?: string };
		response?: { data?: unknown };
		context?: { data?: unknown };
	};
	if ((code ?? cause?.code ?? httpCode) === 'ECONNREFUSED') {
		return {
			message: 'Donut Browser does not answer',
			description:
				'Open the app and turn on Integrations > Local API. Check the address in the credential: from Docker it is http://host.docker.internal:10108.',
		};
	}
	const refused = parseRefusal(response?.data ?? context?.data);
	const hint = HINTS[Number(httpCode)];
	if (refused.message) return { message: refused.message, description: refused.code };
	return { message: hint, description: refused.code };
}

/** The app answers with plain text or with `{"code", "message"}`. */
function parseRefusal(data: unknown): { code?: string; message?: string } {
	if (typeof data === 'string') {
		try {
			return parseRefusal(JSON.parse(data));
		} catch {
			// Plain text is the message.
			return { message: data.trim() || undefined };
		}
	}
	return (data as { code?: string; message?: string } | undefined) ?? {};
}
