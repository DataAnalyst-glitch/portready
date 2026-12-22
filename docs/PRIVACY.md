# Privacy

PortReady runs on Atlassian Forge inside your Jira site.

## What it stores

- **In your Jira work items:** shipment details (vessel, B/L, container, port, dates, free days, rates, holds, document status), invoice text you save, lines you confirm, comments you approve, and the work items it creates.
- **In Forge app storage:** lists of the work item ids and keys it created, your time zone against your Atlassian account id, and the result of the last rule-text check.
- **In Forge logs, visible to the developer:** error messages, which can include work item keys and Jira's own error text, and the result of the rule-text check.

## What leaves Jira

The app calls one outside host, `www.ecfr.gov`, to read public rule text. It sends no user or shipment data. It has no analytics and sends no email.

## Rovo and MCP

If you use Port Desk or the MCP tools, the text and results they work with, including a saved invoice, are processed by Atlassian Rovo and by the client you connect. Their own terms apply.

## Access and removal

The app reads and writes Jira as you, so Jira permissions apply. Anyone who can view a work item may be able to read the data saved on it. Deleting a work item removes the data saved on it. The app does not itself delete its storage entries.

## Contact

[GitHub Issues](https://github.com/DataAnalyst-glitch/portready/issues). Do not post real shipment or invoice data there.
