import React, { useState } from 'react';
import {
  Box, Button, DynamicTable, Heading, Image, Inline, Label, Lozenge, Modal, ModalBody, ModalFooter, ModalHeader, ModalTitle,
  SectionMessage, Stack, Text, TextArea, xcss,
} from '@forge/react';
import { router, rovo } from '@forge/bridge';
import { ART } from './art.js';
import { DRAFT_TYPES, prepareDocument } from '../engine/drafts.js';

const COLOURS = { Done: 'success', 'On track': 'inprogress', 'Due soon': 'moved', Overdue: 'removed', 'On hold': 'moved', Found: 'success', 'Not found': 'removed', 'Needs your eyes': 'moved', 'Not applicable': 'default', Released: 'success' };
export const Notice = ({ notice }) => (notice ? (
  <SectionMessage appearance={notice.appearance}>
    <Stack space="space.100">
      <Text>{notice.text}</Text>
      {notice.openKey && <Inline><Button onClick={() => router.open(`/browse/${notice.openKey}`)}>Open in Jira to print or share</Button></Inline>}
    </Stack>
  </SectionMessage>
) : null);

export const Word = ({ children }) => <Lozenge appearance={COLOURS[children] || 'default'}>{children}</Lozenge>;

export const table = (head, rows, emptyView = 'Nothing to show') => (
  <DynamicTable
    head={{ cells: head.map((h) => ({ key: h, content: h })) }}
    rows={rows.map((cells, i) => ({ key: `r${i}`, cells: cells.map((content, n) => ({ key: `c${n}`, content })) }))}
    emptyView={emptyView}
  />
);

export async function askPortDesk(prompt, setNotice) {
  try {
    if (rovo.isEnabled && !(await rovo.isEnabled())) throw new Error('Rovo is off');
    await rovo.open({ type: 'forge', agentName: 'Port Desk', agentKey: 'port-desk', prompt });
  } catch {
    setNotice({ appearance: 'warning', text: 'Rovo is not available on this site. Everything on this page works without it.' });
  }
}

// Theme tokens, so light and dark mode are both readable.
const ACCENT = {
  red: 'color.background.danger.bold', amber: 'color.background.warning.bold', green: 'color.background.success.bold',
  blue: 'color.background.information.bold', orange: 'color.background.accent.orange.subtle', grey: 'color.background.neutral.bold',
};
const stripes = Object.fromEntries(Object.entries(ACCENT).map(([tone, backgroundColor]) => [tone, xcss({ backgroundColor, height: '4px', width: '100%', borderRadius: 'border.radius' })]));
export const Accent = ({ tone }) => <Box xcss={stripes[tone] || stripes.grey}><Text> </Text></Box>;

const frames = { 72: xcss({ width: '72px', flexShrink: 0 }), 120: xcss({ width: '120px', flexShrink: 0 }) };
export const Picture = ({ tone, width = 72 }) => (ART[tone] ? <Box xcss={frames[width]}><Image src={ART[tone]} alt={`${tone} container`} width={width} /></Box> : null);

const block = (extra) => xcss({ width: '10px', height: '16px', borderRadius: 'border.radius', borderStyle: 'solid', borderWidth: 'border.width', ...extra });
const BLOCKS = {
  used: block({ backgroundColor: 'color.background.success.bold', borderColor: 'color.border.success' }),
  left: block({ backgroundColor: 'elevation.surface', borderColor: 'color.border.bold' }),
  paid: block({ backgroundColor: 'color.background.danger.bold', borderColor: 'color.border.danger' }),
};
export const FreeClock = ({ clock }) => (clock ? (
  <Stack space="space.050">
    <Inline space="space.025" alignBlock="center" shouldWrap>
      {clock.blocks.map((kind, i) => <Box key={i} xcss={BLOCKS[kind]} />)}
      {clock.more > 0 && <Text>{`+${clock.more}`}</Text>}
    </Inline>
    <Text>{clock.text}</Text>
  </Stack>
) : null);

const numberBox = (backgroundColor) => xcss({ backgroundColor, borderRadius: 'border.radius', padding: 'space.150', minWidth: '170px', flexGrow: '1' });
const NUMBER_BOXES = {
  grey: numberBox('color.background.neutral'), red: numberBox('color.background.danger'), amber: numberBox('color.background.warning'),
  orange: numberBox('color.background.accent.orange.subtlest'), green: numberBox('color.background.success'),
};
export const BigNumber = ({ value, label, tone = 'grey' }) => (
  <Box xcss={NUMBER_BOXES[tone]}>
    <Stack space="space.050">
      <Accent tone={tone} />
      <Heading size="large">{String(value)}</Heading>
      <Text>{label}</Text>
    </Stack>
  </Box>
);

export const DraftModal = ({ record, today, type, close, write, canComment }) => {
  const doc = prepareDocument(type, record, today);
  const [text, setText] = useState(doc.text);
  return (
    <Modal onClose={close} width="large">
      <ModalHeader><ModalTitle>{DRAFT_TYPES[type].title}</ModalTitle></ModalHeader>
      <ModalBody>
        <Stack space="space.100">
          <SectionMessage appearance={doc.ready ? 'information' : 'warning'}><Text>{doc.ready ? doc.status : `${doc.status}. Still needed: ${doc.missing.join(', ')}.`}</Text></SectionMessage>
          <Label labelFor="prepared">Select the text to copy it. PortReady sends nothing.</Label>
          <TextArea id="prepared" minimumRows={18} defaultValue={doc.text} onChange={(e) => setText(e.target.value)} />
        </Stack>
      </ModalBody>
      <ModalFooter>
        <Button appearance="subtle" onClick={close}>Close</Button>
        <Button isDisabled={!canComment} onClick={() => { close(); write({ title: 'Save this draft to Jira?', body: `It is added as a comment for ${record.container || record.key}. The paper is not marked done.`, name: 'saveDocument', payload: { key: record.key, type, text } }); }}>Save to Jira</Button>
        <Button appearance="primary" onClick={() => { close(); write({ title: 'Save as PDF?', body: `A PDF of this draft is attached to ${record.key}. Nothing is sent, and the paper is not marked done.`, name: 'savePdf', payload: { key: record.key, type, text } }); }}>Save as PDF</Button>
      </ModalFooter>
    </Modal>
  );
};

export const ConfirmModal = ({ pending, cancel, confirm }) => (
  <Modal onClose={cancel}>
    <ModalHeader><ModalTitle>{pending.title}</ModalTitle></ModalHeader>
    <ModalBody><Text>{pending.body}</Text></ModalBody>
    <ModalFooter>
      <Button appearance="subtle" onClick={cancel}>Cancel</Button>
      <Button appearance="primary" onClick={confirm}>Confirm</Button>
    </ModalFooter>
  </Modal>
);
