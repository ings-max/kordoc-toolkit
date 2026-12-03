#!/usr/bin/env node
/**
 * hwp2md.mjs — kordoc 기반 한국 문서 → Markdown 변환기
 *
 * 사용:
 *   node scripts/hwp2md.mjs <파일|폴더> [옵션]
 *
 * 옵션:
 *   -o, --out <경로>     출력 파일 또는 폴더 (기본: 입력과 같은 폴더, 확장자만 .md)
 *   -d, --dir <경로>     여러 파일 일괄 변환 시 출력 폴더 (kordoc -d 와 동일)
 *   --tables <fmt>       표 형식: markdown(기본) | html
 *   --plain              장식 없는 평문 마크다운
 *   --json               결과 요약을 JSON 으로 stdout 출력
 *   --quiet              진행 로그 숨김
 *
 * 지원: .hwp .hwpx .hwpxml .pdf .docx .xlsx .xls .pptx .png .jpg .webp
 * 엔진: kordoc (https://github.com/chrisryugj/kordoc) — npm i -g kordoc
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

const EXT = new Set([
  '.hwp', '.hwpx', '.hwpxml', '.pdf', '.docx', '.xlsx', '.xls',
  '.pptx', '.png', '.jpg', '.jpeg', '.webp',
]);
const ZERO_WIDTH = /[\u200B-\u200D\uFEFF]/g;
const BOM = '\uFEFF';

// ---------- kordoc 로드 (전역 설치본 우선, 없으면 CLI 폴백) ----------
function resolveGlobalRoots() {
  const guesses = [
    path.join(path.dirname(process.execPath), 'node_modules'),
    path.join(process.env.APPDATA || '', 'npm', 'node_modules'),
    '/usr/local/lib/node_modules',
    '/usr/lib/node_modules',
  ].filter(Boolean);
  try {
    const r = execFileSync('npm', ['root', '-g'], {
      encoding: 'utf8',
      shell: process.platform === 'win32',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (r) guesses.unshift(r);
  } catch { /* ignore */ }
  return guesses;
}

function loadKordoc() {
  const req = createRequire(import.meta.url);
  const candidates = [];
  for (const root of resolveGlobalRoots()) {
    candidates.push(path.join(root, 'kordoc', 'dist', 'index.cjs'));
    candidates.push(path.join(root, 'kordoc', 'dist', 'index.js'));
  }
  candidates.push('kordoc');
  for (const c of candidates) {
    try {
      return req(c);
    } catch { /* next */ }
  }
  return null;
}

const kordoc = loadKordoc();

// ---------- 인자 파싱 ----------
function parseArgs(argv) {
  const opt = { input: null, out: null, dir: null, tables: 'markdown', plain: false, json: false, quiet: false };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-o' || a === '--out') opt.out = argv[++i];
    else if (a === '-d' || a === '--dir') opt.dir = argv[++i];
    else if (a === '--tables') opt.tables = argv[++i];
    else if (a === '--plain') opt.plain = true;
    else if (a === '--json') opt.json = true;
    else if (a === '--quiet' || a === '-q') opt.quiet = true;
    else if (a === '-h' || a === '--help') { printHelp(); process.exit(0); }
    else rest.push(a);
  }
  opt.input = rest[0];
  return opt;
}

function printHelp() {
  console.log(`사용: node scripts/hwp2md.mjs <파일|폴더> [-o 출력] [-d 폴더] [--tables markdown|html] [--plain] [--json]`);
}

// ---------- 파일 수집 ----------
function collect(target) {
  const st = fs.statSync(target);
  if (st.isFile()) return [target];
  const out = [];
  const walk = (dir, depth) => {
    if (depth > 6) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else if (EXT.has(path.extname(e.name).toLowerCase())) out.push(p);
    }
  };
  walk(target, 0);
  return out;
}

// ---------- 정리 ----------
function tidyMarkdown(md) {
  return md
    .replace(ZERO_WIDTH, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{4,}/g, '\n\n\n')
    .trimEnd() + '\n';
}

function writeUtf8Bom(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, BOM + text, 'utf8');
}

// ---------- 변환 ----------
function toMarkdown(file, opt) {
  const buf = fs.readFileSync(file);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const opts = {};
  if (opt.tables === 'html') opts.tableFormat = 'html';
  if (opt.plain) opts.plain = true;
  return kordoc.parse(ab, opts);
}

function cliFallback(file, outFile, opt) {
  const args = [file, '-o', outFile];
  if (opt.tables === 'html') args.push('--table-format', 'html');
  if (opt.plain) args.push('--plain');
  execFileSync(process.platform === 'win32' ? 'kordoc.cmd' : 'kordoc', args,
    { stdio: 'pipe', shell: process.platform === 'win32' });
}

// ---------- main ----------
async function main() {
  const opt = parseArgs(process.argv.slice(2));
  if (!opt.input) { printHelp(); process.exit(2); }
  if (!fs.existsSync(opt.input)) {
    console.error(`ERROR: 파일을 찾을 수 없습니다 → ${opt.input}`);
    process.exit(1);
  }
  if (!kordoc && !which('kordoc')) {
    console.error('ERROR: kordoc 미설치. `npm i -g kordoc` 후 다시 실행하세요.');
    process.exit(1);
  }

  const files = collect(opt.input);
  if (!files.length) {
    console.error('ERROR: 변환 대상 문서가 없습니다 (지원: ' + [...EXT].join(' ') + ')');
    process.exit(1);
  }

  const single = files.length === 1 && fs.statSync(opt.input).isFile();
  const results = [];

  for (const file of files) {
    const base = path.basename(file, path.extname(file));
    let outFile;
    if (single && opt.out) {
      outFile = opt.out.toLowerCase().endsWith('.md') ? opt.out : path.join(opt.out, base + '.md');
    } else if (opt.dir) {
      outFile = path.join(opt.dir, base + '.md');
    } else if (opt.out && !single) {
      outFile = path.join(opt.out, base + '.md');
    } else {
      outFile = path.join(path.dirname(file), base + '.md');
    }

    const started = Date.now();
    try {
      let md;
      if (kordoc) {
        const r = await toMarkdown(file, opt);
        if (!r || r.success !== true) {
          throw new Error((r && (r.error || r.code)) || 'parse failed');
        }
        md = r.markdown || '';
        results.push({
          file, out: outFile, ok: true, bytes: md.length,
          fileType: r.fileType, pages: r.pageCount, ms: Date.now() - started,
        });
      } else {
        writeUtf8Bom(outFile, '');           // 경로 확보
        fs.unlinkSync(outFile);
        cliFallback(file, outFile, opt);     // kordoc CLI
        md = fs.readFileSync(outFile, 'utf8');
        results.push({ file, out: outFile, ok: true, bytes: md.length, ms: Date.now() - started, via: 'cli' });
        if (!opt.quiet) console.log(`OK  ${path.basename(file)} → ${outFile}`);
        writeUtf8Bom(outFile, tidyMarkdown(md.replace(BOM, '')));
        continue;
      }
      writeUtf8Bom(outFile, tidyMarkdown(md));
      if (!opt.quiet) {
        console.log(`OK  ${path.basename(file)} → ${outFile} (${md.length.toLocaleString()}자)`);
      }
    } catch (e) {
      const msg = e && e.message ? e.message : String(e);
      results.push({ file, out: outFile, ok: false, error: msg });
      console.error(`FAIL ${path.basename(file)}: ${msg}`);
    }
  }

  if (opt.json) {
    console.log(JSON.stringify({ ok: results.every(r => r.ok), count: results.length, results }, null, 2));
  }
  const failed = results.filter(r => !r.ok).length;
  process.exit(failed ? 1 : 0);
}

function which(cmd) {
  try {
    execFileSync(process.platform === 'win32' ? 'where' : 'which', [cmd],
      { stdio: 'ignore', shell: process.platform === 'win32' });
    return true;
  } catch { return false; }
}

main().catch(err => {
  console.error('FATAL:', err && err.stack ? err.stack : err);
  process.exit(1);
});
