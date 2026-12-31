'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { within } = require('./output');

function gitDates(root) {
    const dates = new Map();
    const git = args => execFileSync('git', args, {
        cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 128 * 1024 * 1024
    });
    let prefix;
    try { prefix = git(['rev-parse', '--show-prefix']).replace(/\r?\n$/, ''); }
    catch { return dates; }

    // NULs distinguish commit boundaries and preserve quoted, UTF-8 and multiline paths.
    const log = git(['log', '--no-renames', '--format=%x00%cs', '--name-only', '-z', '--', '.']);
    const fields = log.split('\0');
    let date, first;
    for (let i = 0; i < fields.length - 1; i++) {
        if (!fields[i]) {
            date = fields[++i];
            first = true;
            continue;
        }
        const name = first ? fields[i].replace(/^\n/, '') : fields[i];
        first = false;
        if (!name.startsWith(prefix)) continue;
        const relative = name.slice(prefix.length);
        if (!dates.has(relative)) dates.set(relative, date);
    }
    return dates;
}

function ignored(name) {
    return /^[._]/.test(name) || /~$/.test(name) || /^(private|thumbs\.db|desktop\.ini)$/i.test(name);
}

function shortcut(file, rel, size) {
    if (size > 65536) throw new Error('Oversized shortcut: ' + rel);
    const data = fs.readFileSync(file);
    const bom = data.length > 1 ? data.readUInt16LE(0) : 0;
    const encoding = bom === 0xfeff ? 'utf-16le' : bom === 0xfffe ? 'utf-16be' : 'utf-8';
    const text = new TextDecoder(encoding, { fatal: true }).decode(data).trim();
    const lines = text.split(/\r\n?|\n/);
    const targets = lines.filter(line => /^\s*URL\s*=/i.test(line));
    const value = targets.length === 1 ? targets[0].slice(targets[0].indexOf('=') + 1).trim()
        : lines.length === 1 ? text : '';
    let url;
    try { url = new URL(value); } catch { /* Report the name only. */ }
    if (!url || /[\x00-\x1f\x7f]/.test(value) || url.username || url.password ||
        !['http:', 'https:', 'mailto:', 'tel:', 'ftp:', 'magnet:'].includes(url.protocol)) {
        throw new Error('Invalid or unsupported shortcut: ' + rel);
    }
    return { target: url.href, scheme: url.protocol.slice(0, -1), isHttp: /^https?:$/.test(url.protocol) };
}

function scan(root, allowList) {
    const dates = gitDates(root);
    const dirs = new Map();
    const aliases = [];
    const files = [];
    const permissions = allowList ? JSON.parse(fs.readFileSync(allowList, 'utf8')) : null;
    if (allowList && (!Array.isArray(permissions) || !permissions.every(p => typeof p === 'string'))) {
        throw new Error('The public file list must be a JSON array of relative paths');
    }
    const allowed = permissions && new Set(permissions);

    function walk(rel) {
        const folder = { rel, entries: [], date: '', index: null };
        dirs.set(rel, folder);
        for (const item of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
            const name = item.name;
            if (ignored(name)) continue;
            const key = rel ? rel + '/' + name : name;
            const full = path.join(root, key);
            const link = item.isSymbolicLink();
            if (allowed && link) throw new Error('Symlinks are disabled with a public file list');
            const real = link ? fs.realpathSync(full) : full;
            const canonical = path.relative(root, real).split(path.sep).join('/');
            if (!within(root, real) || (canonical && canonical.split('/').some(ignored))) {
                throw new Error('Link to excluded content: ' + key);
            }
            const stat = fs.statSync(real);
            const entry = { name, key, source: real, link, date: '', bytes: 0 };
            if (stat.isDirectory()) {
                if (name === 'index.html') throw new Error('Reserved folder: ' + key);
                if (allowed && !permissions.some(p => p.startsWith(key + '/'))) {
                    throw new Error('Unapproved folder in public content');
                }
                entry.type = 'dir';
                entry.dest = canonical;
                if (link) aliases.push(entry);
                else entry.date = walk(key).date;
            } else {
                if (!stat.isFile()) throw new Error('Expected a regular file: ' + key);
                if (allowed && !allowed.delete(key)) throw new Error('Unapproved file in public content');
                entry.type = 'file';
                entry.date = dates.get(canonical) || dates.get(key) || stat.mtime.toISOString().slice(0, 10);
                entry.bytes = stat.size;
                if (/\.url$/i.test(name)) {
                    entry.type = 'url';
                    Object.assign(entry, shortcut(real, key, stat.size));
                    entry.download = '[InternetShortcut]\r\nURL=' + entry.target + '\r\n';
                    entry.bytes = Buffer.byteLength(entry.download);
                }
                if (name === 'index.html') folder.index = entry;
                else files.push(entry);
            }
            if (entry.date > folder.date) folder.date = entry.date;
            if (entry !== folder.index) folder.entries.push(entry);
        }
        folder.entries.sort((a, b) => Number(b.type === 'dir') - Number(a.type === 'dir') ||
            a.name.localeCompare(b.name, 'en', { numeric: true }));
        return folder;
    }
    walk('');
    if (allowed && allowed.size) throw new Error('Missing file from the public file list');
    for (const entry of aliases) {
        if (!dirs.has(entry.dest)) throw new Error('Unresolved alias: ' + entry.key);
        entry.date = dirs.get(entry.dest).date;
    }
    return { dirs, files };
}
module.exports = { scan, gitDates, shortcut };
