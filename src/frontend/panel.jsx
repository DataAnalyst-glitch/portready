// The PortReady panel inside a Jira work item. It reads only this shipment.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Button, Heading, Inline, Link, Lozenge, ModalTransition, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import { invoke, router } from '@forge/bridge';
import { ConfirmModal, DraftModal, FreeClock, Word, askPortDesk } from './shared.jsx';
import { shortDate, tableMoney } from '../engine/core.js';
import { checkInvoice } from '../engine/invoice.js';
import { costAt, documentStatus, lfdOf } from '../engine/shipment.js';
import { documentPlan } from '../engine/papers.js';
import { freeClock, label, nextThing, statusSentence, urgency } from '../engine/view.js';
import { addDays } from '../engine/core.js';
import { withInvoiceFlag } from '../engine/changes.js';

const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const today = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const WORD = { red: ['Needs you now', 'removed'], amber: ['Today', 'moved'], green: ['Fine', 'success'], blue: ['On the water', 'inprogress'], orange: ['Bill to check', 'moved'], grey: ['Collected', 'default'] };

const Panel = () => {
  const [data, setData] = useState(null);
  const [draft, setDraft] = useState(null);
  const [pending, setPending] = useState(null);
  const [notice, setNotice] = useState(null);
  const call = (name, payload = {}) => invoke(name, { ...payload, today }).catch((e) => ({ error: e.message || 'Jira did not answer. Try again.' }));
  const load = async () => setData(await call('panel'));
  useEffect(() => { load(); }, []);

  if (!data) return <Spinner label="Loading" />;
  if (data.error) return <SectionMessage appearance="warning"><Text>{data.error}</Text></SectionMessage>;
  if (!data.record) return <Text>This work item is not a PortReady shipment.</Text>;

  const record = data.record;
  const run = async () => {
    const job = pending;
    setPending(null);
    const out = await call(job.name, job.payload);
    setNotice(out.error ? { appearance: 'error', text: out.error } : { appearance: 'success', text: out.message });
    await load();
  };
  const openFile = () => router.navigate({ target: 'module', moduleKey: 'portready-page', projectKey: record.key.split('-')[0], path: `?container=${record.key}` });
  const paper = data.document ? documentPlan(record, today).find((p) => p.key === data.document) : null;
  const [word, appearance] = WORD[urgency(record, today)];
  const lfd = lfdOf(record);
  const atPort = !record.pickedUp && freeClock(record, today);
  const now = atPort ? costAt(record, today) : null;
  const next = atPort ? costAt(record, addDays(today, 1)) : null;
  const docs = documentStatus(record, today);
  const invoice = record.invoiceText ? checkInvoice(record.invoiceText, { confirmed: record.invoiceConfirmed || {} }, record) : null;
  const fmt = invoice?.ok ? tableMoney([invoice.billed, invoice.recalculated, invoice.difference]) : null;
  const nowFmt = now?.ok && next?.ok ? tableMoney([now.total, next.total]) : null;

  return (
    <Stack space="space.150">
      {notice && <SectionMessage appearance={notice.appearance}><Text>{notice.text}</Text></SectionMessage>}
      {paper ? (
        <Stack space="space.100">
          <Heading size="xsmall">{`${paper.paper} for ${label(record)}`}</Heading>
          <Inline space="space.075">{paper.status === 'Not tracked here' ? <Text>{paper.status}</Text> : <Word>{paper.status}</Word>}</Inline>
          <Text>{`Why it is needed: ${paper.why}`}</Text>
          {paper.tradePractice && <Text>Trade practice. No federal rule is quoted for this paper.</Text>}
          {paper.rules.map((r) => (
            <Stack key={r.rule} space="space.025">
              <Text>{`"${r.quote}"`}</Text>
              <Link href={r.url} openNewTab>{`${r.rule} on eCFR`}</Link>
            </Stack>
          ))}
          <Text>{`Who gives it: ${paper.who}`}</Text>
          <Text>{`Due: ${paper.documentDue ? shortDate(paper.documentDue) : paper.dueText || 'Not known'}`}</Text>
          {paper.missing.length > 0 && <Text>{`Missing: ${paper.missing.join(', ')}`}</Text>}
          {paper.draft && <Inline><Button appearance="primary" onClick={() => setDraft(paper.draft)}>Prepare draft</Button></Inline>}
          <Inline><Button appearance="subtle" onClick={openFile}>Open container file</Button></Inline>
        </Stack>
      ) : (
        <Stack space="space.100">
          <Heading size="xsmall">{label(record)}</Heading>
          <Inline><Lozenge appearance={appearance}>{word}</Lozenge></Inline>
          <Text>{statusSentence(withInvoiceFlag(record), today)}</Text>
          {lfd && <Text>{`Free until ${shortDate(lfd)} (Last Free Day)`}</Text>}
          <FreeClock clock={freeClock(record, today)} />
          {now && <Text>{`Late fee today (demurrage): ${now.ok ? (nowFmt ? nowFmt(now.total) : '') : 'cannot check'}`}</Text>}
          {next && <Text>{`If collected tomorrow: ${next.ok && nowFmt ? nowFmt(next.total) : 'cannot check'}`}</Text>}
          <Text>{`Papers: ${docs.filter((d) => d.status === 'Done').length} of ${docs.length} ready`}</Text>
          <Text>{`Next: ${nextThing(record, today)}`}</Text>
          {invoice?.ok && <Text>{`Bill: Billed ${fmt(invoice.billed)}, Recalculated ${fmt(invoice.recalculated)}, Difference ${fmt(invoice.difference)}`}</Text>}
          <Inline space="space.100" shouldWrap>
            <Button appearance="primary" onClick={() => askPortDesk(`Look at shipment ${record.key}. What should I do next?`, setNotice)}>Ask Port Desk</Button>
            <Button onClick={openFile}>Open container file</Button>
          </Inline>
        </Stack>
      )}
      <ModalTransition>
        {draft && <DraftModal record={record} today={today} type={draft} close={() => setDraft(null)} write={setPending} canComment={data.permissions.comment} />}
      </ModalTransition>
      <ModalTransition>
        {pending && <ConfirmModal pending={pending} cancel={() => setPending(null)} confirm={run} />}
      </ModalTransition>
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><Panel /></React.StrictMode>);
