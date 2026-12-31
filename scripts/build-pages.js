'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { generate } = require('../generate-site');
const { within } = require('../lib/output');

function build(site, out, env) {
    site = fs.realpathSync(site);
    const name = env.CONTENT_ROOT || 'public';
    if (!/^[^/\\]+(\/[^/\\]+)*$/.test(name) || name.split('/').some(p => /^[._]/.test(p) || /^private$/i.test(p))) {
        throw new Error('Use a public subdirectory of the site repository');
    }
    const content = path.join(site, name);
    if (!within(site, content) || fs.realpathSync(content) !== content) {
        throw new Error('The content root cannot be a symlink');
    }
    const args = ['--content', content, '--content-name', name, '--out', out, '--base-path', env.BASE_PATH || '/'];
    const cname = path.join(site, 'CNAME');
    if (fs.existsSync(cname)) args.push('--cname', cname);
    const list = path.join(site, '.github/public-files.json');
    if (env.REQUIRE_LIST === 'true' || fs.existsSync(list)) {
        if (fs.realpathSync(list) !== list || !fs.statSync(list).isFile()) throw new Error('Invalid public file list');
        args.push('--allow-list', list);
    }
    generate(args);
}

if (require.main === module) build('site', '_site', process.env);
module.exports = { build };
