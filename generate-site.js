#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { scan } = require('./lib/content');
const { publish } = require('./lib/output');
const { renderer, encodePath } = require('./lib/render');

function options(args) {
    const keys = ['content', 'content-name', 'out', 'base-path', 'cname', 'allow-list', 'icons', 'icons-json', 'templates'];
    const { values: opts } = parseArgs({ args, options: Object.fromEntries(keys.map(k => [k, { type: 'string' }])) });
    const content = path.resolve(opts.content ?? process.env.CONTENT_ROOT ?? 'public');
    const name = opts['content-name'] ?? path.basename(content);
    const basePath = opts['base-path'] || '/';
    if (!name || name.split('/').some(p => !p || /^[._]/.test(p) || /[\\\0-\x1f]/.test(p)) ||
        /^(go|assets|index\.html|404\.html|health\.json|CNAME|private)(\/|$)/i.test(name)) {
        throw new Error('Choose a non-reserved, relative public directory name');
    }
    if (/[\\?#\x00-\x1f]/.test(basePath) || basePath.split('/').some(p => p === '..' || p === '.')) {
        throw new Error('Invalid project base path');
    }
    const segments = basePath.split('/').filter(Boolean);
    const base = segments.length ? '/' + segments.map(encodeURIComponent).join('/') + '/' : '/';
    if (!fs.lstatSync(content).isDirectory()) throw new Error('Expected a real content directory');
    return {
        name, base, content: fs.realpathSync(content), out: path.resolve(opts.out ?? '_site'),
        allowList: opts['allow-list'], cname: opts.cname ?? (fs.existsSync('CNAME') ? 'CNAME' : null),
        templates: opts.templates ?? path.join(__dirname, 'templates'),
        icons: opts.icons ?? path.join(__dirname, 'assets/icons'),
        config: JSON.parse(fs.readFileSync(opts['icons-json'] ?? path.join(__dirname, 'icons.json'), 'utf8'))
    };
}

function generate(args) {
    const opts = options(args);
    const site = renderer(opts);
    const { dirs, files } = scan(opts.content, opts.allowList);
    publish(opts.out, opts.content, fs.realpathSync(__dirname), stage => {
        const root = path.join(stage, opts.name);
        for (const folder of dirs.values()) {
            const dest = path.join(root, folder.rel);
            fs.mkdirSync(dest, { recursive: true });
            fs.writeFileSync(path.join(dest, 'index.html'), site.directory(folder), { flag: 'wx' });
        }
        for (const entry of files) {
            const dest = path.join(root, entry.key);
            if (entry.type === 'url') {
                // Keep Windows downloads compatible without leaking local shortcut metadata.
                fs.writeFileSync(dest, entry.download, { flag: 'wx' });
                if (entry.isHttp) {
                    const permalink = path.join(stage, 'go', entry.key.slice(0, -4));
                    fs.mkdirSync(permalink, { recursive: true });
                    fs.writeFileSync(path.join(permalink, 'index.html'), site.redirect(entry.target), { flag: 'wx' });
                }
            } else {
                fs.copyFileSync(entry.source, dest, fs.constants.COPYFILE_EXCL);
            }
        }
        const assets = path.join(stage, 'assets');
        fs.mkdirSync(path.join(assets, 'icons'), { recursive: true });
        for (const file of ['style.css', 'directory.js']) {
            fs.copyFileSync(path.join(__dirname, 'assets', file), path.join(assets, file));
        }
        for (const icon of site.icons) {
            if (!/^[a-z0-9_-]+$/i.test(icon)) throw new Error('Invalid icon ID');
            const file = icon + '.png';
            const source = path.join(opts.icons, file);
            if (!fs.lstatSync(source).isFile()) throw new Error('Missing icon ' + file);
            fs.copyFileSync(source, path.join(assets, 'icons', file));
        }
        fs.writeFileSync(path.join(stage, 'index.html'), site.redirect());
        fs.writeFileSync(path.join(stage, '404.html'), site.error);
        fs.writeFileSync(path.join(stage, 'health.json'), '{"ping": "Pong"}');
        if (opts.cname) {
            if (!fs.lstatSync(opts.cname).isFile() || !/^[a-z0-9.-]+$/i.test(fs.readFileSync(opts.cname, 'utf8').trim())) {
                throw new Error('Invalid CNAME file');
            }
            fs.copyFileSync(opts.cname, path.join(stage, 'CNAME'));
        }
    });
    console.log(`Built ${dirs.size} directories, ${files.length} files and ${site.icons.size} icons at ${opts.base}${encodePath(opts.name)}/`);
}

if (require.main === module) {
    try { generate(process.argv.slice(2)); }
    catch (err) { console.error(err.message); process.exitCode = 1; }
}
module.exports = { generate };
