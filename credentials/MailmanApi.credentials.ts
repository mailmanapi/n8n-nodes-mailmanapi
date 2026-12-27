import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class MailmanApi implements ICredentialType {
	name = 'mailmanApi';
	displayName = 'Mailman API';
	documentationUrl = 'https://mailmanapi.com/account';
	icon = 'file:../nodes/MailmanApi/mailmanApi.svg' as const;
	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
		},
	];
	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey}}' } },
	};
	test: ICredentialTestRequest = {
		request: { baseURL: 'https://mailmanapi.com', url: '/v1/balance', method: 'GET' },
	};
}
