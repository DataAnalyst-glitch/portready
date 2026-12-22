# PortReady

**Documents ready before the ship lands. Every day and cost, clear.**

A Jira app (Atlassian Forge) for import coordinators at US importers and customs brokers. Codegeist 2026.

## Install (one click)

`<PASTE THE INSTALL LINK HERE>`

### Open PortReady

Starting at the Jira home page (**For you**):

1. In the left sidebar, under **Spaces**, select a space. (A space is what Jira used to call a project.)
2. In the row of tabs at the top of that space, select **PortReady**.

Loading samples or creating a shipment needs permission to create and edit work items, a Task (or other standard) work type, and its Labels field. Documents become Subtasks where the space has them, otherwise linked Tasks. If something is missing, PortReady names it and creates nothing.

## What it solves, and for whom

An import coordinator asks four questions every working day:

1. Which documents are still missing before the ship lands?
2. I have one truck today. Which container should it collect first?
3. When is the Last Free Day (LFD), and what does each further day cost?
4. A demurrage or detention invoice has arrived. Is it complete and correct, or should we ask before paying?

The money is real: the FMC reports that nine carriers collected roughly $15.4 billion in detention and demurrage between April 1 2020 and March 31 2025 ([fmc.gov/detention-and-demurrage](https://www.fmc.gov/detention-and-demurrage)).

PortReady checks an invoice against the minimum contents in [46 CFR Part 541](https://www.ecfr.gov/current/title-46/chapter-IV/subchapter-B/part-541), recalculates the amount from the invoice's own dates and rates, and drafts a polite request. It reports what the rule says and what was not found. It is not legal advice.

## Five-minute judge path

### With sample data

1. From the Jira home page, select a space under **Spaces**, then the **PortReady** tab. Select **Load sample shipments**, then **Confirm**. Everything is labelled SAMPLE and dated from today.
2. **Port desk** tab: with one truck, `SMPU 000005-0` is marked **Send truck** (collecting today avoids $250). `SMPU 000006-0` is on hold, and `SMPU 000003-0` is under invoices to check.
3. Open `SMPU 000003-0`. On the **Container file** tab the invoice reads: *Ask before paying. 2 required items were not found, and 2 charged days fall inside the free time printed on this invoice.* Billed $1,350, recalculated $850, difference $500.
4. Select **Draft request**, edit if you like, then **Save to Jira**.
5. Move the **Collect on** slider and watch the cost.
6. With Rovo on your site, open **Port Desk** and ask "I have one truck. Which container first?"

### With your own invoice

1. Open the **PortReady** tab as above. **New shipment**: container or B/L number and ETA are enough.
2. Paste your invoice text on the **Container file** tab and select **Check invoice**.
3. Any item PortReady missed: choose it, paste its line, and it is ticked as confirmed by you (only if that line is really in the text).

The built-in parser reads labelled lines (`Invoice date: 5 Jan 2027`). For free-form text, ask Port Desk to read it. Two more layouts are in [`samples/`](samples/).

## The ten agent actions (Port Desk)

| Group | Action | What it does |
|---|---|---|
| Read | `get-today` | What needs attention, worst first |
| Read | `get-shipment` | One shipment with documents, LFD and cost to date |
| Analyse | `plan-trucks` | Which containers first, the money avoided, and why |
| Analyse | `cost-if-collected` | Cost for one shipment and date |
| Analyse | `check-invoice` | Verifies the items the agent found, quote by quote |
| Analyse | `draft-request` | Message to the billing party, text only |
| Write | `create-shipment` | Shipment and document tasks from a pasted arrival notice |
| Write | `update-shipment` | New ETA, document done, customs release or hold, gate-out, empty return |
| Write | `create-follow-ups` | One task per overdue document or missing item, no duplicates |
| Write | `save-request` | Saves the approved request as a comment |

The six Read and Analyse actions are also exposed as Rovo MCP tools.

## Architecture

| Atlassian product | Used for | Why |
|---|---|---|
| Jira project page (UI Kit) | Port desk and Container file tabs | The work already lives in Jira |
| Jira work items | One per shipment, one child or linked item per document | Assignable, searchable, permissioned |
| Jira issue properties | Shipment record and invoice text | Stays with the work item |
| Forge KVS | New-item index, user time zone, one-day eCFR cache | Small app data |
| Rovo agent | Reads messy text, explains, prepares work | What a form cannot do |
| Rovo MCP | Read and Analyse actions for MCP clients | Same engine, no second copy of the rules |

`src/engine` holds every date, amount, ranking and rule decision as pure functions with no Forge imports. The screens, the resolvers and the agent all call it.

## Safety

**Quote rule: no quote, no tick.** A quote counts only if it is really in the stored invoice text (ignoring spacing and case), and the value must appear inside it. Statements also need their key terms. A claim without such a quote is rejected and shown. "Not found" means not found in the pasted text, not proven absent. Text aimed at an AI is treated as data.

**Confirm-first.** A write action first returns a preview and a token, a hash of the exact inputs and the current record. It saves only when called again with both unchanged. This guarantees that what is saved is what was previewed. The clear "yes" is asked for by the agent; code cannot prove a person said it. In the screens, every write has a confirm dialog.

**Permissions.** Jira calls run as the current user.

| Scope | Why |
|---|---|
| `read:jira-work` | Read shipments, issue types, link types and permissions |
| `write:jira-work` | Create work items, save properties and comments, close document tasks |
| `storage:app` | The small KVS entries above |

**Egress.** One host, `www.ecfr.gov`, backend only. It is sent no user data. PortReady compares the live text of 541.5 to 541.8 with a saved copy and says whether it matches, has changed, or could not be reached.

## Limits

- US dollars and calendar days only. Anything else says "cannot check".
- Dates like `01/05/2027` are ambiguous and are not guessed. Use `5 Jan 2027` or `2027-01-05`.
- Invoice text up to 20,000 characters. PDFs and images are not read.
- Only ISF due dates come from regulation (19 CFR 149.2). Other document dates are working targets.
- Customs holds and closed terminals are not treated as free (46 CFR 545.5). They are listed as days to question.
- 541.7(b) gives non-vessel-operating carriers a different issuance clock. PortReady notes it and does not compute it.
- While a customs hold is recorded, Customs release and Delivery order show "On hold" rather than "Overdue".
- No vessel tracking. Nothing is sent outside Jira.

## Run the tests

```
npm install
npm test
```

Node 22.12 or later. To develop: `forge deploy`, then `forge install`.

## Licence

MIT
