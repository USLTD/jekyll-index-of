#!/usr/bin/env node
'use strict';
// Run once from the new clone. The owner's GitHub CLI session stays on this computer.
const { execFileSync } = require('node:child_process');

function gh(...args) {
    return execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function setup(run) {
    const repo = JSON.parse(run('repo', 'view', '--json', 'nameWithOwner,defaultBranchRef'));
    const name = repo.nameWithOwner;
    const branch = repo.defaultBranchRef && repo.defaultBranchRef.name;
    if (!name || !branch) throw new Error('Push the first commit before enabling Pages.');
    const api = 'repos/' + name;
    const workflow = JSON.parse(run('api', api + '/actions/workflows/pages.yml'));
    if (workflow.state !== 'active') throw new Error('Enable the Pages workflow in Actions first.');
    const hasPages = run('api', api, '--jq', '.has_pages') === 'true';
    if (!hasPages) {
        run('api', '--method', 'POST', api + '/pages', '-f', 'build_type=workflow');
    } else if (run('api', api + '/pages', '--jq', '.build_type') !== 'workflow') {
        throw new Error('This repository already publishes from a branch. Select GitHub Actions in Pages settings first.');
    }
    run('workflow', 'run', 'pages.yml', '--repo', name, '--ref', branch);
    return 'Build requested at https://github.com/' + name + '/actions/workflows/pages.yml';
}

if (require.main === module) {
    try { console.log(setup(gh)); }
    catch (e) {
        console.error(e.stderr || e.message);
        console.error('Use an authenticated GitHub CLI with Pages administration and Actions access, or select GitHub Actions in Settings → Pages and run Pages.');
        process.exitCode = 1;
    }
}
module.exports = { setup };
