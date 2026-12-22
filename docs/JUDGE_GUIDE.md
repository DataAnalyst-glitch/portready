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
5. **Port Desk** (needs Rovo): "What needs attention today?" and "I have one truck. Which container first?"

## Your own input

- **New shipment** with a container number and ETA, paste your invoice, **Check invoice**.
- Or ask Port Desk to create a shipment from [`samples/arrival-notice-messy.txt`](../samples/arrival-notice-messy.txt). It shows a preview and waits for your yes.
