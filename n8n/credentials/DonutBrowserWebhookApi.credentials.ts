import type { Icon, ICredentialType, INodeProperties } from 'n8n-workflow';

export class DonutBrowserWebhookApi implements ICredentialType {
	name = 'donutBrowserWebhookApi';

	displayName = 'Donut Browser Webhook API';

	icon: Icon = {
		light: 'file:../icons/donutbrowser.svg',
		dark: 'file:../icons/donutbrowser.dark.svg',
	};

	documentationUrl = 'https://donutbrowser.com/docs/agent-integrations/';

	testedBy = 'donutBrowserSecretTest';

	properties: INodeProperties[] = [
		{
			displayName: 'Signing Secret',
			name: 'signingSecret',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description: 'Donut shows it once, when you add the URL of the trigger node to a routine',
		},
	];
}
