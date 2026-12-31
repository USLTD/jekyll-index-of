'use strict';
const fs = require('node:fs');
const path = require('node:path');
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = text => String(text).replace(/[&<>"']/g, ch => entities[ch]);
const encodePath = text => text.split('/').map(encodeURIComponent).join('/');

// Values are final HTML, never replacement strings or inputs to a second pass.
function fill(template, model) {
    return template.replace(/\{\{([A-Z_]+)\}\}/g, (_, key) => {
        if (!Object.hasOwn(model, key)) throw new Error('Unknown template field ' + key);
        return model[key];
    });
}

function iconLookup(config) {
    const suffixes = Object.keys(config.compound).sort((a, b) => b.length - a.length);
    return name => {
        const lower = name.toLowerCase();
        if (Object.hasOwn(config.exact, lower)) return config.exact[lower];
        const compound = suffixes.find(ext => lower.endsWith('.' + ext));
        if (compound) return config.compound[compound];
        const ext = path.extname(lower).slice(1);
        return Object.hasOwn(config.extensions, ext) ? config.extensions[ext] : config.fallback;
    };
}

function formatSize(bytes) {
    const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
    let unit = 0;
    while (bytes >= 1024 && unit < units.length - 1) {
        bytes /= 1024;
        unit++;
    }
    return Number(bytes.toFixed(1)) + ' ' + units[unit];
}

function renderer({ base, name, templates, config }) {
    const load = file => fs.readFileSync(path.join(templates, file + '.html'), 'utf8');
    const template = load('directory');
    const redirectTemplate = load('redirect');
    const root = base + encodePath(name) + '/';
    const icons = new Set(config.ui);
    const lookup = iconLookup(config);
    const icon = (id, cls = 'icon', alt = '') => {
        if (!/^[a-z0-9_-]+$/i.test(id)) throw new Error('Invalid icon name');
        icons.add(id);
        return `<img class="${cls}" src="${escape(base)}assets/icons/${id}.png" width="16" height="16" alt="${alt}">`;
    };

    function row(entry, rank) {
        const { name, type, bytes, date, link } = entry;
        const folder = type === 'dir';
        const shortcut = type === 'url';
        const warn = shortcut && !entry.isHttp;
        const href = folder ? root + (entry.dest ? encodePath(entry.dest) + '/' : '')
            : shortcut ? entry.target : './' + encodeURIComponent(name);
        const attrs = shortcut ? ` target="_blank" rel="noopener noreferrer" title="${escape(href)}"`
            : link ? ' title="Symbolic link"' : '';
        const prompt = warn ? ` data-non-http="true" data-scheme="${entry.scheme}"` : '';
        const image = icon(folder ? 'folder' : shortcut ? 'link' : lookup(name));
        const label = escape(name) + (folder ? '/' : '');
        const stamp = date ? `<time datetime="${date}">${date.split('-').reverse().join('/')}</time>` : '—';
        return `<tr role="row"><td role="cell" data-sort="${rank}"><a class="file-link${link ? ' is-symlink' : ''}" href="${escape(href)}"${attrs}${prompt}>` +
            `${image}<span class="filename">${label}</span>${warn ? icon('exclamation', 'warn-icon', 'External application') : ''}</a></td>` +
            `<td role="cell" class="meta-cell" data-sort="${date}">${stamp}</td>` +
            `<td role="cell" class="meta-cell size-cell" data-sort="${bytes}">${folder ? '—' : formatSize(bytes)}</td></tr>`;
    }

    function directory(folder) {
        let extra = '';
        if (folder.index) {
            const html = fs.readFileSync(folder.index.source);
            const text = html.toString('utf8');
            const front = text.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
            if (!front) return html;
            extra = text.slice(front[0].length);
            if (!/^layout:\s*directory\s*$/m.test(front[1]) || /{{|{%/.test(extra)) {
                throw new Error('Convert the Liquid index to plain HTML: ' + folder.index.key);
            }
        }
        const { rel, entries } = folder;
        const parts = rel ? rel.split('/') : [];
        const crumbs = [`<a href="${escape(root)}">/${escape(name)}/</a>`];
        let url = root;
        for (const part of parts) {
            url += encodeURIComponent(part) + '/';
            crumbs.push(`<a href="${escape(url)}">${escape(part)}/</a>`);
        }
        const warned = entries.some(e => e.type === 'url' && !e.isHttp);
        const parent = rel ? `<a class="btn parent" href="../" aria-label="Parent directory">${icon('arrow_up')}<span>Parent Directory</span></a>` : '';
        const search = entries.length ? `<div class="search-box js-only" role="search">${icon('magnifier')}
            <input type="search" id="fileFilter" placeholder="Filter files..." aria-label="Filter files" aria-controls="dirTable">
            <button type="button" class="clear-btn" id="clearFilter" aria-label="Clear filter">&times;</button></div>` : '';
        const headings = ['Name', 'Modified', 'Size'].map((label, i) =>
            `<th role="columnheader" scope="col"${i === 0 ? ' class="sort-asc" aria-sort="ascending"' : ''}>` +
            `<button type="button" class="sort-btn" disabled>${label}</button></th>`).join('');
        const table = entries.length ? `<table role="table" id="dirTable" aria-label="Files and folders"><thead role="rowgroup"><tr role="row">${headings}</tr></thead>` +
            `<tbody role="rowgroup" id="fileList">${entries.map(row).join('\n')}</tbody></table><div id="noMatches">No matching files found.</div>` :
            '<div class="empty-state">This directory is empty.</div>';
        return fill(template, {
            BASE_URL: escape(base), PAGE_TITLE: escape('/' + name + '/' + (rel ? rel + '/' : '')),
            BREADCRUMBS: crumbs.join(''), TOOLBAR: (search || parent) ? `<div class="toolbar">${parent}${search}</div>` : '',
            TABLE_OR_EMPTY: table, EXTRA: extra, COUNT: entries.length + (entries.length === 1 ? ' item' : ' items'),
            NOSCRIPT_NOTICE: warned ? '<noscript><p class="notice-banner">Links marked with a warning open other applications directly when scripting is off.</p></noscript>' : '',
            CONFIRM_MODAL: warned ? fill(load('confirm'), { BASE_URL: escape(base) }) : ''
        });
    }

    function redirect(target = root) {
        return fill(redirectTemplate, { BASE_URL: escape(base), ROOT_URL: escape(target),
            ROOT_URL_JSON: JSON.stringify(target).replace(/</g, '\\u003c') });
    }
    return { directory, redirect, icons, error: fill(load('404'), { BASE_URL: escape(base) }) };
}

module.exports = { renderer, encodePath, fill };
