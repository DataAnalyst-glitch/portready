# Privacy

PortReady runs on Atlassian Forge inside your Jira site.

## What it stores

- **In your Jira work items:** shipment details (vessel, B/L, container, port, dates, free days, rates, holds, document status), trade details you enter (seller, buyer, importer, consignee, manufacturer and ship-to names and addresses, goods, country of origin, HTS number, stuffing location, consolidator, customs value, duty rate), invoice text you save, lines you confirm, drafts and requests you approve as comments, and the work items it creates.
- **In Forge app storage:** lists of the work item ids and keys it created, one time zone per Jira project (from the last person who opened the page), and the result of the last rule-text check. No storage key or value holds an account id, name or email address. Earlier versions kept a time zone against your account id; it is deleted when you next open the page.
- **In Forge logs, visible to the developer:** error messages, which can include work item keys and Jira's own error text, and the result of the rule-text check.

## Personal data

PortReady keeps no record about its users. Trade details and invoice text are whatever you type or paste into your own Jira work items, so they can include a contact person's name, address, email or phone number, or the name of an importer who is an individual. Do not enter tax ID or Social Security numbers; trade details refuse the common formats, and drafts tell you to give importer and consignee numbers to your broker directly. A commercial invoice you paste for checking is not saved.

## What leaves Jira

The app calls one outside host, `www.ecfr.gov`, to read public rule text. It sends no user or shipment data. It has no analytics and sends no email.

## Rovo and MCP

If you use Port Desk or the MCP tools, the text and results they work with, including a saved invoice, are processed by Atlassian Rovo and by the client you connect. Their own terms apply.

## Access and removal

The app reads and writes Jira as you, so Jira permissions apply. Anyone who can view a work item may be able to read the data saved on it. Deleting a work item removes the data saved on it. Apart from the old time zone entry described above, the app does not itself delete its storage entries.

## Contact

[GitHub Issues](https://github.com/DataAnalyst-glitch/portready/issues). Do not post real shipment or invoice data there.
