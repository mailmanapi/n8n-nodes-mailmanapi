# Send USPS Certified Mail and letters from n8n with Mailman API

Turn a late rent notice, an invoice or a demand letter into USPS Certified Mail. We print it, mail it and send you the tracking number, and with a return receipt you also get the signature as a PDF. Regular letters work the same way.

By default, Create makes a free draft. Open its private `approval_url` to check the pages, see the price and pay. Keep this link and the workflow history private.

## Install

In a workflow, press **+**, search for **certified mail**, choose **Mailman API Certified Mail** and press **Install node**. An owner or admin does this once. It works in n8n's cloud and on your own server.

For a local checkout, run `npm ci` and `npm run dev` in the package folder.

## Credentials

Create a **Mailman API** credential. Paste just the key from [your account](https://mailmanapi.com/account) into **API Key**. The connection test reads the balance. The node adds the Bearer prefix for you.

## Test mode

For a free test without an account, make an empty POST request to `https://mailmanapi.com/v1/test-keys`. Use the returned `key` in a separate credential. Test letters never print or charge, even with **Mail It Right Away** on. Try **Test Address Refused** as the recipient name to see how a bad address stops a letter.

## Letter operations

### Create

Choose Certified Mail with a return receipt, Certified Mail without one, or regular mail. Enter the recipient and sender names, street addresses, cities, two-letter states and ZIP codes. Use text for ZIP codes to keep leading zeros. Choose color or both sides if needed.

For example, choose **Certified Mail With Return Receipt → Plain Text** and enter “Payment for invoice 241 is due on May 15.” Leave **Mail It Right Away** off. Save the returned `id`, `total_cents` and `approval_url`.

You can also supply HTML, a public HTTPS PDF link or **PDF From Binary Data**. For an invoice attached to the incoming item as `data`, set **Input Binary Field** to `data`. PDFs must be unencrypted, portrait US Letter and at most 10 MiB.

**Your ID for This Letter** prevents duplicate letters. The default is different for every step, run and item, so two Create steps in one workflow make two letters. To retry across runs, use a stable value such as `invoice-241-first-notice` and keep the request and API key the same. Use a different ID for each distinct letter.

**Mail It Right Away** skips review and pays from the prepaid balance. Enable sending without human approval and set a monthly cap in your account first. Set **Highest Total Allowed (Cents)** per letter, for example `1200` for $12.00. If a send fails and the error names a draft, look it up before retrying.

### Get Price

Choose **Certified Mail With Return Receipt**, enter `1` under **Pages** and leave both print switches off. Read `total_cents` for the balance price. A quote creates no draft.

### Get

Connect Create to Get and set **Letter ID** to `{{ $json.id }}`. This is the returned ID beginning with `mp_`. Check `state` and `tracking_number`. `receipt_url` is the signed return receipt as a PDF, once the recipient has signed. You also get `created_at`, `updated_at`, `timeline`, the approval link and the price.

Turn **Simplify** off for the full letter response. As an AI tool, choose **Simplified**, **Raw** or **Selected Fields**. Keep immediate mailing off if a person should review each letter.

## Example workflows

**An unpaid invoice.** A form asks who owes what, the notice writes itself, and the form opens the letter to read and pay. Every morning the tracking number and the signed return receipt go into an n8n data table. Import [late-notice.json](https://github.com/mailmanapi/n8n-nodes-mailmanapi/blob/main/examples/late-notice.json). It needs no other account.

**A spreadsheet.**

A new spreadsheet row creates a Certified Mail draft. The last step writes the approval link to that same row. Use a private sheet with these headers in row 1.

```text
NoticeID,Name,Street,City,State,ZIP,Letter,Approval
```

Format ZIP and NoticeID as plain text. Give every row a unique, permanent NoticeID such as `rent-241-may`. Fill in the whole row at once and leave Approval blank.

Import the JSON into n8n. Connect credentials on all three steps and select the same spreadsheet and tab in the first and last steps. Replace the example sender address. Start with a test key and an empty sheet with headers, then activate the workflow and add a row. Manual trigger tests can return existing rows.

```json
{
	"name": "Certified letter drafts",
	"nodes": [
		{
			"name": "New row",
			"id": "step-1",
			"position": [240, 240],
			"type": "n8n-nodes-base.googleSheetsTrigger",
			"typeVersion": 1,
			"parameters": {
				"documentId": {
					"__rl": true,
					"mode": "id",
					"value": "REPLACE_WITH_SPREADSHEET_ID"
				},
				"sheetName": {
					"__rl": true,
					"mode": "id",
					"value": "0"
				},
				"event": "rowAdded",
				"pollTimes": {
					"item": [
						{
							"mode": "everyMinute"
						}
					]
				},
				"options": {}
			}
		},
		{
			"name": "Certified draft",
			"id": "step-2",
			"position": [480, 240],
			"type": "@mailmanapi/n8n-nodes-mailmanapi.mailmanApi",
			"typeVersion": 1,
			"parameters": {
				"resource": "letter",
				"operation": "create",
				"service": "certified_err",
				"source": "text",
				"senderName": "Accounts",
				"senderLine1": "1 Main St",
				"senderCity": "Boston",
				"senderState": "MA",
				"senderZip": "02108",
				"send": false,
				"simplify": true,
				"requestId": "={{ $json.NoticeID }}",
				"recipientName": "={{ $json.Name }}",
				"recipientLine1": "={{ $json.Street }}",
				"recipientCity": "={{ $json.City }}",
				"recipientState": "={{ $json.State }}",
				"recipientZip": "={{ $json.ZIP }}",
				"text": "={{ $json.Letter }}"
			}
		},
		{
			"name": "Save approval link",
			"id": "step-3",
			"position": [720, 240],
			"type": "n8n-nodes-base.googleSheets",
			"typeVersion": 4.7,
			"parameters": {
				"documentId": {
					"__rl": true,
					"mode": "id",
					"value": "REPLACE_WITH_SPREADSHEET_ID"
				},
				"sheetName": {
					"__rl": true,
					"mode": "id",
					"value": "0"
				},
				"operation": "update",
				"columns": {
					"mappingMode": "defineBelow",
					"value": {
						"NoticeID": "={{ $('New row').item.json.NoticeID }}",
						"Approval": "={{ $json.approval_url }}"
					},
					"matchingColumns": ["NoticeID"],
					"schema": [
						{
							"id": "NoticeID",
							"displayName": "NoticeID",
							"required": false,
							"defaultMatch": false,
							"display": true,
							"type": "string",
							"canBeUsedToMatch": true
						},
						{
							"id": "Approval",
							"displayName": "Approval",
							"required": false,
							"defaultMatch": false,
							"display": true,
							"type": "string",
							"canBeUsedToMatch": true
						}
					]
				},
				"options": {}
			}
		}
	],
	"connections": {
		"New row": {
			"main": [
				[
					{
						"node": "Certified draft",
						"type": "main",
						"index": 0
					}
				]
			]
		},
		"Certified draft": {
			"main": [
				[
					{
						"node": "Save approval link",
						"type": "main",
						"index": 0
					}
				]
			]
		}
	},
	"settings": {
		"executionOrder": "v1"
	},
	"active": false
}
```

## Support

[API documentation](https://mailmanapi.com/developers) · [support@mailmanapi.com](mailto:support@mailmanapi.com)

Licensed under MIT.
