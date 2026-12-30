import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class DonutBrowserApi implements ICredentialType {
	name = 'donutBrowserApi';

	displayName = 'Donut Browser API';

	icon: Icon = {
		light: 'file:../icons/donutbrowser.svg',
		dark: 'file:../icons/donutbrowser.dark.svg',
	};

	documentationUrl = 'https://donutbrowser.com/docs/authentication/';

	properties: INodeProperties[] = [
		{
			displayName: 'API Token',
			name: 'apiToken',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'In Donut Browser, open Integrations > Local API, turn on the local API server and copy the authentication token',
		},
		{
			displayName: 'Address',
			name: 'baseUrl',
			type: 'string',
			default: 'http://127.0.0.1:10108',
			required: true,
			description:
				'The address on the Local API tab. When n8n runs in Docker Desktop on the same computer, use http://host.docker.internal:10108.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: { headers: { Authorization: '=Bearer {{$credentials.apiToken}}' } },
	};

	test: ICredentialTestRequest = {
		request: { baseURL: '={{$credentials.baseUrl.replace(/\\/+$/, "")}}', url: '/v1/groups' },
	};
}
