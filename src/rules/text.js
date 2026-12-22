// Turning eCFR XML into comparable plain text. Pure.
const decode = (s) =>
  s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

export function sectionText(xml, section) {
  const m = new RegExp(`<DIV8 N="${section.replace('.', '\\.')}"[^>]*>([\\s\\S]*?)</DIV8>`).exec(String(xml || ''));
  if (!m) return null;
  return decode(m[1].replace(/<CITA[\s\S]*?<\/CITA>/g, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

export const TITLE19_SECTIONS = ['149.2', '149.3', '142.2', '142.3', '142.12', '141.86', '24.23', '24.24'];
