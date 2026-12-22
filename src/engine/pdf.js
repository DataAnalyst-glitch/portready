// A prepared draft as a PDF: the exact text the user saw, on Letter paper. Adds no facts.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { shortDate } from './core.js';

const PAGE = [612, 792];
const LEFT = 54;
const WIDTH = 504;
const BOTTOM = 66;
const NAVY = rgb(0.11, 0.12, 0.39);
const RED = rgb(0.7, 0.1, 0.1);
const GREY = rgb(0.4, 0.42, 0.5);

export const NOTES = {
  'isf-sheet': 'Information sheet for your customs broker. Not a customs filing.',
  'delivery-order': 'Draft for the broker or forwarder to check and issue.',
};
export const neededIn = (text) => [...new Set([...String(text).matchAll(/\[NEEDED: ([^\]]+)\]/g)].map((m) => m[1]))];
export const pdfName = (type, record, today) => `${type}-${String(record.container || record.bl || record.key).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${today}.pdf`;

export async function draftPdf({ type, title, text, record, today }) {
  const doc = await PDFDocument.create();
  const plain = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const printable = new Set(plain.getCharacterSet());
  const clean = String(text).replace(/\r\n?/g, '\n').replace(/\t/g, '  ');
  const bad = [...new Set([...clean].filter((c) => c !== '\n' && !printable.has(c.codePointAt(0))))];
  if (bad.length) return { error: `The PDF cannot print these characters: ${bad.slice(0, 8).join(' ')}. Change them in the draft and save again.` };

  let page = doc.addPage(PAGE);
  let y = 738;
  const room = (height) => { if (y - height < BOTTOM) { page = doc.addPage(PAGE); y = 738; } };
  const wrap = (line, font, size) => {
    const out = [];
    let cur = '';
    for (let word of line.split(' ')) {
      const next = cur ? `${cur} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= WIDTH) { cur = next; continue; }
      if (cur) out.push(cur);
      while (font.widthOfTextAtSize(word, size) > WIDTH) {
        let n = word.length - 1;
        while (font.widthOfTextAtSize(word.slice(0, n), size) > WIDTH) n -= 1;
        out.push(word.slice(0, n));
        word = word.slice(n);
      }
      cur = word;
    }
    out.push(cur);
    return out;
  };
  const write = (line, { font = plain, size = 10.5, color = rgb(0, 0, 0), gap = 3.5 } = {}) => {
    for (const part of wrap(line, font, size)) {
      room(size + gap);
      page.drawText(part, { x: LEFT, y: y - size, size, font, color });
      y -= size + gap;
    }
  };

  const missing = neededIn(clean);
  if (missing.length) {
    write('DRAFT - NOT READY TO SEND', { font: bold, size: 20, color: RED, gap: 6 });
    write(`Missing: ${missing.join('; ')}`, { color: RED });
    y -= 6;
  }
  if (record.sample) write('SAMPLE DATA', { font: bold, size: 12, color: RED, gap: 6 });
  write(title, { font: bold, size: 16, color: NAVY, gap: 6 });
  if (NOTES[type]) write(NOTES[type], { font: bold, size: 10.5, color: GREY });
  const facts = [record.container && `Container ${record.container}`, record.vessel && `Vessel ${record.vessel}${record.voyage ? ` / ${record.voyage}` : ''}`, `Date ${shortDate(today)}`];
  write(facts.filter(Boolean).filter((f) => [...f].every((c) => printable.has(c.codePointAt(0)))).join('   |   '), { color: GREY });
  y -= 4;
  page.drawLine({ start: { x: LEFT, y }, end: { x: LEFT + WIDTH, y }, thickness: 1.2, color: NAVY });
  y -= 10;

  for (const line of clean.split('\n')) {
    if (!line.trim()) { y -= 7; continue; }
    const heading = line.length < 70 && line.trim().endsWith(':');
    write(line, heading ? { font: bold, color: NAVY } : {});
  }

  room(64);
  y -= 34;
  page.drawLine({ start: { x: LEFT, y }, end: { x: LEFT + 280, y }, thickness: 0.8 });
  page.drawLine({ start: { x: LEFT + 330, y }, end: { x: LEFT + WIDTH, y }, thickness: 0.8 });
  page.drawText('Signature', { x: LEFT, y: y - 12, size: 9, font: plain, color: GREY });
  page.drawText('Date', { x: LEFT + 330, y: y - 12, size: 9, font: plain, color: GREY });

  const pages = doc.getPages();
  pages.forEach((p, i) => {
    p.drawText('Prepared with PortReady. Check before sending.', { x: LEFT, y: 34, size: 9, font: plain, color: GREY });
    p.drawText(`Page ${i + 1} of ${pages.length}`, { x: LEFT + WIDTH - 56, y: 34, size: 9, font: plain, color: GREY });
  });
  return { bytes: await doc.save(), name: pdfName(type, record, today), pages: pages.length, missing };
}
