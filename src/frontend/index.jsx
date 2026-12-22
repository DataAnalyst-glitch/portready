import React, { useEffect, useMemo, useState } from 'react';
import ForgeReconciler, {
  Box, Button, DatePicker, DynamicTable, EmptyState, Heading, Inline, Label, Link, Lozenge, Modal, ModalBody, ModalFooter,
  ModalHeader, ModalTitle, ModalTransition, ProgressTracker, Range, SectionMessage, Select, Spinner, Stack, Tab, TabList,
  TabPanel, Tabs, Text, TextArea, Textfield, xcss,
} from '@forge/react';
import { invoke, rovo } from '@forge/bridge';
import { addDays, diffDays, money, plural, shortDate } from '../engine/core.js';
import { MAX_TEXT, checkInvoice, draftRequest } from '../engine/invoice.js';
import { withInvoiceFlag } from '../engine/changes.js';
import { ruleStatus } from '../engine/rules.js';
import { costAt, documentStatus, lfdOf, stages, summarise, truckPlan } from '../engine/shipment.js';

const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const localToday = () => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

const tile = xcss({ borderColor: 'color.border', borderStyle: 'solid', borderWidth: 'border.width', borderRadius: 'border.radius', padding: 'space.200', minWidth: '200px' });
const COLOURS = { Done: 'success', 'On track': 'inprogress', 'Due soon': 'moved', Overdue: 'removed', 'On hold': 'moved', Found: 'success', 'Not found': 'removed', 'Needs your eyes': 'moved', 'Not applicable': 'default', Released: 'success' };
const Word = ({ children }) => <Lozenge appearance={COLOURS[children] || 'default'}>{children}</Lozenge>;

const table = (head, rows, emptyView = 'Nothing to show') => (
  <DynamicTable
    head={{ cells: head.map((h) => ({ key: h, content: h })) }}
    rows={rows.map((cells, i) => ({ key: `r${i}`, cells: cells.map((content, n) => ({ key: `c${n}`, content })) }))}
    emptyView={emptyView}
  />
);

async function askPortDesk(prompt, setNotice) {
  try {
    if (rovo.isEnabled && !(await rovo.isEnabled())) throw new Error('Rovo is off');
    await rovo.open({ type: 'forge', agentName: 'Port Desk', agentKey: 'port-desk', prompt });
  } catch {
    setNotice({ appearance: 'warning', text: 'Rovo is not available on this site. Everything on this page works without it.' });
  }
}

const Today = ({ data, today, open, ask, loadSamples, newShipment, canCreate }) => {
  const [trucks, setTrucks] = useState('1');
  const records = data.shipments;
  if (!records.length) {
    return (
      <Stack space="space.200">
        <EmptyState
          header="No shipments yet"
          description="Load six sample shipments to see the whole working day, dated from today."
          primaryAction={<Button appearance="primary" isDisabled={!canCreate} onClick={loadSamples}>Load sample shipments</Button>}
        />
        <Inline><Button appearance="subtle" isDisabled={!canCreate} onClick={newShipment}>New shipment</Button></Inline>
      </Stack>
    );
  }
  const flagged = records.map(withInvoiceFlag);
  const s = summarise(flagged, today);
  const plan = truckPlan(records, Number(trucks), today);
  return (
    <Stack space="space.300">
      <Inline space="space.200" shouldWrap>
        {[[s.documentsOverdue, s.documentsOverdue === 1 ? 'Document overdue' : 'Documents overdue'], [s.lfdSoon, 'LFD within 48 hours'], [s.invoicesToQuestion, s.invoicesToQuestion === 1 ? 'Invoice to question' : 'Invoices to question']].map(([n, label]) => (
          <Box key={label} xcss={tile}><Heading size="large">{String(n)}</Heading><Text>{label}</Text></Box>
        ))}
      </Inline>

      <Stack space="space.100">
        <Heading size="medium">Collect first</Heading>
        <Inline space="space.100" alignBlock="center">
          <Label labelFor="trucks">Trucks today</Label>
          <Textfield id="trucks" type="number" width="xsmall" value={trucks} onChange={(e) => setTrucks(e.target.value)} />
        </Inline>
        {!plan.ok && <Text>{plan.reason}</Text>}
        {plan.ok && !plan.collect.length && <Text>No released container to collect for this number of trucks.</Text>}
        {plan.ok && plan.collect.map((c, i) => (
          <Inline key={c.key} space="space.100" alignBlock="center" shouldWrap>
            <Button appearance="link" onClick={() => open(c.key)}>{`${i + 1}. ${c.container}`}</Button>
            <Text>{c.saves ? `saves ${money(c.saves)} by going today (LFD ${shortDate(c.lfd)})` : `no extra charge yet (LFD ${shortDate(c.lfd)})`}</Text>
            <Word>Released</Word>
          </Inline>
        ))}
        {plan.ok && plan.held.length > 0 && <Text>{`Cannot move: ${plan.held.map((c) => `${c.container}, ${c.reason.toLowerCase()}`).join('; ')}`}</Text>}
        {plan.ok && plan.unknown.map((c) => <Text key={c.key}>{`${c.container}: ${c.reason}`}</Text>)}
      </Stack>

      <Stack space="space.100">
        <Heading size="medium">All shipments (worst first)</Heading>
        {table(['Shipment', 'Stage', 'Next step', 'Date', 'Cost to date'], s.rows.map((r) => [
          <Button appearance="link" onClick={() => open(r.key)}>{r.shipment}</Button>,
          <Text>{r.stage}</Text>,
          <Text>{r.next.text}</Text>,
          <Text>{r.next.date ? shortDate(r.next.date) : '-'}</Text>,
          <Text>{r.costNote ? `${money(r.cost)} · ${r.costNote}` : money(r.cost)}</Text>,
        ]))}
      </Stack>

      <Inline space="space.100">
        <Button onClick={() => ask('What needs attention today?')}>Ask Port Desk</Button>
        <Button appearance="primary" isDisabled={!canCreate} onClick={newShipment}>New shipment</Button>
      </Inline>
    </Stack>
  );
};

const FreeTime = ({ record, today }) => {
  const start = record.freeStart;
  const lfd = lfdOf(record);
  const initial = start ? Math.max(0, diffDays(start, record.pickedUp || today)) : 0;
  const [offset, setOffset] = useState(initial);
  if (!start || !lfd) {
    return <Text>{record.dayType === 'working' ? 'Cannot check: the tariff counts working days.' : 'Free time has not started. Record the availability date under Update shipment.'}</Text>;
  }
  const max = Math.max(initial, diffDays(start, today), 0) + 20;
  const date = addDays(start, offset);
  const cost = costAt(record, date);
  const now = costAt(record, record.pickedUp || today);
  return (
    <Stack space="space.150">
      <Inline space="space.200" shouldWrap>
        {[[record.pickedUp ? 'Collected' : String(Math.max(0, diffDays(today, lfd) + 1)), record.pickedUp ? shortDate(record.pickedUp) : 'Free days left'], [shortDate(lfd), 'Last Free Day'], [now.ok ? money(now.total) : 'cannot check', 'Cost to date']].map(([n, label]) => (
          <Box key={label} xcss={tile}><Heading size="medium">{n}</Heading><Text>{label}</Text></Box>
        ))}
      </Inline>
      <Label labelFor="collect">{`Collect on: ${shortDate(date)}`}</Label>
      <Range id="collect" min={0} max={max} step={1} value={offset} onChange={setOffset} />
      <Heading size="large">{cost.ok ? money(cost.total) : 'cannot check'}</Heading>
      <Text>{cost.sentence}</Text>
    </Stack>
  );
};

const InvoiceCheck = ({ record, write, ask, setNotice, canEdit, canComment }) => {
  const [text, setText] = useState(record.invoiceText);
  const [confirmed, setConfirmed] = useState(record.invoiceConfirmed);
  const [checked, setChecked] = useState(!!record.invoiceText);
  const [draft, setDraft] = useState(null);
  const [pick, setPick] = useState(null);
  const [line, setLine] = useState('');
  const result = useMemo(() => (checked ? checkInvoice(text, { confirmed }, record) : null), [checked, text, confirmed, record]);
  const unsaved = text !== record.invoiceText || JSON.stringify(confirmed) !== JSON.stringify(record.invoiceConfirmed);
  const tooLong = text.length > MAX_TEXT;

  const save = (after) => write({
    title: 'Save invoice to Jira?',
    body: `The invoice text is saved on ${record.key}. Anyone who can view this work item can read it.`,
    name: 'saveInvoice',
    payload: { key: record.key, text, confirmed },
    after,
  });
  const prompt = `Check the invoice on shipment ${record.key}.`;
  const addLine = () => {
    const quote = line.trim();
    if (!pick || quote.length < 3 || !text.toLowerCase().replace(/\s+/g, ' ').includes(quote.toLowerCase().replace(/\s+/g, ' '))) {
      setNotice({ appearance: 'warning', text: 'No quote, no tick: choose an item and copy the line exactly as it appears in the invoice.' });
      return;
    }
    setConfirmed({ ...confirmed, [pick.value]: quote });
    setLine('');
    setPick(null);
  };
  const open = result?.ok ? result.items.filter((i) => i.status === 'Not found' || i.status === 'Needs your eyes') : [];

  return (
    <Stack space="space.200">
      <Heading size="medium">Invoice check</Heading>
      <Label labelFor="invoice">Paste the demurrage or detention invoice</Label>
      <TextArea id="invoice" minimumRows={8} value={text} onChange={(e) => { setText(e.target.value); setConfirmed({}); setChecked(false); }} />
      {tooLong && <Text>{`This text is longer than ${MAX_TEXT} characters. Paste only the invoice.`}</Text>}
      <Inline space="space.100" shouldWrap>
        <Button appearance="primary" isDisabled={!text.trim() || tooLong} onClick={() => setChecked(true)}>Check invoice</Button>
        <Button isDisabled={!text.trim() || tooLong} onClick={() => (unsaved ? save(() => ask(prompt)) : ask(prompt))}>Ask Port Desk to read it</Button>
        <Button isDisabled={!canEdit || !text.trim() || tooLong || !unsaved} onClick={() => save()}>Save invoice to Jira</Button>
      </Inline>

      {result && !result.ok && <SectionMessage appearance="warning"><Text>{result.headline}</Text></SectionMessage>}
      {result?.ok && (
        <Stack space="space.150">
          <SectionMessage appearance={result.needsQuestion ? 'warning' : 'information'}><Text>{result.headline}</Text></SectionMessage>
          <Heading size="small">{result.amounts}</Heading>
          <Text>{result.askBy ? `Ask by ${shortDate(result.askBy)} (at least 30 days from the invoice date, 541.8(a))` : 'Ask-by date: cannot check, no invoice date found.'}</Text>
          {result.issuance && <Text>{result.issuance.text}</Text>}
          {result.insideFree.length > 0 && <Text>{`Charged inside the printed free time: ${result.insideFree.map(shortDate).join(', ')}`}</Text>}
          {result.questionDays.map((d) => <Text key={d.date}>{`Day to question: ${shortDate(d.date)}, ${d.reason.toLowerCase()} (545.5). It stays in the billed total.`}</Text>)}
          {result.differences.map((d) => <Text key={d}>{d}</Text>)}
          {result.notes.map((n) => <Text key={n}>{n}</Text>)}
          {table(['Status', 'Item', 'Rule', 'Quote from the invoice'], result.items.map((i) => [
            <Word>{i.status}</Word>,
            <Text>{i.name}</Text>,
            <Text>{i.rule}</Text>,
            <Text>{i.quote ? `"${i.quote}"${i.by === 'you' ? ' (confirmed by you)' : ''}` : i.note || '-'}</Text>,
          ]))}
          {open.length > 0 && (
            <Stack space="space.100">
              <Text>Is an item there after all? Choose it and copy its line from the invoice.</Text>
              <Label labelFor="pick">Item</Label>
              <Select inputId="pick" value={pick} onChange={setPick} options={open.map((i) => ({ label: i.name, value: i.item }))} />
              <Label labelFor="line">Line from the invoice</Label>
              <Textfield id="line" value={line} onChange={(e) => setLine(e.target.value)} />
              <Inline><Button onClick={addLine}>Confirm line</Button></Inline>
            </Stack>
          )}
          <Inline><Button appearance="primary" onClick={() => setDraft(draftRequest(result, record))}>Draft request</Button></Inline>
        </Stack>
      )}

      <ModalTransition>
        {draft !== null && (
          <Modal onClose={() => setDraft(null)} width="large">
            <ModalHeader><ModalTitle>Draft request</ModalTitle></ModalHeader>
            <ModalBody>
              <Stack space="space.100">
                <Text>Edit as needed. PortReady sends nothing: copy it, or save it as a comment.</Text>
                <Label labelFor="draft">Message</Label>
                <TextArea id="draft" minimumRows={14} value={draft} onChange={(e) => setDraft(e.target.value)} />
              </Stack>
            </ModalBody>
            <ModalFooter>
              <Button appearance="subtle" onClick={() => setDraft(null)}>Close</Button>
              <Button appearance="primary" isDisabled={!canComment} onClick={() => { write({ title: 'Save this request to Jira?', body: `It is added as a comment on ${record.key}.`, name: 'saveRequest', payload: { key: record.key, text: draft } }); setDraft(null); }}>Save to Jira</Button>
            </ModalFooter>
          </Modal>
        )}
      </ModalTransition>
    </Stack>
  );
};

const CHANGE_OPTIONS = [
  { label: 'New ETA', value: 'eta' },
  { label: 'Container available (free time starts)', value: 'available' },
  { label: 'Customs release received', value: 'customs-released' },
  { label: 'Customs hold', value: 'customs-hold' },
  { label: 'Gate-out (picked up)', value: 'picked-up' },
  { label: 'Empty return', value: 'empty-returned' },
  { label: 'Terminal closed on', value: 'terminal-closed' },
];

const UpdateForm = ({ record, today, close, write }) => {
  const [change, setChange] = useState(CHANGE_OPTIONS[0]);
  const [date, setDate] = useState(today);
  const needsDate = !['customs-released', 'customs-hold'].includes(change.value);
  return (
    <Modal onClose={close}>
      <ModalHeader><ModalTitle>Update shipment</ModalTitle></ModalHeader>
      <ModalBody>
        <Stack space="space.100">
          <Label labelFor="change">What happened</Label>
          <Select inputId="change" value={change} onChange={setChange} options={CHANGE_OPTIONS} />
          {needsDate && <><Label labelFor="date">Date</Label><DatePicker id="date" value={date} onChange={setDate} /></>}
        </Stack>
      </ModalBody>
      <ModalFooter>
        <Button appearance="subtle" onClick={close}>Cancel</Button>
        <Button appearance="primary" isDisabled={needsDate && !date} onClick={() => { close(); write({ title: 'Save this change?', body: `${change.label}${needsDate ? `: ${shortDate(date)}` : ''} on ${record.container || record.key}.`, name: 'updateShipment', payload: { key: record.key, change: change.value, value: needsDate ? date : '' } }); }}>Continue</Button>
      </ModalFooter>
    </Modal>
  );
};

const NEW_FIELDS = [
  ['container', 'Container number'], ['bl', 'B/L number'], ['vessel', 'Vessel'], ['voyage', 'Voyage'], ['port', 'Port of discharge'],
  ['loadingDate', 'Loading date', 'date'], ['eta', 'ETA', 'date'], ['availableDate', 'Container available (if arrived)', 'date'],
  ['freeDays', 'Free days (calendar)'], ['rate1', 'Daily rate in USD'], ['tierDays', 'That rate applies for how many days (optional)'], ['rate2', 'Daily rate after that (optional)'],
];

const NewForm = ({ close, write }) => {
  const [input, setInput] = useState({});
  const set = (k) => (v) => setInput((old) => ({ ...old, [k]: v?.target ? v.target.value : v }));
  return (
    <Modal onClose={close}>
      <ModalHeader><ModalTitle>New shipment</ModalTitle></ModalHeader>
      <ModalBody>
        <Stack space="space.100">
          <Text>Give a container or B/L number, and the ETA.</Text>
          {NEW_FIELDS.map(([key, label, type]) => (
            <Stack key={key}>
              <Label labelFor={key}>{label}</Label>
              {type === 'date' ? <DatePicker id={key} onChange={set(key)} /> : <Textfield id={key} onChange={set(key)} />}
            </Stack>
          ))}
        </Stack>
      </ModalBody>
      <ModalFooter>
        <Button appearance="subtle" onClick={close}>Cancel</Button>
        <Button appearance="primary" isDisabled={!input.eta || !(input.container || input.bl)} onClick={() => { close(); write({ title: 'Create this shipment?', body: `${input.container || input.bl}, ETA ${shortDate(input.eta)}. One work item for the shipment and eight for its documents.`, name: 'createShipment', payload: { input } }); }}>Continue</Button>
      </ModalFooter>
    </Modal>
  );
};

const Shipment = ({ record, records, today, open, write, ask, setNotice, permissions, updating, setUpdating }) => {
  if (!record) return <EmptyState header="No shipment to show" description="Load the sample shipments or create one on the Today tab." />;
  const stageList = stages(record, today);
  const options = records.map((r) => ({ label: `${r.sample ? `SAMPLE ${r.sample} ` : ''}${r.container || r.bl} (${r.key})`, value: r.key }));
  return (
    <Stack space="space.300">
      <Stack space="space.100">
        <Label labelFor="shipment">Shipment</Label>
        <Select inputId="shipment" value={options.find((o) => o.value === record.key)} options={options} onChange={(o) => open(o.value)} />
        <Heading size="medium">{`${record.sample ? 'SAMPLE · ' : ''}${record.vessel || 'Vessel not set'}${record.voyage ? `, voyage ${record.voyage}` : ''}`}</Heading>
        <Text>{`B/L ${record.bl || '-'}  |  Container ${record.container || '-'}  |  ETA ${shortDate(record.eta)}${record.hold ? `  |  ${record.hold}` : ''}`}</Text>
        <Inline space="space.100">
          <Link href={`/browse/${record.key}`} openNewTab>{`Open ${record.key} in Jira`}</Link>
          <Button isDisabled={!permissions.edit} onClick={() => setUpdating(true)}>Update shipment</Button>
        </Inline>
      </Stack>
      <ProgressTracker items={stageList.map((s) => ({ id: s.label, label: s.label, percentageComplete: s.done ? 100 : 0, status: s.done ? 'visited' : s.current ? 'current' : 'unvisited' }))} />

      <Stack space="space.100">
        <Heading size="medium">Documents</Heading>
        {table(['Document', 'Due date', 'Status', ''], documentStatus(record, today).map((d) => [
          <Text>{d.name}</Text>,
          <Text>{shortDate(d.due)}</Text>,
          <Word>{d.status}</Word>,
          d.status === 'Done' ? <Text> </Text> : (
            <Button isDisabled={!permissions.edit} onClick={() => write({ title: 'Mark done?', body: `${d.name} for ${record.container || record.key}.`, name: 'updateShipment', payload: { key: record.key, change: 'document-done', value: d.key } })}>Mark done</Button>
          ),
        ]))}
        <Text>ISF is set by 19 CFR 149.2 (due before loading; stuffing location and consolidator 24 hours before arrival). Other due dates are working targets.</Text>
      </Stack>

      <Stack space="space.100">
        <Heading size="medium">Free time</Heading>
        <FreeTime key={`${record.key}:${record.freeStart}:${record.pickedUp}`} record={record} today={today} />
      </Stack>

      <InvoiceCheck key={`${record.key}:${record.invoiceText.length}`} record={record} write={write} ask={ask} setNotice={setNotice} canEdit={permissions.edit} canComment={permissions.comment} />

      <ModalTransition>
        {updating && <UpdateForm record={record} today={today} close={() => setUpdating(false)} write={write} />}
      </ModalTransition>
    </Stack>
  );
};

const App = () => {
  const today = localToday();
  const [data, setData] = useState(null);
  const [rules, setRules] = useState(null);
  const [tab, setTab] = useState(0);
  const [selected, setSelected] = useState(null);
  const [notice, setNotice] = useState(null);
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [updating, setUpdating] = useState(false);

  const call = (name, payload = {}) => invoke(name, { ...payload, today, timeZone }).catch((e) => ({ error: e.message || 'The request failed. Try again.' }));
  const load = async () => setData(await call('load'));

  useEffect(() => {
    load();
    call('rules').then((r) => setRules(r.status || ruleStatus.unreachable()));
  }, []);

  // Every write goes through this one confirmation.
  const run = async () => {
    const job = pending;
    setPending(null);
    setBusy(true);
    const out = await call(job.name, job.payload);
    if (out.error) setNotice({ appearance: 'error', text: `${out.error} Nothing else changed; check and try again.` });
    else {
      setNotice({ appearance: 'success', text: out.message });
      if (out.key) setSelected(out.key);
      await load();
    }
    setBusy(false);
    if (!out.error && job.after) job.after();
  };

  if (!data) return <Spinner size="large" label="Loading shipments" />;
  if (data.error) {
    return (
      <SectionMessage appearance={data.forbidden ? 'warning' : 'error'} title={data.forbidden ? 'No permission' : 'Could not load shipments'}>
        <Stack space="space.100">
          <Text>{data.error}</Text>
          <Inline><Button onClick={() => { setData(null); load(); }}>Try again</Button></Inline>
        </Stack>
      </SectionMessage>
    );
  }

  const records = data.shipments;
  const record = records.find((r) => r.key === selected) || records.find((r) => r.sample === 'S3') || records[0];
  const open = (key) => { setSelected(key); setTab(1); };
  const ask = (prompt) => askPortDesk(prompt, setNotice);

  return (
    <Stack space="space.200">
      {notice && <SectionMessage appearance={notice.appearance}><Text>{notice.text}</Text></SectionMessage>}
      {busy && <Inline space="space.100"><Spinner /><Text>Saving to Jira</Text></Inline>}
      <Tabs id="main" selected={tab} onChange={setTab}>
        <TabList><Tab>Today</Tab><Tab>Shipment</Tab></TabList>
        <TabPanel>
          <Box padding="space.100" xcss={xcss({ width: '100%' })}>
            <Today
              data={data}
              today={today}
              open={open}
              ask={ask}
              canCreate={data.permissions.create && !busy}
              newShipment={() => setAdding(true)}
              loadSamples={() => setPending({ title: 'Load sample shipments?', body: 'Creates six SAMPLE shipments and their document tasks in this project.', name: 'loadSamples', payload: {} })}
            />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box padding="space.100" xcss={xcss({ width: '100%' })}>
            <Shipment record={record} records={records} today={today} open={open} write={setPending} ask={ask} setNotice={setNotice} permissions={data.permissions} updating={updating} setUpdating={setUpdating} />
          </Box>
        </TabPanel>
      </Tabs>

      <Text>{rules ? rules.message : 'Checking the official rule text'}</Text>
      {rules && <Link href={rules.url} openNewTab>46 CFR Part 541 on eCFR</Link>}
      <Text>Checks invoices against 46 CFR Part 541. Not legal advice.</Text>

      <ModalTransition>
        {adding && <NewForm close={() => setAdding(false)} write={setPending} />}
      </ModalTransition>
      <ModalTransition>
        {pending && (
          <Modal onClose={() => setPending(null)}>
            <ModalHeader><ModalTitle>{pending.title}</ModalTitle></ModalHeader>
            <ModalBody><Text>{pending.body}</Text></ModalBody>
            <ModalFooter>
              <Button appearance="subtle" onClick={() => setPending(null)}>Cancel</Button>
              <Button appearance="primary" onClick={run}>Confirm</Button>
            </ModalFooter>
          </Modal>
        )}
      </ModalTransition>
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
