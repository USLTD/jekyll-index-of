#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const ICONS_JSON = path.join(ROOT, 'icons.json');
const ICON_DIR = path.join(ROOT, 'assets', 'icons');
const FATCOW_BASE = 'https://raw.githubusercontent.com/gammasoft/fatcow/e6ee23359517a30cd388488a8f5fc7afcdcfdbc5/16x16';

const args = new Set(process.argv.slice(2));
const PRUNE = args.has('--prune');
const CHECK_ONLY = args.has('--check');

function loadReferencedIcons() {
    const config = JSON.parse(fs.readFileSync(ICONS_JSON, 'utf8'));
    const referenced = new Set();

    if (config.fallback) referenced.add(config.fallback);
    for (const name of (config.ui || [])) referenced.add(name);
    for (const name of Object.values(config.exact || {})) referenced.add(name);
    for (const name of Object.values(config.compound || {})) referenced.add(name);
    for (const name of Object.values(config.extensions || {})) referenced.add(name);

    return referenced;
}

function validatePng(data, name) {
    if (data.length < 33 || data.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
        data.readUInt32BE(16) !== 16 || data.readUInt32BE(20) !== 16) {
        throw new Error('Expected a native 16 by 16 PNG for ' + name);
    }
}

async function downloadIcon(iconName, destPath) {
    const url = `${FATCOW_BASE}/${encodeURIComponent(iconName)}.png`;
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) {
        throw new Error(`HTTP ${res.status} downloading ${url}`);
    }
    const buffer = Buffer.from(await res.arrayBuffer());
    validatePng(buffer, iconName);
    const tmpPath = `${destPath}.tmp`;
    fs.writeFileSync(tmpPath, buffer, { flag: 'wx' });
    fs.renameSync(tmpPath, destPath);
}

async function main() {
    fs.mkdirSync(ICON_DIR, { recursive: true });
    const referenced = loadReferencedIcons();
    const sorted = Array.from(referenced).sort();

    let missing = 0;
    let downloaded = 0;
    let pruned = 0;
    const errors = [];

    for (const name of sorted) {
        if (!/^[a-z0-9_-]+$/i.test(name)) throw new Error('Invalid icon ID');
        const dest = path.join(ICON_DIR, `${name}.png`);
        let exists = false;
        try {
            const st = fs.lstatSync(dest);
            exists = st.isFile() && !st.isSymbolicLink();
            if (st.isSymbolicLink()) {
                console.warn(`Replacing symlink with real PNG: ${name}.png`);
            }
        } catch (e) {
            exists = false;
        }

        if (exists) {
            validatePng(fs.readFileSync(dest), name);
            continue;
        }

        missing++;
        if (CHECK_ONLY) {
            console.error(`Missing icon: ${name}.png`);
            continue;
        }

        try {
            console.log(`Downloading ${name}.png ...`);
            await downloadIcon(name, dest);
            downloaded++;
        } catch (err) {
            errors.push(`${name}.png: ${err.message}`);
        }
    }

    if (PRUNE && !CHECK_ONLY && !errors.length) {
        for (const entry of fs.readdirSync(ICON_DIR)) {
            if (!entry.endsWith('.png')) continue;
            const iconName = entry.slice(0, -4);
            if (!referenced.has(iconName)) {
                fs.unlinkSync(path.join(ICON_DIR, entry));
                console.log(`Pruned unused icon: ${entry}`);
                pruned++;
            }
        }
    }

    if (errors.length > 0) {
        console.error('\nFailed to fetch icon(s):');
        for (const e of errors) console.error(`  - ${e}`);
        process.exit(1);
    }

    if (CHECK_ONLY && missing > 0) {
        process.exit(1);
    }

    console.log(
        `Icons OK: ${sorted.length} referenced, ${downloaded} downloaded` +
        (PRUNE ? `, ${pruned} pruned.` : '.')
    );
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
