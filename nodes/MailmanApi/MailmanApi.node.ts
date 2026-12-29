import {
	NodeConnectionTypes,
	NodeOperationError,
	type IDataObject,
	type IExecuteFunctions,
	type IHttpRequestOptions,
	type INodeExecutionData,
	type INodeType,
	type INodeTypeDescription,
} from 'n8n-workflow';
import { fields } from './fields';

const base = 'https://mailmanapi.com/v1';
const summary = [
	'id',
	'state',
	'approval_url',
	'total_cents',
	'tracking_number',
	'receipt_url',
	'created_at',
	'updated_at',
	'timeline',
	'address_warning',
	'return_address_warning',
];

async function request(ctx: IExecuteFunctions, i: number): Promise<IHttpRequestOptions> {
	const read = (key: string) => ctx.getNodeParameter(key, i);
	const value = (key: string) => String(read(key)).trim();
	const fail = (message: string): never => {
		throw new NodeOperationError(ctx.getNode(), message, { itemIndex: i });
	};
	if (read('operation') === 'get') {
		const id = value('letterId');
		if (!/^mp_[a-z2-7]{20}$/.test(id)) fail('Enter the letter ID from Create. It starts with mp_.');
		return { method: 'GET', url: base + '/mail/' + id };
	}
	const body: IDataObject = {
		product: 'letter',
		service: value('service'),
		options: { color: read('color'), duplex: read('duplex') },
	};
	if (read('operation') === 'getPrice') {
		body.pages = Number(read('pages'));
		return { method: 'POST', url: base + '/quotes', body };
	}
	const id = value('requestId');
	if (!/^[a-zA-Z0-9._:-]{1,255}$/.test(id))
		fail('Use 1 to 255 letters, numbers, dots, dashes, colons or underscores for your letter ID.');
	const address = (prefix: string) => {
		const line2 = value(prefix + 'Line2');
		return {
			name: value(prefix + 'Name'),
			line1: value(prefix + 'Line1'),
			...(line2 ? { line2 } : {}),
			city: value(prefix + 'City'),
			state: value(prefix + 'State').toUpperCase(),
			zip: value(prefix + 'Zip'),
		};
	};
	body.to = address('recipient');
	body.from = address('sender');
	const source = value('source');
	if (source === 'pdf_base64') {
		const field = value('binaryPropertyName');
		ctx.helpers.assertBinaryData(i, field);
		const pdf = await ctx.helpers.getBinaryDataBuffer(i, field);
		if (pdf.length > 10 * 1024 * 1024) fail('Choose a PDF no larger than 10 MiB.');
		body.document = { pdf_base64: pdf.toString('base64') };
	} else if (source === 'pdf_url') {
		body.document = { pdf_url: value('pdfUrl') };
	} else if (source === 'text' || source === 'html') {
		body.document = { [source]: value(source) };
	} else fail('Choose a letter source.');
	if (read('send') === true) {
		const limit = Number(read('maxTotalCents'));
		if (!Number.isSafeInteger(limit) || limit < 1)
			fail('Enter the highest total allowed in whole cents before mailing.');
		body.send = true;
		body.max_total_cents = limit;
	}
	return { method: 'POST', url: base + '/mail?ref=n8n', headers: { 'Idempotency-Key': id }, body };
}

export class MailmanApi implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Mailman API Certified Mail',
		name: 'mailmanApi',
		icon: { light: 'file:mailmanApi.svg', dark: 'file:mailmanApi.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Send USPS Certified Mail with a signed return receipt, and regular letters',
		defaults: { name: 'Mailman API Certified Mail' },
		// n8n's nodes panel reads these words from here before the node is installed; the .node.json beside this file only counts afterwards.
		codex: {
			categories: ['Communication'],
			alias: [
				'USPS',
				'Certified Mail',
				'Certified Letter',
				'Send Letter',
				'Postal Mail',
				'Physical Mail',
				'Direct Mail',
				'Print and Mail',
				'Return Receipt',
				'Proof of Delivery',
				'Notice',
				'Post Office',
			],
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'mailmanApi', required: true }],
		properties: fields,
	};
	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const results: INodeExecutionData[] = [];
		for (let i = 0; i < items.length; i++) {
			try {
				const options = await request(this, i);
				const response = await this.helpers.httpRequestWithAuthentication.call(this, 'mailmanApi', {
					...options,
					json: true,
					returnFullResponse: true,
					ignoreHttpStatusErrors: true,
				});
				if (response.statusCode >= 400) {
					const detail = response.body?.error;
					const overLimit = detail?.code === 'over_max_total';
					const message = overLimit
						? 'The letter costs more than your limit. Nothing was sent.'
						: detail?.message || 'Mailman API returned HTTP ' + response.statusCode;
					const description = [
						overLimit
							? 'Check the price before raising your limit. Use a new ID if you change the request.'
							: detail?.fix,
						detail?.draft?.id && 'Check draft ' + detail.draft.id + ' with Get before retrying.',
					]
						.filter(Boolean)
						.join(' ');
					throw new NodeOperationError(this.getNode(), message, { description, itemIndex: i });
				}
				let json: IDataObject = response.body;
				if (this.getNodeParameter('operation', i) !== 'getPrice') {
					const mode = this.getNodeParameter(
						'output',
						i,
						this.getNodeParameter('simplify', i, true) ? 'simplified' : 'raw',
					);
					const keys =
						mode === 'selected'
							? ['id', ...(this.getNodeParameter('fields', i, []) as string[])]
							: summary;
					if (mode !== 'raw')
						json = Object.fromEntries(
							keys
								.filter((key) => Object.prototype.hasOwnProperty.call(json, key))
								.map((key) => [key, json[key]]),
						);
				}
				results.push({ json, pairedItem: { item: i } });
			} catch (error) {
				const problem = new NodeOperationError(this.getNode(), error.message, {
					itemIndex: i,
					description: error.description,
				});
				if (!this.continueOnFail()) throw problem;
				results.push({
					// n8n sends an item to the error output by this: a description beside the error alone kept it on the success output.
					// On the regular output n8n would drop the description for it.
					...(this.getNode().onError === 'continueErrorOutput' ? { error: problem } : {}),
					json: {
						error: error.message,
						...(error.description ? { description: error.description } : {}),
					},
					pairedItem: { item: i },
				});
			}
		}
		return [results];
	}
}
