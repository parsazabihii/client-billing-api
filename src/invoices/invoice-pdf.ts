export type PdfInvoice = {
  title: string;
  customerName: string;
  status: string;
  dueOn: string;
  lines: { description: string; amountCents: number }[];
  taxCents: number;
  totalCents: number;
};

export function renderInvoicePdf(invoice: PdfInvoice): Buffer {
  return Buffer.from(buildPdf(invoice), 'latin1');
}

export function pdfFilename(title: string): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${slug || 'invoice'}.pdf`;
}

function formatCents(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const absolute = Math.abs(cents);
  const dollars = Math.floor(absolute / 100).toLocaleString('en-US');
  const remainder = String(absolute % 100).padStart(2, '0');
  return `${sign}$${dollars}.${remainder}`;
}

function escapePdf(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function glyphWidth(char: string): number {
  if (char === ' ') return 278;
  if ('$0123456789'.includes(char)) return 556;
  if ('.,:'.includes(char)) return 278;
  if (char === '-') return 333;
  if (char === '%') return 889;
  if (char === 'I') return 278;
  if ('il'.includes(char)) return 222;
  if (char === 'r') return 333;
  if ('ft'.includes(char)) return 278;
  if (char === 'W') return 944;
  if ('Mm'.includes(char)) return 833;
  if (char === 'w') return 722;
  if ('GO'.includes(char)) return 778;
  return 560;
}

function textWidth(value: string, size: number): number {
  return [...value].reduce((sum, char) => sum + glyphWidth(char), 0) * size / 1000;
}

function buildPdf(invoice: PdfInvoice): string {
  const commands: string[] = [];
  const left = 48;
  const width = 516;
  const right = left + width;
  const ink = '0.07 0.09 0.12';
  const muted = '0.42 0.47 0.53';
  const write = (font: string, size: number, x: number, y: number, value: string, color: string) => {
    commands.push(`${color} rg`);
    commands.push('BT');
    commands.push(`/${font} ${size} Tf`);
    commands.push(`1 0 0 1 ${round(x)} ${round(y)} Tm`);
    commands.push(`(${escapePdf(value)}) Tj`);
    commands.push('ET');
  };
  const writeRight = (font: string, size: number, edge: number, y: number, value: string, color: string) => {
    write(font, size, edge - textWidth(value, size), y, value, color);
  };

  const due = shortDate(invoice.dueOn);
  const status = invoice.status.charAt(0).toUpperCase() + invoice.status.slice(1);

  commands.push('0.043 0.090 0.157 rg');
  commands.push(`${left} 688 ${width} 72 re f`);
  commands.push('0.620 0.714 0.871 rg');
  commands.push(`${left} 688 ${width} 3 re f`);
  write('F1', 9, left + 16, 736, 'INVOICE', '1 1 1');
  write('F2', 18, left + 16, 710, invoice.title, '1 1 1');
  writeRight('F2', 16, right - 16, 710, formatCents(invoice.totalCents), '1 1 1');
  write('F1', 11, left, 656, `${invoice.customerName}   /   ${due}   /   ${status}`, muted);

  const rows: [string, string, boolean][] = [
    ...invoice.lines.map((line): [string, string, boolean] => [line.description, formatCents(line.amountCents), false]),
    ['Tax 10%', formatCents(invoice.taxCents), false],
    ['Total', formatCents(invoice.totalCents), true],
  ];
  let top = 628;
  const rowHeight = 30;
  commands.push('0.933 0.945 0.969 rg');
  commands.push(`${left} ${top - rowHeight} ${width} ${rowHeight} re f`);
  write('F2', 9, left + 14, top - 19, 'ITEM', muted);
  writeRight('F2', 9, right - 14, top - 19, 'AMOUNT', muted);

  rows.forEach((row, index) => {
    top -= rowHeight;
    if (row[2]) {
      commands.push('0.043 0.090 0.157 rg');
      commands.push(`${left} ${top - rowHeight} ${width} ${rowHeight} re f`);
    } else if (index % 2 === 1) {
      commands.push('0.973 0.976 0.980 rg');
      commands.push(`${left} ${top - rowHeight} ${width} ${rowHeight} re f`);
    }
    const color = row[2] ? '1 1 1' : ink;
    write(row[2] ? 'F2' : 'F1', 11, left + 14, top - 19, row[0], color);
    writeRight('F1', 11, right - 14, top - 19, row[1], color);
  });

  const bottom = top - rowHeight;
  commands.push('0.84 0.87 0.90 RG');
  commands.push('1 w');
  commands.push(`${left} ${bottom} ${width} ${628 - bottom} re S`);

  const stream = commands.join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
  ];

  let body = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(body.length);
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n`;
  body += '0000000000 65535 f \n';
  offsets.slice(1).forEach((offset) => {
    body += `${String(offset).padStart(10, '0')} 00000 n \n`;
  });
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return body;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function shortDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[Number(match[2]) - 1]} ${Number(match[3])}`;
}
