#!/usr/bin/env node
/**
 * report2pdf.mjs — 마크다운 보고서를 한글 PDF로 렌더 (chromium 헤드리스)
 * 사용: node scripts/report2pdf.mjs <입력.md> <출력.pdf>
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

const [inputMd, outputPdf] = process.argv.slice(2);
if (!inputMd || !outputPdf) {
  console.error('사용: node scripts/report2pdf.mjs <입력.md> <출력.pdf>');
  process.exit(2);
}

function loadPuppeteer() {
  const req = createRequire(import.meta.url);
  const roots = [
    'C:/Users/ingslee/AppData/Roaming/npm/node_modules',
    path.join(process.env.APPDATA || '', 'npm', 'node_modules'),
    path.join(process.cwd(), 'node_modules'),
  ];
  for (const r of roots) {
    try { return req(path.join(r, 'puppeteer')); } catch { /* next */ }
  }
  try { return req('puppeteer'); } catch { return null; }
}

// ---------- 최소 마크다운 → HTML ----------
function inline(s) {
  return s
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

function mdToHtml(md) {
  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;
  let inList = false;
  const closeList = () => { if (inList) { out.push('</ul>'); inList = false; } };

  while (i < lines.length) {
    const raw = lines[i];
    const line = raw.replace(/[ \t]+$/, '');

    // 표
    if (/^\s*\|/.test(line) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|?\s*$/.test(lines[i + 1])) {
      closeList();
      const head = line.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      i += 2;
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) {
        rows.push(lines[i].trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()));
        i++;
      }
      out.push('<table><thead><tr>' + head.map(h => `<th>${inline(h)}</th>`).join('') + '</tr></thead><tbody>');
      for (const r of rows) {
        out.push('<tr>' + r.map(c => `<td>${inline(c)}</td>`).join('') + '</tr>');
      }
      out.push('</tbody></table>');
      continue;
    }

    // 제목
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      closeList();
      const lv = h[1].length;
      out.push(`<h${lv}>${inline(h[2])}</h${lv}>`);
      i++; continue;
    }

    // 수평선
    if (/^---+$/.test(line.trim())) { closeList(); out.push('<hr>'); i++; continue; }

    // 목록
    const li = /^\s*[-*·]\s+(.*)$/.exec(line);
    if (li) {
      if (!inList) { out.push('<ul>'); inList = true; }
      out.push(`<li>${inline(li[1])}</li>`);
      i++; continue;
    }

    // 빈 줄
    if (!line.trim()) { closeList(); i++; continue; }

    // 문단
    closeList();
    out.push(`<p>${inline(line)}</p>`);
    i++;
  }
  closeList();
  return out.join('\n');
}

const CSS = `
@page { size: A4; margin: 18mm 16mm 16mm 16mm; }
* { box-sizing: border-box; }
body {
  font-family: "Malgun Gothic", "맑은 고딕", sans-serif;
  font-size: 10pt; line-height: 1.62; color: #1a1a1a; margin: 0;
  -webkit-font-smoothing: antialiased;
}
h1 { font-size: 17pt; font-weight: 700; margin: 0 0 6pt; padding-bottom: 7pt;
     border-bottom: 2.5px solid #1a3a6b; color: #10233f; letter-spacing: -.3px; }
h2 { font-size: 12.5pt; font-weight: 700; margin: 18pt 0 7pt; color: #10233f;
     padding-left: 8pt; border-left: 4px solid #1a3a6b; }
h3 { font-size: 10.8pt; font-weight: 700; margin: 12pt 0 5pt; color: #24486f; }
h4 { font-size: 10pt; font-weight: 700; margin: 9pt 0 4pt; color: #333; }
p { margin: 0 0 5pt; text-align: justify; }
ul { margin: 3pt 0 8pt; padding-left: 16pt; }
li { margin: 0 0 3pt; }
strong { font-weight: 700; color: #8a1a1a; }
code { font-family: Consolas, monospace; font-size: 9pt; background: #f1f3f6;
       padding: 1px 4px; border-radius: 3px; }
hr { border: 0; border-top: 1px solid #d5dae3; margin: 12pt 0; }
table { width: 100%; border-collapse: collapse; margin: 6pt 0 11pt; font-size: 9pt; }
thead { display: table-header-group; }
tr { page-break-inside: avoid; }
th { background: #1a3a6b; color: #fff; font-weight: 700; padding: 5pt 6pt;
     border: 1px solid #1a3a6b; text-align: center; }
td { padding: 4.5pt 6pt; border: 1px solid #ccd3dd; vertical-align: top; }
tbody tr:nth-child(even) td { background: #f5f7fa; }
h1, h2, h3 { page-break-after: avoid; }
`;

const puppeteer = loadPuppeteer();
if (!puppeteer) { console.error('ERROR: puppeteer 미설치'); process.exit(1); }

const md = fs.readFileSync(inputMd, 'utf8').replace(/^\uFEFF/, '');
const body = mdToHtml(md);
const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<title>${path.basename(inputMd, '.md')}</title><style>${CSS}</style></head>
<body>${body}</body></html>`;

const tmpHtml = path.join(path.dirname(outputPdf), '_tmp_' + Date.now() + '.html');
fs.mkdirSync(path.dirname(outputPdf), { recursive: true });
fs.writeFileSync(tmpHtml, html, 'utf8');

const browser = await puppeteer.launch({
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
});
try {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(tmpHtml).href, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({
    path: outputPdf,
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: '<div></div>',
    footerTemplate:
      '<div style="width:100%;font-size:8pt;color:#888;font-family:\'Malgun Gothic\',sans-serif;' +
      'padding:0 16mm;display:flex;justify-content:space-between;">' +
      '<span></span><span class="pageNumber"></span></div>',
    margin: { top: '18mm', bottom: '16mm', left: '16mm', right: '16mm' },
  });
} finally {
  await browser.close();
  fs.unlinkSync(tmpHtml);
}
console.log('PDF 생성 완료:', outputPdf, fs.statSync(outputPdf).size + ' bytes');
