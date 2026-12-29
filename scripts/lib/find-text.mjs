// Loupe — where in the project an element is written, when the framework doesn't say: by its id,
// its words, its classes, or the id of what it is in. A quick look at the source, never more than a second.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
const SKIP = /^(node_modules|\..*|dist|build|out|coverage|vendor|target|__pycache__|venv|env|site-packages|obj|bench|tests?|__tests__|docs)$/i;
const SOURCE = /\.(html?|[cm]?[jt]sx?|vue|svelte|astro|php|erb|twig|liquid|hbs|ejs|py|rb|go|rs|cs|cshtml|razor|blade\.php|md|mdx|json|ya?ml)$/i;
export function findText(project, { text = '', id = '', near = '', classes = [], first = [] }) {
    const line = text.split(/ {2}|\n/)[0].trim();
    const words = line.length >= 4 && line.length <= 90 ? line : '';
    const named = (x) => (x ? [`id="${x}"`, `id: '${x}'`, `id='${x}'`] : false);
    const wants = [
        named(id),
        words ? [words] : false,
        classes.length ? [`"${classes.join(' ')}"`, `'${classes.join(' ')}'`] : false,
        named(near),
    ].filter((w) => Array.isArray(w));
    if (!wants.length)
        return null;
    const files = [];
    const end = Date.now() + 1000;
    const walk = (dir, depth) => {
        if (depth > 8 || files.length > 3000 || Date.now() > end)
            return;
        let entries = [];
        try {
            entries = readdirSync(dir, { withFileTypes: true });
        }
        catch { }
        for (const entry of entries) {
            if (entry.isDirectory()) {
                if (!SKIP.test(entry.name))
                    walk(join(dir, entry.name), depth + 1);
            }
            else if (SOURCE.test(entry.name) && !/lock|\.min\.|CHANGELOG/i.test(entry.name)) {
                files.push(join(dir, entry.name));
            }
        }
    };
    for (const f of first)
        files.push(join(project, f));
    walk(project, 0);
    const found = wants.map(() => null);
    for (const filePath of new Set(files)) {
        if (Date.now() > end)
            break;
        let source;
        try {
            if (statSync(filePath).size > 600000)
                continue;
            source = readFileSync(filePath, 'utf8');
        }
        catch {
            continue;
        }
        wants.forEach((needles, i) => {
            if (found[i])
                return;
            const index = needles
                .map((needle) => source.indexOf(needle))
                .filter((pos) => pos >= 0)
                .sort((a, b) => a - b)[0];
            if (index !== undefined) {
                found[i] = {
                    file: relative(project, filePath).replaceAll('\\', '/'),
                    line: source.slice(0, index).split('\n').length,
                };
            }
        });
        if (found[0])
            break;
    }
    return found.find(Boolean) ?? null;
}
