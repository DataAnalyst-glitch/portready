# PortReady

*Documents ready before the ship lands. Every day and cost, clear.*

## Inspiration

A container sits at a US port. Free time ends, and each day after costs money. Then an invoice arrives, and someone has to decide whether to pay it. Federal rules (46 CFR Part 541) list what such an invoice must contain, but few people have time to check twenty items by hand. The FMC reports that nine carriers collected roughly $15.4 billion in detention and demurrage between April 1 2020 and March 31 2025 (fmc.gov/detention-and-demurrage).

## What it does

PortReady is a Jira app for import coordinators. It shows which documents are missing, which container the truck should collect first, and when the Last Free Day is. Paste a demurrage invoice and it lists each required item with the exact line that proves it, recalculates the amount, and drafts a polite question to the billing party. A Rovo agent, Port Desk, reads messy arrival notices and invoices and prepares the work.

To try it: from the Jira home page, select a space under Spaces, then the PortReady tab, then Load sample shipments.

## How we built it

One small engine of pure functions makes every date, amount, ranking and rule decision. The Jira screens (Forge UI Kit) and the Rovo agent's ten actions both call it. Shipments are Jira work items, so Jira permissions apply. Six actions are also offered as Rovo MCP tools. One outside host, the official eCFR, is used to check that the rule text has not changed.

## Challenges we ran into

An AI can say an invoice contains something it does not. Our answer is one rule: no quote, no tick. A claim counts only if its quote is really in the invoice and the value is inside the quote. Rejected claims are shown. Writes are confirm-first in code: the app saves only what was previewed.

## What we learned, and what comes next

"Not found" and "absent" are different things, and a tool should say which one it means. Next: reading PDF invoices, and tariffs that count working days.
