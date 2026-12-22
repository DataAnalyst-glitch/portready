# PortReady

**Documents ready before the ship lands. Every day and cost, clear.**

PortReady is an import desk inside Jira: missing documents, which container to collect first, the Last Free Day, and a check of demurrage invoices before they are paid. It is built for import coordinators at US importers and customs brokers.

[Watch the demo (4:05)](https://youtu.be/aO4TB2mqKnQ) · [Judge guide](docs/JUDGE_GUIDE.md) · Built for Codegeist 2026

## Install (one click)

Install it on a Jira Cloud site: [Install PortReady](https://developer.atlassian.com/console/install/02b7e646-1594-4bd8-b151-62a8eb5befa1?signature=AYABeNV%2Bftf7dGRVZE4NdmMTcfkAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBZHXEfrBrpCO0NeWISFaoYAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDJBj%2BeYzGroVNfMA8AIBEIA7piuLlhVLGz70poJJii9skgCZES9EZ%2FQUrvSy2socfURtylcOp%2F%2BJTzaRc8%2BRrzfMV%2FknwatBfMwyKpwAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEKVtGgUCEc9VMNSyEaXrRBAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMhCA4dkPF%2F34tM7R%2BAgEQgDuAq13afMvPDNHvD8GRy3lzKso%2FSZaAURVXo9IayHNzr%2FZrrHUVW4%2BT%2BaYGgrhsLiUosvtgeYeN7E2LPAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAZGXDPB56mrvgLivUuIAQqMAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyy7kA8AX52F0U9WyECARCAOwgjMyRM3VVYP3biT47L5i3yr146LdoW6%2BADOuLV7Z8yaqh0BdzVoM44kFWdJuswxp%2Bj%2BiZOBwealBHXAgAAAAAMAAAQAAAAAAAAAAAAAAAAAFBq97xi4A3IY1geGbs%2FUIb%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADI9d8k%2FQK5WVa5zcl7hApPfE4%2BLlX2io2d9HWpF5DJturYcc%2FDzdZ5sIT%2F154YnrYgml4EBNplIcTfGOaoLya2BFQk%3D&product=jira)

Then add the tab to a space (a new, empty space is best):

1. Open the space and click **+** at the end of the space tabs.
2. Scroll to **Apps**, choose **PortReady**, then **Add to navigation**.
3. Open the **PortReady** tab and select **Load sample shipments**, then **Confirm**.

## The problem

A container waits at a US port. Once free time ends, every day costs money, and the invoice that follows has to be checked against federal rules before anyone pays it. The Federal Maritime Commission reports that nine carriers collected roughly $15.4 billion in detention and demurrage between April 1 2020 and March 31 2025 ([fmc.gov/detention-and-demurrage](https://www.fmc.gov/detention-and-demurrage)).

## What it does

The **Port desk** follows the order of the working morning:

1. **Pick up today:** released containers, ranked by what collecting today avoids. Those within your truck count are marked **Send truck**.
2. **On hold, cannot pick up:** why, the Last Free Day, and what to do next.
3. **On the water, papers due:** the next document and its due date.
4. **Invoices to check before paying:** billed, recalculated, difference and ask-by date.

The **Container file** shows one container: a plain status sentence, progress, free time and demurrage with an "If we collect on" slider, the **papers** it needs (why, who provides each, when, with the rule quoted), its **costs** (amount, why, when, paid to), drafts ready to copy, and the invoice checks.

The **invoice check** looks for each item that [46 CFR 541.6](https://www.ecfr.gov/current/title-46/section-541.6) requires and shows the line of the invoice that proves it. No quote, no tick. It recalculates the amount from the invoice's own dates and rates and drafts a polite request to the billing party.

## Try it in five minutes

The numbers below are for the day you load the samples. They move as days pass.

1. Load the samples. The header reads **6 containers, Demurrage running: $1,450**.
2. **Pick up today**, with 1 truck: `SMPU 000005-0` is first, marked **Send truck**, 4 days past the Last Free Day, $600 today and $850 if collected tomorrow. `SMPU 000004-0` is next: Last Free Day today, $0 today and $150 tomorrow.
3. `SMPU 000006-0` is under **On hold** with a customs hold and $850. `SMPU 000002-0` shows Customs entry **Overdue**.
4. Under **Invoices to check**, `SMPU 000003-0` reads billed **$1,350**, recalculated **$850**, difference **$500**. Open it.
5. In **Invoice check** you see: "Ask before paying. 2 required items were not found, and 2 charged days fall inside the free time printed on this invoice." The two items are the web page or QR code (541.6(d)(2)) and the statement that the billing party did not cause the charges (541.6(e)(2)). **Show the 17 items found** reveals each quote.
6. Select **Draft request**. Read or edit it, then **Save to Jira** to keep it as a comment. PortReady does not send it anywhere.

With Rovo, the key of each sample is shown in the **Container** list on the Container file tab:

7. Ask Port Desk: "What papers does [key of SMPU 000002-0] still need, why, and by when? And what will it cost?" Expected: customs entry (overdue), customs release, delivery order; merchandise processing fee $173.20; harbor maintenance fee $62.50; total $235.70 plus duty.
8. Then: "Prepare the broker instructions and save them." Expected: a draft, then one review card, then a comment in Jira.
9. Then: "Prepare the ISF sheet for [key of SMPU 000001-0]." Expected: two items marked [NEEDED: ...].

To try your own invoice: create a **New shipment** (a container number and ETA are enough), paste the invoice text and select **Check invoice**. Example texts are in [`samples/`](samples/).

## Port Desk, the Rovo agent

Ask one question and get finished work:

- **The yard board:** containers as cards in four lanes (on the water, on hold, pick up today, check the bill), with a block for each free and paid day.
- **Inside each work item:** a PortReady panel on every shipment and paper sub-task shows its status, next step and draft.
- **Papers:** every paper a container needs, why, the exact rule quote with its link, who provides it, by when, and what is missing.
- **Costs:** each fee and charge with its amount, reason, source, due time and payee.
- **Save as PDF:** a draft becomes a one-page PDF attached to the shipment, with a warning when something is missing.
- **Drafts:** ISF sheet, broker instructions, delivery order, supplier request, arrival notice request and hold inquiry, built from Jira data. A missing fact appears as `[NEEDED: ...]`.
- **One confirmation:** you see the preview, say yes, and confirm one review card.

It also gives the morning summary and the truck order, checks invoices, creates shipments from arrival notices, records changes and creates follow-up tasks.

Its 16 actions: `get-today`, `get-shipment`, `plan-trucks`, `cost-if-collected`, `check-invoice`, `draft-request`, `create-shipment`, `update-shipment`, `create-follow-ups`, `save-request`, `preview-change`, `document-plan`, `cost-plan`, `prepare-document`, `save-document`, `check-commercial-invoice`.

Ask it:

- "What needs attention today?"
- "What papers does this container need, and why?"
- "Prepare the next document for me."

The agent is instructed never to calculate: dates, amounts and rule quotes come from the same code as the screens. It files, sends and pays nothing.

## MCP tools

Exposed through a `rovo:mcp` module, read and analyse only:

`get-today`, `get-shipment`, `plan-trucks`, `cost-if-collected`, `check-invoice`, `draft-request`, `preview-change`, `document-plan`, `cost-plan`, `prepare-document`, `check-commercial-invoice`

## Architecture

![Architecture: the Jira page, the Rovo agent and MCP tools call Forge functions, which use one engine, Jira work items, Forge storage and eCFR](docs/img/architecture.png)

Screens, agent and MCP tools all rest on one engine of pure functions (`src/engine`) that decides every date, amount, ranking and rule result; the screens also run it in the browser, so the slider answers at once. Shipments are Jira work items read and written as the current user, with the scopes `read:jira-work`, `write:jira-work` and `storage:app`, and one external host, `www.ecfr.gov`.

## Rules used

| Rule | Used for |
|---|---|
| [46 CFR 541.6](https://www.ecfr.gov/current/title-46/section-541.6) | What a demurrage or detention invoice must contain |
| [46 CFR 541.7](https://www.ecfr.gov/current/title-46/section-541.7) | 30 days to issue the invoice |
| [46 CFR 541.8](https://www.ecfr.gov/current/title-46/section-541.8) | At least 30 days to ask for mitigation, refund or waiver |
| [46 CFR 545.5](https://www.ecfr.gov/current/title-46/section-545.5) | Why holds and closed terminals are listed as days to question |
| [19 CFR 149.2](https://www.ecfr.gov/current/title-19/section-149.2), [149.3](https://www.ecfr.gov/current/title-19/section-149.3) | ISF timing and its ten elements |
| [19 CFR 142.2](https://www.ecfr.gov/current/title-19/section-142.2), [142.3](https://www.ecfr.gov/current/title-19/section-142.3), [142.12](https://www.ecfr.gov/current/title-19/section-142.12) | Entry papers and timing |
| [19 CFR 141.86](https://www.ecfr.gov/current/title-19/section-141.86) | Commercial invoice contents |
| [19 CFR 24.23](https://www.ecfr.gov/current/title-19/section-24.23), [24.24](https://www.ecfr.gov/current/title-19/section-24.24) | Merchandise processing and harbor maintenance fees; fiscal year 2027 limits from [CBP Dec. 26-14](https://www.govinfo.gov/content/pkg/FR-2026-07-31/pdf/2026-15530.pdf) |

The app compares the live eCFR text of 46 CFR 541.5 to 541.8 and the title 19 sections above with saved copies, at most once a day when it succeeds, and says at the foot of the page whether it matches, has changed, or could not be reached.

## Good to know

- All sample data is fictional: containers, vessels, ports and companies.
- The Rovo agent needs a Jira plan that includes Rovo. The screens work without it.
- PortReady is not legal advice. It says what was not found and what to ask.
- Loading samples adds 6 shipments and 48 document work items to the space.
- You need permission to create and edit work items. The space needs a Task (or other standard) work type with the Labels field.
- Amounts are read in US dollars and free time in calendar days. Anything else shows "cannot check".
- Write dates like `5 Jan 2027` or `2027-01-05`. `01/05/2027` is ambiguous and is not guessed.
- Invoices are pasted as text, up to 20,000 characters.
- ISF timing comes from regulation. The other document due dates are working targets.

More: [judge guide](docs/JUDGE_GUIDE.md), [privacy](docs/PRIVACY.md), [terms](docs/TERMS.md), [support](docs/SUPPORT.md).

## Develop and test

Node 22.12 or later.

```
npm install
npm test          # all tests should pass
forge lint
```

To run your own copy, register it under your account first:

```
forge register
forge deploy
forge install
```

## License

MIT
