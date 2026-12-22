import React, { useEffect, useMemo, useState } from 'react';
import ForgeReconciler, {
  Box, Button, DatePicker, EmptyState, Heading, Inline, Label, Link, Lozenge, Modal, ModalBody, ModalFooter,
  ModalHeader, ModalTitle, ModalTransition, ProgressBar, ProgressTracker, Range, SectionMessage, Select, Spinner, Stack, Tab, TabList,
  TabPanel, Tabs, Text, TextArea, Textfield, xcss,
} from '@forge/react';
import { invoke, view as forgeView } from '@forge/bridge';
import { Accent, BigNumber, ConfirmModal, DraftModal, FreeClock, Picture, Word, askPortDesk, table } from './shared.jsx';
import { DoFirst, Numbers, Strip, Yard } from './yard.jsx';
import { addDays, diffDays, money, plural, shortDate, tableMoney } from '../engine/core.js';
import { MAX_TEXT, checkInvoice, draftRequest } from '../engine/invoice.js';
import { withInvoiceFlag } from '../engine/changes.js';
import { ruleStatus } from '../engine/rules.js';
import { costAt, documentStatus, lfdOf, stages } from '../engine/shipment.js';
import { runSampleLoad, samplesUnfinished } from '../engine/loader.js';
import { breakdown, deskView, freeClock, label, statusSentence, urgency, vesselLine } from '../engine/view.js';
import { DEPENDS_NOTE, PORT_NOTE, documentPlan } from '../engine/papers.js';
import { costPlan } from '../engine/costs.js';
import { TRADE_FIELDS } from '../engine/trade.js';
import { checkCommercialInvoice } from '../engine/commercial.js';

const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const localToday = () => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

const tile = xcss({ borderColor: 'color.border', borderStyle: 'solid', borderWidth: 'border.width', borderRadius: 'border.radius', padding: 'space.200', minWidth: '200px' });
const header = xcss({ backgroundColor: 'elevation.surface.sunken', borderRadius: 'border.radius', padding: 'space.200' });

const Section = ({ title, count, empty, head, rows }) => (
  <Stack space="space.075">
    <Heading size="small">{title}</Heading>
    {count ? table(head, rows) : <Text>{empty}</Text>}
  </Stack>
);

const number = (r, open) => <Button appearance="subtle" spacing="compact" onClick={() => open(r.key)}>{label(r)}</Button>;
const day = (iso) => <Text>{iso ? shortDate(iso) : 'Not known'}</Text>;

const READY = [
  ['What should I do first today?', 'What should I do first today?'],
  ['Which papers are late?', 'Which papers are late? Count only papers with the status Overdue. List papers that are on hold separately.'],
  ['Which bill should I question?', 'Which bill should I question?'],
];

const PortDesk = ({ data, today, open, ask, loadSamples, newShipment, canCreate, write }) => {
  const [trucks, setTrucks] = useState('1');
  const [asTable, setAsTable] = useState(false);
  const records = data.shipments;
  if (!records.length) {
    return (
      <Stack space="space.200">
        <Strip />
        <Text>Load six sample shipments to see a whole working day on your port desk, dated from today.</Text>
        <Inline space="space.100">
          <Button appearance="primary" isDisabled={!canCreate} onClick={loadSamples}>Load sample shipments</Button>
          <Button appearance="subtle" isDisabled={!canCreate} onClick={newShipment}>New shipment</Button>
        </Inline>
      </Stack>
    );
  }
  const flagged = records.map(withInvoiceFlag);
  const truckCount = trucks.trim() === '' ? -1 : Number(trucks);
  const view = deskView(flagged, today, truckCount);
  const check = (r) => (r.invoiceFlag ? ' Invoice to check.' : '');
  return (
    <Stack space="space.200">
      <Strip />
      <Text>Red needs you now. Amber is today. Green is fine.</Text>
      <Inline spread="space-between" alignBlock="center" shouldWrap>
        <Heading size="small">{`${shortDate(today)}  |  ${plural(view.count, 'container')}  |  Demurrage running: ${view.running}`}</Heading>
        <Inline space="space.100">
          <Button onClick={() => ask('What needs attention today?')}>Ask Port Desk</Button>
          {READY.map(([q, prompt]) => <Button key={q} appearance="subtle" onClick={() => ask(prompt)}>{q}</Button>)}
          <Button isDisabled={!canCreate} onClick={newShipment}>New shipment</Button>
        </Inline>
      </Inline>

      <Numbers records={flagged} today={today} />
      <DoFirst records={flagged} today={today} trucks={truckCount} open={open} />
      <Inline spread="space-between" alignBlock="center" shouldWrap>
        <Inline space="space.100" alignBlock="center">
          <Label labelFor="trucks">Trucks today</Label>
          <Textfield id="trucks" type="number" width="xsmall" defaultValue={trucks} onChange={(e) => setTrucks(e.target.value)} />
          {view.trucksError && <Text>{view.trucksError}</Text>}
        </Inline>
        <Button spacing="compact" onClick={() => setAsTable(!asTable)}>{asTable ? 'Show as cards' : 'Show as table'}</Button>
      </Inline>
      {!asTable && <Yard view={view} today={today} open={open} write={write} canComment={data.permissions.comment} />}
      {asTable && (
        <Stack space="space.250">
      <Stack space="space.075">
        <Heading size="small">PICK UP TODAY</Heading>
                {view.pickUp.length ? table(['#', 'Container', 'Vessel / voyage', 'Last Free Day (LFD)', 'Demurrage today', 'If collected tomorrow'], view.pickUp.map((x, i) => [
          <Inline space="space.075"><Text>{String(i + 1)}</Text><Lozenge appearance={x.send ? 'inprogress' : 'default'}>{x.send ? 'Send truck' : 'Next truck'}</Lozenge></Inline>,
          number(x.r, open),
          <Text>{`${vesselLine(x.r)}${check(x.r)}`}</Text>,
          <Inline space="space.075">{day(x.lfd)}<Lozenge appearance={x.status.tone}>{x.status.text}</Lozenge></Inline>,
          <Text>{x.today}</Text>,
          <Text>{x.tomorrow}</Text>,
        ])) : <Text>No released containers waiting at the terminal.</Text>}
      </Stack>

      <Section
        title="ON HOLD, CANNOT PICK UP"
        count={view.hold.length}
        empty="No containers on hold."
        head={['Container', 'Hold', 'Last Free Day', 'Demurrage today', 'Do next']}
        rows={view.hold.map((x) => [
          number(x.r, open),
          <Lozenge appearance="moved">{x.hold}</Lozenge>,
          <Inline space="space.075">{day(x.lfd)}<Lozenge appearance={x.status.tone}>{x.status.text}</Lozenge></Inline>,
          <Text>{x.today}</Text>,
          <Text>{`${x.next}.${check(x.r)}`}</Text>,
        ])}
      />

      <Section
        title="ON THE WATER, PAPERS DUE"
        count={view.water.length}
        empty="No containers on the water."
        head={['Container', 'Vessel / voyage', 'ETA', 'Next paper', 'Due']}
        rows={view.water.map(({ r, paper }) => [
          number(r, open),
          <Text>{vesselLine(r)}</Text>,
          day(r.eta),
          <Text>{`${paper ? paper.name : 'All papers ready'}${r.hold ? ' (customs hold recorded)' : ''}${check(r)}`}</Text>,
          paper ? <Inline space="space.075">{day(paper.due)}{(paper.status === 'Overdue' || paper.status === 'Due soon') && <Word>{paper.status}</Word>}</Inline> : <Text>-</Text>,
        ])}
      />

      <Section
        title="INVOICES TO CHECK BEFORE PAYING"
        count={view.invoices.length}
        empty="No invoices to check on collected containers."
        head={['Container', 'Billed', 'Recalculated', 'Difference', 'Ask by']}
        rows={view.invoices.map((x) => [number(x.r, open), <Text>{x.billed}</Text>, <Text>{x.recalculated}</Text>, <Text>{x.difference}</Text>, day(x.askBy)])}
      />

      {view.closed.length > 0 && (
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Text>Closed:</Text>
          {view.closed.map(({ r, note }) => <Inline key={r.key} space="space.050" alignBlock="center">{number(r, open)}<Text>{`(${note})`}</Text></Inline>)}
        </Inline>
      )}
        </Stack>
      )}
    </Stack>
  );
};

const FreeTime = ({ record, today }) => {
  const start = record.freeStart;
  const lfd = lfdOf(record);
  const initial = start ? Math.max(0, diffDays(start, record.pickedUp || today)) : 0;
  const [offset, setOffset] = useState(initial);
  if (!start || !lfd) {
    return <Text>{record.dayType === 'working' ? 'Cannot check: the tariff counts working days.' : 'Free time has not started. Record the date discharged under Update shipment.'}</Text>;
  }
  const end = record.pickedUp || today;
  const max = Math.max(initial, diffDays(start, today), 0) + 20;
  const date = addDays(start, offset);
  const cost = costAt(record, date);
  const now = costAt(record, end);
  const used = Math.max(0, diffDays(start, end) + 1);
  return (
    <Stack space="space.100">
      <Inline space="space.200" shouldWrap>
        {[[shortDate(lfd), 'Last Free Day (LFD)'], [`${used} (${record.freeDays} free)`, 'Days used'], [now.ok ? money(now.total) : 'cannot check', 'Demurrage to date']].map(([n, text]) => (
          <Box key={text} xcss={tile}><Heading size="small">{n}</Heading><Text>{text}</Text></Box>
        ))}
      </Inline>
      <Label labelFor="collect">{`If we collect on: ${shortDate(date)}`}</Label>
      <Range id="collect" min={0} max={max} step={1} value={offset} onChange={setOffset} />
      <Heading size="large">{cost.ok ? money(cost.total) : 'cannot check'}</Heading>
      <Text>{breakdown(cost)}</Text>
    </Stack>
  );
};

const InvoiceCheck = ({ record, write, ask, setNotice, canEdit, canComment }) => {
  const [text, setText] = useState(record.invoiceText);
  const [confirmed, setConfirmed] = useState(record.invoiceConfirmed);
  const [checked, setChecked] = useState(!!record.invoiceText);
  const [draft, setDraft] = useState(null);
  const [draftText, setDraftText] = useState('');
  const [pick, setPick] = useState(null);
  const [line, setLine] = useState('');
  const [showFound, setShowFound] = useState(false);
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
  const rest = result?.ok ? result.items.filter((i) => !open.includes(i)) : [];
  const foundCount = rest.filter((i) => i.status === 'Found').length;
  const itemTable = (items) => table(['Status', 'Item', 'Rule', 'Quote from the invoice'], items.map((i) => [
    <Word>{i.status}</Word>,
    <Text>{i.name}</Text>,
    <Text>{i.rule}</Text>,
    <Text>{i.quote ? `"${i.quote}"${i.by === 'you' ? ' (confirmed by you)' : ''}` : i.note || '-'}</Text>,
  ]));

  return (
    <Stack space="space.200">
      <Heading size="small">INVOICE CHECK</Heading>
      {result && !result.ok && <SectionMessage appearance="warning"><Text>{result.headline}</Text></SectionMessage>}
      {result?.ok && (
        <Stack space="space.150">
          <SectionMessage appearance={result.needsQuestion ? 'warning' : 'information'}><Text>{result.headline}</Text></SectionMessage>
          <Inline space="space.100" shouldWrap>
            {[['Billed', result.billed, 'grey'], ['Recalculated', result.recalculated, 'grey'], ['Difference', result.difference, result.difference > 0 ? 'orange' : 'grey']].map(([name, cents, tone]) => (
              <BigNumber key={name} label={name} tone={tone} value={tableMoney([result.billed, result.recalculated, result.difference])(cents)} />
            ))}
          </Inline>
          {table(['Billed', 'Recalculated', 'Difference', 'Ask by'], [[...[result.billed, result.recalculated, result.difference].map((c, i, all) => <Text>{tableMoney(all)(c)}</Text>), <Text>{result.askBy ? shortDate(result.askBy) : 'cannot check'}</Text>]])}
          <Text>{result.askBy ? 'Ask by: at least 30 days from the invoice date, 541.8(a).' : 'No invoice date found, so the ask-by date cannot be checked.'}</Text>
          {result.issuance && <Text>{result.issuance.text}</Text>}
          {result.insideFree.length > 0 && <Text>{`Charged inside the printed free time: ${result.insideFree.map(shortDate).join(', ')}`}</Text>}
          {result.questionDays.map((d) => <Text key={d.date}>{`Day to question: ${shortDate(d.date)}, ${d.reason.toLowerCase()} (545.5). It stays in the billed total.`}</Text>)}
          {result.differences.map((d) => <Text key={d}>{d}</Text>)}
          {result.notes.map((n) => <Text key={n}>{n}</Text>)}
          {open.length > 0 ? itemTable(open) : <Text>No required items are missing.</Text>}
          <Inline><Button appearance="subtle" onClick={() => setShowFound(!showFound)}>{showFound ? 'Hide the found items' : `Show the ${plural(foundCount, 'item')} found`}</Button></Inline>
          {showFound && itemTable(rest)}
          {open.length > 0 && (
            <Stack space="space.100">
              <Text>Is an item there after all? Choose it and copy its line from the invoice.</Text>
              <Label labelFor="pick">Item</Label>
              <Select inputId="pick" value={pick} onChange={setPick} options={open.map((i) => ({ label: i.name, value: i.item }))} />
              <Label labelFor="line">Line from the invoice</Label>
              <Textfield key={Object.keys(confirmed).length} id="line" onChange={(e) => setLine(e.target.value)} />
              <Inline><Button onClick={addLine}>Confirm line</Button></Inline>
            </Stack>
          )}
          <Inline><Button appearance="primary" onClick={() => { const made = draftRequest(result, record); setDraftText(made); setDraft(made); }}>Draft request</Button></Inline>
        </Stack>
      )}
      <Label labelFor="invoice">Paste the demurrage or detention invoice</Label>
      <TextArea id="invoice" minimumRows={6} defaultValue={record.invoiceText} onChange={(e) => { setText(e.target.value); setConfirmed({}); setChecked(false); }} />
      {tooLong && <Text>{`This text is longer than ${MAX_TEXT} characters. Paste only the invoice.`}</Text>}
      <Inline space="space.100" shouldWrap>
        <Button appearance={result ? 'default' : 'primary'} isDisabled={!text.trim() || tooLong} onClick={() => setChecked(true)}>Check invoice</Button>
        <Button isDisabled={!text.trim() || tooLong} onClick={() => (unsaved ? save(() => ask(prompt)) : ask(prompt))}>Ask Port Desk to read it</Button>
        <Button isDisabled={!canEdit || !text.trim() || tooLong || !unsaved} onClick={() => save()}>Save invoice to Jira</Button>
      </Inline>

      <ModalTransition>
        {draft !== null && (
          <Modal onClose={() => setDraft(null)} width="large">
            <ModalHeader><ModalTitle>Draft request</ModalTitle></ModalHeader>
            <ModalBody>
              <Stack space="space.100">
                <Text>Edit as needed. PortReady sends nothing: copy it, or save it as a comment.</Text>
                <Label labelFor="draft">Message</Label>
                <TextArea id="draft" minimumRows={14} defaultValue={draft} onChange={(e) => setDraftText(e.target.value)} />
              </Stack>
            </ModalBody>
            <ModalFooter>
              <Button appearance="subtle" onClick={() => setDraft(null)}>Close</Button>
              <Button appearance="primary" isDisabled={!canComment} onClick={() => { write({ title: 'Save this request to Jira?', body: `It is added as a comment on ${record.key}.`, name: 'saveRequest', payload: { key: record.key, text: draftText } }); setDraft(null); }}>Save to Jira</Button>
            </ModalFooter>
          </Modal>
        )}
      </ModalTransition>
    </Stack>
  );
};

const CHANGE_OPTIONS = [
  { label: 'New ETA', value: 'eta' },
  { label: 'Discharged (free time starts)', value: 'available' },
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
          {needsDate && <><Label labelFor="date">Date</Label><DatePicker id="date" defaultValue={today} onChange={setDate} /></>}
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
  ['loadingDate', 'Loading date', 'date'], ['eta', 'ETA', 'date'], ['availableDate', 'Discharged on (if arrived)', 'date'],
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

const WhyModal = ({ paper, close }) => (
  <Modal onClose={close}>
    <ModalHeader><ModalTitle>{paper.paper}</ModalTitle></ModalHeader>
    <ModalBody>
      <Stack space="space.150">
        <Text>{paper.why}</Text>
        {paper.tradePractice && <Text>Trade practice. No federal rule is quoted for this paper.</Text>}
        {paper.rules.map((r) => (
          <Stack key={r.rule} space="space.050">
            <Text>{`${r.rule}: "${r.quote}"`}</Text>
            <Link href={r.url} openNewTab>{`Read ${r.rule} on eCFR`}</Link>
          </Stack>
        ))}
      </Stack>
    </ModalBody>
    <ModalFooter><Button onClick={close}>Close</Button></ModalFooter>
  </Modal>
);

const TradeModal = ({ record, close, write }) => {
  const [input, setInput] = useState(() => ({ ...record.trade }));
  const changed = () => Object.fromEntries(TRADE_FIELDS.map(([k]) => k).filter((k) => (input[k] || '') !== (record.trade?.[k] || '')).map((k) => [k, input[k] || '']));
  return (
    <Modal onClose={close}>
      <ModalHeader><ModalTitle>Trade details</ModalTitle></ModalHeader>
      <ModalBody>
        <Stack space="space.100">
          <Text>Do not enter tax ID or Social Security numbers. Give them to your broker directly.</Text>
          {TRADE_FIELDS.map(([key, text]) => (
            <Stack key={key}>
              <Label labelFor={key}>{text}</Label>
              <Textfield id={key} defaultValue={record.trade?.[key] || ''} onChange={(e) => { const value = e.target.value; setInput((old) => ({ ...old, [key]: value })); }} />
            </Stack>
          ))}
        </Stack>
      </ModalBody>
      <ModalFooter>
        <Button appearance="subtle" onClick={close}>Cancel</Button>
        <Button appearance="primary" isDisabled={!Object.keys(changed()).length} onClick={() => { const value = JSON.stringify(changed()); close(); write({ title: 'Save trade details?', body: `Saved on ${record.container || record.key}.`, name: 'updateShipment', payload: { key: record.key, change: 'trade-details', value } }); }}>Continue</Button>
      </ModalFooter>
    </Modal>
  );
};

const CommercialCheck = () => {
  const [text, setText] = useState('');
  const [result, setResult] = useState(null);
  return (
    <Stack space="space.075">
      <Heading size="small">CHECK THE SUPPLIER'S COMMERCIAL INVOICE</Heading>
      <Label labelFor="ci">Paste it here. It is checked against 19 CFR 141.86(a) and not saved.</Label>
      <TextArea id="ci" minimumRows={4} onChange={(e) => { setText(e.target.value); setResult(null); }} />
      <Inline><Button isDisabled={!text.trim()} onClick={() => setResult(checkCommercialInvoice(text))}>Check invoice contents</Button></Inline>
      {result && (
        <Stack space="space.075">
          <Heading size="small">{result.headline}</Heading>
          {result.ok && table(['Item', 'Status', 'Line found'], result.items.map((i) => [<Text>{`${i.name} (${i.rule})`}</Text>, <Word>{i.status}</Word>, <Text>{i.quote || ''}</Text>]))}
          {result.ok && <Text>{result.note}</Text>}
          {result.ok && <Link href={result.link} openNewTab>Read 19 CFR 141.86 on eCFR</Link>}
        </Stack>
      )}
    </Stack>
  );
};

const ContainerFile = ({ record, records, today, open, write, ask, setNotice, permissions, updating, setUpdating }) => {
  const [why, setWhy] = useState(null);
  const [draftType, setDraftType] = useState(null);
  const [editTrade, setEditTrade] = useState(false);
  if (!record) return <EmptyState header="No container to show" description="Load the sample shipments or create one on the Port desk tab." />;
  const flagged = withInvoiceFlag(record);
  const stageList = stages(record, today);
  const reached = stageList.findIndex((s) => s.current);
  const options = records.map((r) => ({ label: `${label(r)} (${r.key})`, value: r.key }));
  const docs = documentStatus(record, today);
  const ready = docs.filter((d) => d.status === 'Done').length;
  const papers = documentPlan(record, today);
  const costs = costPlan(record, today);
  return (
    <Stack space="space.250">
      <Stack space="space.100">
        <Label labelFor="shipment">Container</Label>
        <Select inputId="shipment" value={options.find((o) => o.value === record.key)} options={options} onChange={(o) => open(o.value)} />
        <Box xcss={header}>
          <Stack space="space.100">
            <Accent tone={urgency(record, today)} />
            <Inline space="space.150" alignBlock="center" shouldWrap>
              <Picture tone={urgency(record, today)} width={120} />
              <Stack space="space.050">
                <Heading size="large">{label(record)}</Heading>
                <Text>{`${vesselLine(record)}. ${reached >= 0 ? `Stage: ${stageList[reached].label}.` : ''}`}</Text>
              </Stack>
              <FreeClock clock={freeClock(record, today)} />
            </Inline>
          </Stack>
        </Box>
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Text>{`B/L ${record.bl || 'not recorded'}  |  ETA ${shortDate(record.eta)}  |`}</Text>
          <Link href={`/browse/${record.key}`} openNewTab>{`Open ${record.key} in Jira`}</Link>
          <Button isDisabled={!permissions.edit} onClick={() => setUpdating(true)}>Update shipment</Button>
        </Inline>
        <SectionMessage appearance={record.pickedUp ? 'information' : 'warning'}><Text>{statusSentence(flagged, today)}</Text></SectionMessage>
      </Stack>
      <Stack space="space.075">
        <ProgressTracker items={stageList.map((s, i) => ({ id: s.label, label: s.label, percentageComplete: i < reached ? 100 : 0, status: s.current ? 'current' : i < reached ? 'visited' : 'unvisited' }))} />
        {record.hold && !record.pickedUp && <Text>{`${record.hold}: not released.`}</Text>}
      </Stack>

      <Stack space="space.100">
        <Heading size="small">FREE TIME AND DEMURRAGE</Heading>
        <FreeTime key={`${record.key}:${record.freeStart}:${record.pickedUp}`} record={record} today={today} />
      </Stack>

      <Stack space="space.075">
        <Heading size="small">{`PAPERS: ${ready} of ${docs.length} ready`}</Heading>
        <ProgressBar value={docs.length ? ready / docs.length : 0} ariaLabel={`${ready} of ${docs.length} ready`} />
        {table(['Paper', 'Why', 'Who provides it', 'Due', 'Status', ''], papers.map((p) => [
          <Text>{p.paper}</Text>,
          <Stack space="space.050">
            <Button appearance="link" spacing="compact" onClick={() => setWhy(p)}>{p.why}</Button>
            {p.missing.length > 0 && <Text>{`Missing: ${p.missing.join(', ')}`}</Text>}
          </Stack>,
          <Text>{p.who}</Text>,
          <Text>{p.documentDue ? shortDate(p.documentDue) : p.dueText || 'Not known'}{p.legalDeadline ? ` (legal limit ${shortDate(p.legalDeadline)})` : ''}</Text>,
          p.status === 'Not tracked here' ? <Text>{p.status}</Text> : <Word>{p.status}</Word>,
          <Inline space="space.050" shouldWrap>
            {p.draft && (p.status !== 'Done' || p.missing.length > 0) && <Button spacing="compact" onClick={() => setDraftType(p.draft)}>Prepare draft</Button>}
            {p.status !== 'Done' && p.key !== 'entrySummary' && <Button spacing="compact" appearance="subtle" isDisabled={!permissions.edit} onClick={() => write({ title: 'Mark done?', body: `${p.paper} for ${record.container || record.key}.`, name: 'updateShipment', payload: { key: record.key, change: 'document-done', value: p.key } })}>Mark done</Button>}
          </Inline>,
        ]))}
        <Text>{DEPENDS_NOTE}</Text>
        <Text>{PORT_NOTE}</Text>
        <Text>Due dates are working targets. ISF timing and the legal limits shown come from regulation.</Text>
      </Stack>

      <Stack space="space.075">
        <Heading size="small">COSTS</Heading>
        {table(['Cost', 'Amount', 'Why', 'When', 'Paid to'], costs.rows.map((c) => [
          <Text>{c.cost}</Text>,
          <Text>{c.amount}</Text>,
          <Stack space="space.050">
            <Text>{c.why}</Text>
            {c.rule && <Link href={c.url} openNewTab>{c.rule}</Link>}
            {c.source && (c.sourceUrl ? <Link href={c.sourceUrl} openNewTab>{`Limits: ${c.source}`}</Link> : <Text>{c.source}</Text>)}
          </Stack>,
          <Text>{c.whenDue}</Text>,
          <Text>{c.paidTo}</Text>,
        ]))}
        <Heading size="small">{`Total: ${costs.total}`}</Heading>
        <Text>{costs.totalLabel}</Text>
        <Inline><Button isDisabled={!permissions.edit} onClick={() => setEditTrade(true)}>Edit trade details</Button></Inline>
      </Stack>

      <ModalTransition>
        {why && <WhyModal paper={why} close={() => setWhy(null)} />}
      </ModalTransition>
      <ModalTransition>
        {draftType && <DraftModal record={record} today={today} type={draftType} close={() => setDraftType(null)} write={write} canComment={permissions.comment} />}
      </ModalTransition>
      <ModalTransition>
        {editTrade && <TradeModal record={record} close={() => setEditTrade(false)} write={write} />}
      </ModalTransition>

      <CommercialCheck key={record.key} />

      <InvoiceCheck key={`${record.key}:${record.invoiceText.length}`} record={record} write={write} ask={ask} setNotice={setNotice} canEdit={permissions.edit} canComment={permissions.comment} />

      <ModalTransition>
        {updating && <UpdateForm record={record} today={today} close={() => setUpdating(false)} write={write} />}
      </ModalTransition>
    </Stack>
  );
};

const sampleName = (id) => `SMPU 00000${id.slice(1)}-0`;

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
  const [progress, setProgress] = useState(null);
  const [failed, setFailed] = useState(null);

  const call = (name, payload = {}) => invoke(name, { ...payload, today, timeZone }).catch((e) => ({ error: /timed out/i.test(e.message || '') ? 'Jira took too long to answer.' : e.message || 'Jira did not answer. Try again.' }));
  const load = async () => setData(await call('load'));

  // "Open container file" in a work item lands here with the container in the address.
  useEffect(() => {
    forgeView.getContext().then((c) => {
      const found = /[?&]container=([A-Za-z][A-Za-z0-9_]*-\d+)/.exec(c?.extension?.location || '');
      if (found) { setSelected(found[1].toUpperCase()); setTab(1); }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    load();
    call('rules').then((r) => setRules(r.status || ruleStatus.unreachable()));
  }, []);

  // One sample and one step per call. Safe to run again: what exists is skipped.
  const runSamples = async () => {
    setBusy(true);
    setNotice(null);
    setFailed(null);
    const out = await runSampleLoad((payload) => call('loadSample', payload), setProgress);
    setProgress(null);
    await load();
    if (out.ok) setNotice({ appearance: 'success', text: 'The six sample shipments are ready.' });
    else setFailed(`Ready: ${out.ready.map(sampleName).join(', ') || 'none confirmed'}. Not finished: ${sampleName(out.failed)} and any after it. ${out.error}`);
    setBusy(false);
  };

  // Every write goes through this one confirmation.
  const run = async () => {
    const job = pending;
    setPending(null);
    if (job.name === 'loadSamples') { await runSamples(); return; }
    setBusy(true);
    const out = await call(job.name, job.payload);
    if (out.error) {
      setNotice({ appearance: 'error', text: `${out.error} Check the container file for what was saved.` });
      await load();
    } else {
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
      {busy && <Inline space="space.100" alignBlock="center"><Spinner /><Text>{progress || 'Saving to Jira'}</Text></Inline>}
      {!busy && records.length > 0 && (failed || samplesUnfinished(records)) && (
        <SectionMessage appearance="warning" title="Sample loading is not finished">
          <Stack space="space.100">
            <Text>{failed || 'Some sample shipments or their document tasks are not ready yet.'}</Text>
            <Inline><Button isDisabled={!data.permissions.create} onClick={() => setPending({ title: 'Continue loading samples?', body: 'Creates only what is missing. Nothing is duplicated.', name: 'loadSamples', payload: {} })}>Continue</Button></Inline>
          </Stack>
        </SectionMessage>
      )}
      <Tabs id="main" selected={tab} onChange={setTab}>
        <TabList><Tab>Port desk</Tab><Tab>Container file</Tab></TabList>
        <TabPanel>
          <Box padding="space.100" xcss={xcss({ width: '100%' })}>
            <PortDesk
              write={setPending}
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
            <ContainerFile record={record} records={records} today={today} open={open} write={setPending} ask={ask} setNotice={setNotice} permissions={data.permissions} updating={updating} setUpdating={setUpdating} />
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
        {pending && <ConfirmModal pending={pending} cancel={() => setPending(null)} confirm={run} />}
      </ModalTransition>
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
