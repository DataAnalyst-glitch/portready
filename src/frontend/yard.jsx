import React, { useState } from 'react';
import { Box, Button, Heading, Image, Inline, Lozenge, ModalTransition, Pressable, Stack, Text, xcss } from '@forge/react';
import { ART } from './art.js';
import { Accent, BigNumber, DraftModal, FreeClock, Picture } from './shared.jsx';
import { plural, shortDate } from '../engine/core.js';
import { documentPlan } from '../engine/papers.js';
import { deskNumbers, doFirst, freeClock, label, nextThing, urgency, vesselLine } from '../engine/view.js';

const lane = xcss({ width: '24%', minWidth: '250px', flexGrow: '1', backgroundColor: 'elevation.surface.sunken', borderRadius: 'border.radius', padding: 'space.100' });
const card = xcss({ backgroundColor: 'elevation.surface.raised', boxShadow: 'elevation.shadow.raised', borderRadius: 'border.radius', padding: 'space.150', width: '100%' });
const face = xcss({
  backgroundColor: 'elevation.surface.raised', width: '100%', padding: 'space.050', borderRadius: 'border.radius', textAlign: 'start',
  ':hover': { backgroundColor: 'elevation.surface.raised.hovered', boxShadow: 'elevation.shadow.overlay' },
});
const first = xcss({ backgroundColor: 'color.background.accent.orange.subtler', borderRadius: 'border.radius', padding: 'space.150' });
const strip = xcss({ width: '100%', maxWidth: '1120px', borderRadius: 'border.radius', overflow: 'hidden' });

export const Strip = () => (ART.strip ? <Inline alignInline="center"><Box xcss={strip}><Image src={ART.strip} alt="A container port with a ship, cranes and trucks" width={1120} /></Box></Inline> : null);

export const Numbers = ({ records, today }) => {
  const n = deskNumbers(records, today);
  return (
    <Inline space="space.100" shouldWrap>
      <BigNumber value={n.containers} label="Containers" />
      <BigNumber value={n.running} label="Demurrage running" tone={n.isRunning ? 'red' : 'grey'} />
      <BigNumber value={n.onHold} label="On hold" tone={n.onHold ? 'amber' : 'grey'} />
      <BigNumber value={n.overdue} label="Papers overdue" tone={n.overdue ? 'red' : 'grey'} />
      <BigNumber value={n.difference} label="Difference to question on invoices" tone={n.hasDifference ? 'orange' : 'grey'} />
    </Inline>
  );
};

export const DoFirst = ({ records, today, trucks, open }) => {
  const item = doFirst(records, today, trucks);
  if (!item) return null;
  return (
    <Box xcss={first}>
      <Inline space="space.150" alignBlock="center" spread="space-between" shouldWrap>
        <Heading size="small">{`DO THIS FIRST: ${item.sentence}`}</Heading>
        <Button appearance="primary" onClick={() => open(item.key)}>Open container</Button>
      </Inline>
    </Box>
  );
};

const Card = ({ r, today, open, tone, word, appearance, lines, clock, button }) => (
  <Box xcss={card}>
    <Stack space="space.100">
      <Accent tone={tone} />
      <Pressable xcss={face} onClick={() => open(r.key)}>
        <Stack space="space.075" alignInline="start" grow="fill">
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Picture tone={tone} />
            <Heading size="xsmall">{label(r)}</Heading>
          </Inline>
          <Text>{vesselLine(r)}</Text>
          <Inline><Lozenge appearance={appearance}>{word}</Lozenge></Inline>
          {lines.filter(Boolean).map((line) => <Text key={line}>{line}</Text>)}
          <FreeClock clock={clock} />
          <Text>{`Next: ${nextThing(r, today)}`}</Text>
        </Stack>
      </Pressable>
      <Inline><Button appearance="primary" spacing="compact" onClick={button.go}>{button.text}</Button></Inline>
    </Stack>
  </Box>
);

const Lane = ({ title, count, empty, children }) => (
  <Box xcss={lane}>
    <Stack space="space.100">
      <Heading size="small">{`${title} (${count})`}</Heading>
      {count ? children : <Text>{empty}</Text>}
    </Stack>
  </Box>
);

/** view is deskView's result. Every figure on a card comes from it or from the engine. */
export const Yard = ({ view, today, open, write, canComment }) => {
  const [draft, setDraft] = useState(null);
  const openButton = (r, text = 'Open container') => ({ text, go: () => open(r.key) });
  return (
    <Stack space="space.100">
      <Heading size="medium">THE YARD</Heading>
      <Inline space="space.100" alignBlock="start" shouldWrap>
        <Lane title="ON THE WATER" count={view.water.length} empty="No containers on the water.">
          {view.water.map(({ r, paper }) => {
            const type = paper && documentPlan(r, today).find((p) => p.key === paper.key)?.draft;
            const tone = urgency(r, today);
            return (
              <Card key={r.key} r={r} today={today} open={open} tone={tone}
                word={paper?.status === 'Overdue' ? 'Paper overdue' : 'On the water'} appearance={tone === 'red' ? 'removed' : 'inprogress'}
                lines={[r.hold ? 'Customs hold recorded.' : null, paper ? `Next paper: ${paper.name}, due ${shortDate(paper.due)}` : 'All papers ready']}
                button={type ? { text: 'Prepare missing paper', go: () => setDraft({ r, type }) } : openButton(r, 'Prepare missing paper')} />
            );
          })}
        </Lane>
        <Lane title="ON HOLD" count={view.hold.length} empty="No containers on hold.">
          {view.hold.map((x) => (
            <Card key={x.r.key} r={x.r} today={today} open={open} tone="amber" word={x.hold} appearance="moved"
              lines={[x.lfd ? `Free until ${shortDate(x.lfd)} (Last Free Day)` : null, `Late fee so far (demurrage): ${x.today}`]}
              clock={freeClock(x.r, today)}
              button={x.r.hold ? { text: 'Ask about the hold', go: () => setDraft({ r: x.r, type: 'hold-inquiry' }) } : openButton(x.r)} />
          ))}
        </Lane>
        <Lane title="PICK UP TODAY" count={view.pickUp.length} empty="No released containers waiting at the terminal.">
          {view.pickUp.map((x) => (
            <Card key={x.r.key} r={x.r} today={today} open={open} tone={urgency(x.r, today)}
              word={x.send ? 'Send truck' : 'Next truck'} appearance={x.send ? 'inprogress' : 'default'}
              lines={[x.lfd ? `Free until ${shortDate(x.lfd)} (Last Free Day): ${x.status.text}` : x.status.text, `Late fee today (demurrage): ${x.today}`, `If collected tomorrow: ${x.tomorrow}`]}
              clock={freeClock(x.r, today)} button={openButton(x.r)} />
          ))}
        </Lane>
        <Lane title="CHECK THE BILL" count={view.invoices.length} empty="No invoices to check on collected containers.">
          {view.invoices.map((x) => (
            <Card key={x.r.key} r={x.r} today={today} open={open} tone="orange" word="Bill to check" appearance="moved"
              lines={[`Billed ${x.billed}`, `Recalculated ${x.recalculated}`, `Difference ${x.difference}`, x.askBy ? `Ask by ${shortDate(x.askBy)}` : null]}
              button={openButton(x.r, 'Check this bill')} />
          ))}
        </Lane>
      </Inline>
      {view.closed.length > 0 && (
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Text>{`Closed (${plural(view.closed.length, 'container')}):`}</Text>
          {view.closed.map(({ r, note }) => <Inline key={r.key} space="space.050" alignBlock="center"><Button appearance="subtle" spacing="compact" onClick={() => open(r.key)}>{label(r)}</Button><Text>{`(${note})`}</Text></Inline>)}
        </Inline>
      )}
      <ModalTransition>
        {draft && <DraftModal record={draft.r} today={today} type={draft.type} close={() => setDraft(null)} write={write} canComment={canComment} />}
      </ModalTransition>
    </Stack>
  );
};
