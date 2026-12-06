// Pure logic: Markdown (and HTML, through htmlToMarkdown) → the text Bale's compose box understands.
// Bale's own formatting buttons write exactly this into the box (seen in its public code, SimpleEditor):
//   Bold → *x*   Italic → _x_   Link → [x](url)   CheckList → "- [ ] x"   and they put a space on each side.
// Everything else (headings, tables, lists, rules, quotes) shows raw in Bale, so it is rewritten as plain text:
// headings → bold lines, ## gets 🔹; tables → one block per row; lists → ◽ and «۱)»; --- → a line of ─.
// Based on an earlier Python converter (md2bale.py), without its splitting into several messages.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.BalePatch = root.BalePatch || {}; root.BalePatch.mdToBale = api; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LIMIT = 4096;
  const SEP = '─────────────';
  const BO = '\x01', BC = '\x02', IO = '\x03', IC = '\x04';
  const MARKS = '\\x01-\\x04\\x10\\x11';
  const W = '\\p{L}\\p{N}_'; // a "word" character in any script (Python's Unicode \w)

  const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
  const FENCE = /^\s*(`{3,}|~{3,})/;
  const HR = /^\s*([-*_])(\s*\1){2,}\s*$/;
  const UL = /^(\s*)[-*+•◽▪]\s+(?:\[([ xX])\]\s+)?(.*)$/;
  const OL = /^(\s*)([0-9۰-۹]+)[.)]\s+(.*)$/;
  const TABLE_SEP = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;
  const NUMBER_COLUMN = new Set(['#', '', 'ردیف', 'شماره', 'No', 'No.']);
  const LIST_ITEM = /^\s*(◽|•|- \[ \]|☑️|[۰-۹0-9]+\))/;
  const LONG_ITEM = 150;

  const toFa = (s) => String(s).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
  const u16 = (s) => s.length; // JS strings are UTF-16 already, the unit Bale counts in

  function inline(s, bare, digits) {
    const keep = [];
    const protect = (t) => { keep.push(t); return `\x10${keep.length - 1}\x11`; };
    s = s.replace(/`[^`\n]+`/g, (m) => protect(m));
    s = s.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
    s = s.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (m, a, b) => b || a);
    s = s.replace(/\[([^\]\n]+)\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g, (m, text, url) => {
      text = text.replace(/[*_]{1,2}/g, ''); // Bale has no nested formatting
      return /^(https?|tg|mailto):/.test(url) ? protect(`[${text}](${url})`) : text;
    });
    s = s.replace(/https?:\/\/[^\s)\]]+/g, (m) => protect(m));
    s = s.replace(/<br\s*\/?>/gi, '\n');
    s = s.replace(/<\/?[A-Za-z][^>\n]*>/g, '');
    s = s.replace(/\\\*/g, '\x05').replace(/\\_/g, '\x06');
    s = s.replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, BO + '$1' + BC);
    s = s.replace(new RegExp(`(?<![${W}])__(?=\\S)(.+?)(?<=\\S)__(?![${W}])`, 'gu'), BO + '$1' + BC);
    s = s.replace(new RegExp(`(?<![${W}*])\\*(?=[^\\s*])(.+?)(?<=[^\\s*])\\*(?![${W}*])`, 'gu'), IO + '$1' + IC);
    s = s.replace(new RegExp(`(?<![${W}])_(?=[^\\s_])(.+?)(?<=[^\\s_])_(?![${W}])`, 'gu'), IO + '$1' + IC);
    s = s.replace(/~~(.+?)~~/g, '$1');
    s = s.replace(new RegExp(BO + '(.*?)' + BC, 'g'), (m, x) => BO + x.split(IO).join('').split(IC).join('') + BC);
    // A space or the line edge must sit outside each marker, so characters glued to a span are taken inside it.
    for (const [o, c] of [[BO, BC], [IO, IC]]) {
      s = s.replace(new RegExp(`([^\\s${MARKS}]*)${o}(.*?)${c}([^\\s${MARKS}]*)`, 'g'), (m, a, b, d) => o + a + b + d + c);
    }
    s = s.replace(/\*/g, '∗'); // a stray asterisk would open a bold the parser never closes
    const marks = bare ? ['', '', '', ''] : ['*', '*', '_', '_'];
    [BO, BC, IO, IC].forEach((ph, i) => { s = s.split(ph).join(marks[i]); });
    s = s.replace(/\x05/g, '∗').replace(/\x06/g, '_');
    return s.replace(/\x10(\d+)\x11/g, (m, i) => keep[Number(i)]);
  }

  function cells(line) {
    line = line.trim();
    if (line.startsWith('|')) line = line.slice(1);
    if (line.endsWith('|') && !line.endsWith('\\|')) line = line.slice(0, -1);
    return line.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
  }

  function tableBlocks(header, rows, num) {
    const hdr = header.map((h) => inline(h, true).trim());
    const numbered = hdr.length > 1 && NUMBER_COLUMN.has(hdr[0]);
    return rows.map((r) => {
      r = r.concat(Array(Math.max(0, hdr.length - r.length)).fill(''));
      let title, first;
      if (numbered) {
        const n = inline(r[0], true).trim();
        title = (n ? `${num(n)}) ` : '') + inline(r[1], true).trim();
        first = 2;
      } else { title = inline(r[0], true).trim(); first = 1; }
      const lines = title ? [`◽ *${title}*`] : [];
      for (let k = first; k < r.length; k++) {
        const v = inline(r[k]).trim();
        if (['', '—', '–', '-'].includes(v)) continue;
        lines.push(k < hdr.length && hdr[k] ? `${hdr[k]}: ${v}` : v);
      }
      return lines.join('\n');
    }).join('\n\n');
  }

  // Markdown in, one Bale text out.
  function convert(md) {
    md = String(md || '').replace(/^﻿/, '').replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?-->/g, '');
    const persian = /[؀-ۿ]/.test(md);
    const num = (n) => (persian ? toFa(n) : String(n).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
    const lines = md.split('\n');
    let i = 0;
    if (lines.length && lines[0].trim() === '---') { // YAML front matter
      for (let j = 1; j < lines.length; j++) if (['---', '...'].includes(lines[j].trim())) { i = j + 1; break; }
    }
    const body = [];
    const para = [];
    let sections = 0;
    const out = (...texts) => texts.forEach((t) => body.push(...t.split('\n')));
    const flush = () => {
      if (!para.length) return;
      const bits = para.map((line) => {
        const hard = line.endsWith('  ') || line.trimEnd().endsWith('\\');
        let s = line.trim();
        if (s.endsWith('\\')) s = s.slice(0, -1).trimEnd();
        return s + (hard ? '\n' : ' ');
      });
      out(inline(bits.join('').trim()));
      para.length = 0;
    };
    const item = (text) => { // long items read as a wall in a chat bubble, so they get a blank line between them
      const last = body[body.length - 1];
      if (last && LIST_ITEM.test(last) && Math.max(last.length, text.length) > LONG_ITEM) out('');
      out(text);
    };
    while (i < lines.length) {
      const line = lines[i];
      let m;
      if ((m = FENCE.exec(line))) { // Bale renders code blocks, so they pass through untouched
        flush();
        const fence = m[1];
        const block = [line.trim()];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith(fence)) { block.push(lines[i]); i++; }
        out(...block, fence);
        i++;
        continue;
      }
      if (!line.trim()) { flush(); out(''); }
      else if ((m = HEADING.exec(line))) {
        flush();
        const level = m[1].length;
        let t = m[2];
        const nm = /^([0-9۰-۹]+)[.)]\s+(.*)/.exec(t);
        if (nm) t = `${num(nm[1])}) ${nm[2]}`;
        t = inline(t, true).trim();
        if (level <= 2 && sections++ > 0 && level === 2) out('', SEP);
        out('', (level === 2 ? '🔹 ' : '') + `*${t}*`, '');
      } else if (line.trimStart().startsWith('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1])) {
        flush();
        const header = cells(line);
        const rows = [];
        i += 2;
        while (i < lines.length && lines[i].trimStart().startsWith('|')) { rows.push(cells(lines[i])); i++; }
        out('', tableBlocks(header, rows, num), '');
        continue;
      } else if (HR.test(line)) { flush(); out('', SEP, ''); }
      else if ((m = UL.exec(line))) {
        flush();
        const deep = m[1].replace(/\t/g, '    ').length >= 2;
        if (m[2] === ' ') item((deep ? '    ' : '') + '- [ ] ' + inline(m[3])); // Bale's own checklist syntax
        else if (m[2]) item((deep ? '    ' : '') + '☑️ ' + inline(m[3]));
        else item((deep ? '    • ' : '◽ ') + inline(m[3]));
      } else if ((m = OL.exec(line))) {
        flush();
        const deep = m[1].replace(/\t/g, '    ').length >= 2;
        item(`${deep ? '    ' : ''}${num(m[2])}) ${inline(m[3])}`);
      } else if (line.trimStart().startsWith('>')) para.push(line.replace(/^\s*>\s?/, ''));
      else para.push(line);
      i++;
    }
    flush();
    let text = body.map((l) => l.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
    text = text.replace(new RegExp(`^(${SEP}\\s*)+|(\\s*${SEP})+$`, 'g'), '').trim();
    return text;
  }

  // Does this plain text look like Markdown worth converting (rather than an ordinary message)?
  function looksLikeMarkdown(s) {
    s = String(s || '');
    let score = 0;
    if (/^#{1,6}\s+\S/m.test(s)) score += 2;
    if (/\*\*[^*\n]+\*\*/.test(s) || /__[^_\n]+__/.test(s)) score += 2;
    if (/^\s*\|.*\|\s*$/m.test(s) && /^\s*\|?\s*:?-{3,}/m.test(s)) score += 3;
    if (/^\s*[-*+]\s+\S/m.test(s)) score += 1;
    if (/^\s*\d+[.)]\s+\S/m.test(s)) score += 1;
    if (/\[[^\]\n]+\]\(https?:[^)\s]+\)/.test(s)) score += 1;
    if (/^\s*```/m.test(s)) score += 1;
    if (/^\s*>\s/m.test(s)) score += 1;
    if (/^\s*([-*_])(\s*\1){2,}\s*$/m.test(s)) score += 1;
    return score >= 2;
  }

  // HTML (a parsed DOM tree, e.g. from DOMParser) → Markdown, then convert() does the rest.
  function htmlToMarkdown(rootNode) {
    const blockTags = new Set(['P', 'DIV', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'ASIDE', 'NAV', 'FIGURE', 'FIGCAPTION', 'DL', 'DT', 'DD', 'ADDRESS']);
    const skip = new Set(['SCRIPT', 'STYLE', 'HEAD', 'TITLE', 'META', 'LINK', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'BUTTON', 'IFRAME']);
    const styleOf = (n) => (n.getAttribute && n.getAttribute('style')) || '';
    const isBold = (n) => {
      const st = styleOf(n);
      const fw = /font-weight\s*:\s*(bold|[6-9]00)/i.test(st);
      const normal = /font-weight\s*:\s*(normal|[1-4]00)/i.test(st);
      return (['B', 'STRONG'].includes(n.nodeName) && !normal) || (n.nodeName === 'SPAN' && fw);
    };
    const isItalic = (n) => ['I', 'EM'].includes(n.nodeName) || (n.nodeName === 'SPAN' && /font-style\s*:\s*italic/i.test(styleOf(n)));
    const esc = (t) => t.replace(/([*_`\\])/g, '\\$1');

    function inlineOf(node, pre) {
      let s = '';
      node.childNodes.forEach((c) => { s += walkInline(c, pre); });
      return s;
    }
    function wrap(mark, inner) {
      const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner);
      return m[2] ? `${m[1]}${mark}${m[2]}${mark}${m[3]}` : inner;
    }
    function walkInline(n, pre) {
      if (n.nodeType === 3) return pre ? n.nodeValue : esc(n.nodeValue.replace(/\s+/g, ' '));
      if (n.nodeType !== 1 || skip.has(n.nodeName)) return '';
      const tag = n.nodeName;
      if (tag === 'BR') return '  \n';
      if (tag === 'IMG') return esc(n.getAttribute('alt') || '');
      if (tag === 'CODE' && !pre) return '`' + n.textContent.replace(/`/g, "'") + '`';
      if (tag === 'A') {
        const href = n.getAttribute('href') || '';
        const text = inlineOf(n, pre).trim();
        return /^(https?|mailto|tg):/i.test(href) && text ? `[${text.replace(/[[\]]/g, '')}](${href})` : text;
      }
      if (tag === 'INPUT' && (n.getAttribute('type') || '').toLowerCase() === 'checkbox') return n.hasAttribute('checked') ? '[x] ' : '[ ] ';
      let inner = inlineOf(n, pre);
      if (tag === 'DEL' || tag === 'S' || tag === 'STRIKE') return inner;
      if (isBold(n)) inner = wrap('**', inner);
      else if (isItalic(n)) inner = wrap('*', inner);
      return inner;
    }

    const out = [];
    const blank = () => { if (out.length && out[out.length - 1] !== '') out.push(''); };
    const emitText = (t) => { t.split('\n').forEach((l) => out.push(l.replace(/^ +| +$/g, (m) => (m.length > 1 ? '  ' : '')))); };

    function list(n, depth) {
      const ordered = n.nodeName === 'OL';
      let k = Number(n.getAttribute('start')) || 1;
      n.childNodes.forEach((li) => {
        if (li.nodeType !== 1 || li.nodeName !== 'LI') return;
        const nested = [];
        const holder = { childNodes: [] };
        li.childNodes.forEach((c) => {
          if (c.nodeType === 1 && (c.nodeName === 'UL' || c.nodeName === 'OL')) nested.push(c);
          else holder.childNodes.push(c);
        });
        let text = '';
        holder.childNodes.forEach((c) => { text += blockToInline(c); });
        text = text.replace(/\s*\n\s*/g, ' ').trim();
        const pad = '    '.repeat(depth);
        out.push(pad + (ordered ? `${k++}. ` : '- ') + text);
        nested.forEach((sub) => list(sub, depth + 1));
      });
    }
    // Inline text of something that may hold <p>/<div> (e.g. inside a list item or a table cell).
    function blockToInline(n) {
      if (n.nodeType === 1 && (blockTags.has(n.nodeName) || /^H[1-6]$/.test(n.nodeName))) return ' ' + inlineOf(n, false) + ' ';
      return walkInline(n, false);
    }
    function table(n) {
      const rows = Array.from(n.querySelectorAll('tr')).filter((tr) => tr.closest('table') === n);
      if (!rows.length) return;
      const grid = rows.map((tr) => Array.from(tr.children).filter((c) => c.nodeName === 'TD' || c.nodeName === 'TH')
        .map((c) => { let t = ''; c.childNodes.forEach((x) => { t += blockToInline(x); }); return t.replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|'); }));
      const width = Math.max(...grid.map((r) => r.length));
      if (width < 2) { grid.forEach((r) => { blank(); out.push(r.join(' ')); }); blank(); return; }
      blank();
      out.push('| ' + grid[0].join(' | ') + ' |');
      out.push('|' + ' --- |'.repeat(width));
      grid.slice(1).forEach((r) => out.push('| ' + r.join(' | ') + ' |'));
      blank();
    }
    function walkBlock(n) {
      if (n.nodeType === 3) { if (n.nodeValue.trim()) pendingInline += walkInline(n, false); return; }
      if (n.nodeType !== 1 || skip.has(n.nodeName)) return;
      const tag = n.nodeName;
      const isBlock = blockTags.has(tag) || /^H[1-6]$/.test(tag) || ['UL', 'OL', 'TABLE', 'PRE', 'HR', 'BLOCKQUOTE', 'LI', 'BODY', 'HTML'].includes(tag);
      if (!isBlock) { pendingInline += walkInline(n, false); return; }
      flushInline();
      if (/^H[1-6]$/.test(tag)) { blank(); out.push('#'.repeat(Number(tag[1])) + ' ' + inlineOf(n, false).replace(/\s+/g, ' ').trim()); blank(); return; }
      if (tag === 'UL' || tag === 'OL') { blank(); list(n, 0); blank(); return; }
      if (tag === 'TABLE') { table(n); return; }
      if (tag === 'HR') { blank(); out.push('---'); blank(); return; }
      if (tag === 'PRE') { blank(); out.push('```'); out.push(...n.textContent.replace(/\n$/, '').split('\n')); out.push('```'); blank(); return; }
      if (tag === 'BLOCKQUOTE') {
        const start = out.length;
        blank();
        n.childNodes.forEach(walkBlock);
        flushInline();
        for (let j = start; j < out.length; j++) if (out[j] !== '') out[j] = '> ' + out[j];
        blank();
        return;
      }
      const paragraph = tag === 'P';
      if (paragraph) blank();
      n.childNodes.forEach(walkBlock);
      flushInline();
      if (paragraph) blank();
    }
    let pendingInline = '';
    function flushInline() {
      const t = pendingInline.replace(/[ \t]+\n/g, (m) => (m.length > 2 ? '  \n' : '\n')).trim();
      pendingInline = '';
      if (t) emitText(t);
    }
    walkBlock(rootNode);
    flushInline();
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  // Is this HTML more than plain text in disguise (worth converting)?
  function htmlHasFormatting(rootNode) {
    return !!(rootNode.querySelector && rootNode.querySelector('b, strong, i, em, a[href], h1, h2, h3, h4, h5, h6, ul, ol, table, pre, code, blockquote, hr, span[style*="font-weight"]'));
  }

  return { LIMIT, convert, looksLikeMarkdown, htmlToMarkdown, htmlHasFormatting, inline, u16 };
});
