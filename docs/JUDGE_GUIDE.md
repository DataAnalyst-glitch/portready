# Judge guide

About five minutes. Use a new, empty Jira space.

## Set up

1. Install with the link in the [README](../README.md).
2. In the space, click **+** at the end of the tabs, scroll to **Apps**, choose **PortReady**, then **Add to navigation**.
3. Open **PortReady**, select **Load sample shipments**, then **Confirm**. It loads one shipment at a time and takes under a minute. If it stops, select **Continue**.

## Look at

Numbers are for the day of loading.

1. **Port desk:** demurrage running $1,450. `SMPU 000005-0` first (**Send truck**), then `000004-0`. `000006-0` is on hold.
2. **`SMPU 000003-0`:** billed $1,350, recalculated $850, difference $500, 2 items not found.
3. **Draft request**, then **Save to Jira**.
4. **Slider** "If we collect on" on `SMPU 000005-0`.
5. **Container file** of `SMPU 000002-0`: **Papers** and **Costs**, then **Prepare draft**.
6. **The yard board** on Port desk: four lanes of container cards. **Show as table** brings back the lists.
7. Open any shipment or paper sub-task in Jira and expand **PortReady** under **Apps**.
8. In any draft window, **Save as PDF**, then **Confirm**: the PDF is attached to the shipment.

## Port Desk (needs Rovo)

The key of each sample is shown in the **Container** list on the Container file tab.

1. Ask Port Desk: "What papers does [key of SMPU 000002-0] still need, why, and by when? And what will it cost?" Expected: customs entry (overdue), customs release, delivery order; merchandise processing fee $173.20; harbor maintenance fee $62.50; total $235.70 plus duty.
2. Then: "Prepare the broker instructions and save them." Expected: a draft, then one review card, then a comment in Jira.
3. Then: "Prepare the ISF sheet for [key of SMPU 000001-0]." Expected: two items marked [NEEDED: ...].

## Your own input

- **New shipment** with a container number and ETA, paste your invoice, **Check invoice**.
- Or ask Port Desk to create a shipment from [`samples/arrival-notice-messy.txt`](../samples/arrival-notice-messy.txt). It shows a preview and waits for your yes.
