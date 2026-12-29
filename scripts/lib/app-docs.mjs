// Loupe — a project's documents as pages: Markdown escaped first and then rendered, and an
// OpenAPI file (YAML or JSON) as the list of its operations. Every pattern here is linear, so
// no document can stall the gallery.
import { esc } from '../report.mjs';
const slug = (s) => s
    .toLowerCase()
    .replace(/&\w+;|&#\d+;/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');
/** Bold, italic, code and links of one already escaped text. `link` turns a relative address into one, or null. */
function inline(text, link) {
    const kept = [];
    const keep = (html) => `\0${kept.push(html) - 1}\0`;
    return text
        .replace(/`([^`\n]+)`/g, (_, c) => keep(`<code>${c}</code>`))
        .replace(/!?\[([^[\]]*)\]\(([^()\s]*)\)/g, (all, label, to) => {
        if (all[0] === '!')
            return label;
        const href = /^https?:\/\//i.test(to) ? to : link?.(to);
        return href
            ? `${keep(`<a href="${href}"${/^https?:/i.test(href) ? ' target="_blank" rel="noopener noreferrer"' : ''}>`)}${label}${keep('</a>')}`
            : label;
    })
        .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
        .replace(/(^|[\s(>])\*([^*\s][^*\n]*)\*/g, '$1<em>$2</em>')
        .replace(/(^|[\s(>])_([^_\s][^_\n]*)_(?=[\s).,;:!?<]|$)/g, '$1<em>$2</em>')
        .replace(/\0(\d+)\0/g, (_, i) => kept[Number(i)]);
}
const cells = (line) => line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
const isRule = (line) => Boolean(line?.includes('-') && line.includes('|') && cells(line).every((c) => /^:?-+:?$/.test(c)));
const ITEM = /^(\s*)(?:([-*+])|(\d{1,9})[.)])\s+(\S.*)$/;
function list(lines, link) {
    const items = lines.flatMap((l) => {
        const m = ITEM.exec(l);
        return m
            ? [{ in: m[1].replaceAll('\t', '    ').length, ol: Boolean(m[3]), text: m[4], kids: [] }]
            : [{ more: l.trim() }];
    });
    const top = { in: -1, kids: [] };
    const open = [top];
    for (const it of items) {
        if ('more' in it) {
            const last = open.at(-1);
            if (last !== top)
                last.text = `${last.text ?? ''} ${it.more}`;
            continue;
        }
        while (open.length > 1 && (open.at(-1).in >= it.in || open.length > 8))
            open.pop();
        open.at(-1).kids.push(it);
        open.push(it);
    }
    const draw = (kids) => {
        const tag = kids[0].ol ? 'ol' : 'ul';
        return `<${tag}>${kids
            .map((k) => `<li>${inline(k.text.replace(/^\[([ xX])\]\s/, (_, x) => (x === ' ' ? '☐ ' : '☑ ')), link)}${k.kids.length ? draw(k.kids) : ''}</li>`)
            .join('')}</${tag}>`;
    };
    return top.kids.length ? draw(top.kids) : '';
}
/** Markdown as HTML. Markup in it is shown as text; only web links, and those `link` knows, are links. */
export function markdown(source, { link } = {}, depth = 0) {
    // Quoted text comes in already escaped.
    const lines = (depth ? String(source) : esc(String(source).replaceAll('\0', '').replace(/\r\n?/g, '\n'))).split('\n');
    const out = [];
    let para = [];
    const flush = () => {
        if (para.length)
            out.push(`<p>${inline(para.join('\n'), link)}</p>`);
        para = [];
    };
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const fence = /^\s*(```|~~~)/.exec(line);
        if (fence) {
            flush();
            const code = [];
            while (++i < lines.length && !lines[i].trim().startsWith(fence[1]))
                code.push(lines[i]);
            out.push(`<pre><code>${code.join('\n')}</code></pre>`);
        }
        else if (!line.trim()) {
            flush();
        }
        else if (/^#{1,6}\s/.test(line)) {
            flush();
            const n = /^#+/.exec(line)[0].length;
            const text = line.slice(n).trim().replace(/\s#+$/, '');
            const h = Math.min(6, n + 1);
            out.push(`<h${h} id="${slug(text)}">${inline(text, link)}</h${h}>`);
        }
        else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line.slice(0, 200)) && line.length <= 200) {
            flush();
            out.push('<hr>');
        }
        else if (line.includes('|') && isRule(lines[i + 1])) {
            flush();
            const head = cells(line);
            const rows = [];
            for (i += 2; i < lines.length && lines[i].includes('|'); i++)
                rows.push(cells(lines[i]));
            i--;
            out.push(`<div class="tw"><table><thead><tr>${head.map((c) => `<th>${inline(c, link)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${head.map((_, k) => `<td>${inline(r[k] ?? '', link)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
        }
        else if (/^\s*&gt;/.test(line) && depth < 4) {
            flush();
            const quote = [];
            for (; i < lines.length && /^\s*&gt;/.test(lines[i]); i++)
                quote.push(lines[i].replace(/^\s*&gt; ?/, ''));
            i--;
            out.push(`<blockquote>${markdown(quote.join('\n'), { link }, depth + 1)}</blockquote>`);
        }
        else if (ITEM.test(line)) {
            flush();
            const items = [];
            for (; i < lines.length && lines[i].trim() && (ITEM.test(lines[i]) || /^\s/.test(lines[i])); i++) {
                items.push(lines[i]);
            }
            i--;
            out.push(list(items, link));
        }
        else {
            para.push(line.trim());
        }
    }
    flush();
    return out.join('\n');
}
const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace'];
const first = (s) => String(s ?? '').trim().split('\n')[0].trim();
const operation = (method, path, o) => ({
    method: method.toUpperCase(),
    path,
    summary: first(o.summary) || first(o.operationId) || first(o.description),
    deprecated: o.deprecated === true || o.deprecated === 'true',
});
/** The operations of an OpenAPI or Swagger file, in its order; null when it isn't one. */
export function operations(source) {
    const text = String(source).replace(/\r\n?/g, '\n');
    if (/^\s*\{/.test(text)) {
        let doc;
        try {
            doc = JSON.parse(text);
        }
        catch {
            return null;
        }
        if (!(doc.openapi ?? doc.swagger) || typeof doc.paths !== 'object')
            return null;
        return Object.entries(doc.paths ?? {}).flatMap(([path, item]) => Object.entries(item ?? {})
            .filter(([m, o]) => METHODS.includes(m) && Boolean(o) && typeof o === 'object')
            .map(([m, o]) => operation(m, path, o)));
    }
    // Only what the list needs of YAML: keys by how far they are set in, under `paths:`.
    const KEY = /^( *)(?:"([^"]*)"|'([^']*)'|([^\s'"#-][^\n]*?)) *:(?: +(.*))?$/;
    const plain = (v) => {
        const q = /^(["'])(.*)\1 *(#.*)?$/.exec(v);
        return q ? q[2] : v.replace(/(^| )#.*$/, '').trim();
    };
    const lines = text.split('\n').map((l) => l.trimEnd());
    let api = false;
    let inPaths = false;
    let pathIn = null;
    let methodIn = null;
    let fieldIn = null;
    let path = null;
    let op = null;
    const found = [];
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].replace(/ +#[^"']*$/, '');
        if (!line.trim() || line.trim().startsWith('#'))
            continue;
        const m = KEY.exec(line.slice(0, 2000));
        if (!m)
            continue;
        const deep = m[1].length;
        const key = m[2] ?? m[3] ?? m[4];
        let value = plain(m[5] ?? '');
        if (/^[|>][+-]?\d?$/.test(value)) {
            const block = [];
            while (i + 1 < lines.length && (!lines[i + 1].trim() || lines[i + 1].search(/\S/) > deep)) {
                block.push(lines[++i].trim());
            }
            value = block.join(value[0] === '>' ? ' ' : '\n');
        }
        if (deep === 0) {
            api ||= key === 'openapi' || key === 'swagger';
            inPaths = key === 'paths';
            pathIn = path = op = null;
            continue;
        }
        if (!inPaths)
            continue;
        pathIn ??= deep;
        if (deep === pathIn) {
            path = key.startsWith('/') ? key : null;
            methodIn = op = null;
            continue;
        }
        if (!path)
            continue;
        methodIn ??= deep;
        if (deep === methodIn) {
            op = METHODS.includes(key) ? { method: key, path } : null;
            fieldIn = null;
            if (op)
                found.push(op);
            continue;
        }
        if (!op)
            continue;
        fieldIn ??= deep;
        if (deep === fieldIn && ['summary', 'operationId', 'description', 'deprecated'].includes(key)) {
            op[key] = value;
        }
    }
    return api && (found.length || /^paths:/m.test(text))
        ? found.map((o) => operation(o.method, o.path, o))
        : null;
}
