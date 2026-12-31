'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { generate } = require('../generate-site');
const { build } = require('../scripts/build-pages');
const { setup } = require('../scripts/setup-pages');

function fixture(t) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'index-test-'));
    t.after(() => fs.rmSync(dir, { force: true, recursive: true }));
    const file = p => path.join(dir, p);
    const content = file('public'), output = file('_site');
    fs.mkdirSync(content);
    const write = (p, data = '') => {
        fs.mkdirSync(path.dirname(file(p)), { recursive: true });
        fs.writeFileSync(file(p), data);
    };
    return {
        dir, file, content, output, write,
        add: (name, data) => write('public/' + name, data),
        read: p => fs.readFileSync(path.join(output, p), 'utf8'),
        exists: p => fs.existsSync(path.join(output, p)),
        make: (...more) => generate(['--content', content, '--out', output, ...more])
    };
}

test('an empty copied template builds under a different project name with no controls', t => {
    const f = fixture(t);
    f.add('.gitkeep');
    build(f.dir, f.output, { BASE_PATH: '/other-project' });
    assert.match(f.read('index.html'), /url=\/other-project\/public\//);
    assert.match(f.read('404.html'), /\/other-project\/assets\/style.css/);
    const index = f.read('public/index.html');
    assert.match(index, /directory is empty/);
    assert.doesNotMatch(index, /fileFilter|urlConfirmModal|toolbar/);
    assert.equal(JSON.parse(f.read('health.json')).ping, 'Pong');
});

test('special names are escaped once, including template markers and replacement tokens', t => {
    const f = fixture(t);
    const dir = 'თბილისი #?%20';
    f.add(dir + '/a"&b$$10{{CONFIRM_MODAL}}.txt', 'raw');
    f.add('empty.txt');
    f.make('--base-path', 'alt');
    const html = f.read('public/' + dir + '/index.html');
    assert.match(html, /a&quot;&amp;b\$\$10\{\{CONFIRM_MODAL\}\}\.txt/);
    assert.ok(html.includes('/alt/public/' + encodeURIComponent(dir) + '/'));
    assert.ok(html.includes('a%22%26b%24%2410%7B%7BCONFIRM_MODAL%7D%7D.txt'));
    assert.match(f.read('public/index.html'), />—<\/td>/);
    assert.match(f.read('public/index.html'), />0 B<\/td>/);
});

test('real Git dates follow files and descendants, even with spaces, quotes and Unicode', t => {
    const f = fixture(t);
    const cmd = (...args) => execFileSync('git', args, { cwd: f.dir, stdio: 'pipe',
        env: { ...process.env, GIT_AUTHOR_DATE: '2023-05-10T12:00:00Z', GIT_COMMITTER_DATE: '2023-05-10T12:00:00Z' } });
    cmd('init', '-q');
    f.add('საქმე/ café "こんにちは".txt', 'a');
    cmd('add', '.');
    cmd('-c', 'user.name=Test', '-c', 'user.email=test@example.org', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture');
    f.make();
    for (const page of ['public/index.html', 'public/საქმე/index.html']) assert.match(f.read(page), /datetime="2023-05-10">10\/05\/2023/);
});

test('the site excludes repository internals, drafts, backups and private folders', t => {
    const f = fixture(t);
    f.write('private/person.pdf', 'unpublished');
    f.write('README.md', 'source');
    for (const name of ['.env', '.other/nested.txt', '_drafts/a.txt', 'backup~', 'Private/person.pdf', 'folder/private/x']) f.add(name, 'unpublished');
    f.add('folder/visible.pdf', 'document');
    f.make();
    assert.deepEqual(fs.readdirSync(f.file('_site/public')), ['folder', 'index.html']);
    assert.deepEqual(fs.readdirSync(f.file('_site/public/folder')), ['index.html', 'visible.pdf']);
    assert.equal(f.exists('README.md'), false);
    assert.equal(f.exists('private'), false);
});

test('strict publication requires an exact manifest and preserves the last good build', t => {
    const f = fixture(t);
    const run = () => build(f.dir, f.output, { REQUIRE_LIST: 'true' });
    f.add('one.pdf', 'original');
    f.write('CNAME', 'example.org\n');
    assert.throws(run);
    f.write('.github/public-files.json', '["one.pdf"]');
    run();
    assert.equal(f.read('CNAME'), 'example.org\n');
    f.add('second.pdf', 'unapproved');
    assert.throws(run, /Unapproved/);
    assert.equal(f.exists('public/second.pdf'), false);
    fs.unlinkSync(f.file('public/second.pdf'));
    fs.unlinkSync(f.file('public/one.pdf'));
    assert.throws(run, /Missing file/);
    assert.equal(f.read('public/one.pdf'), 'original');
});

test('output must be a disposable, separate directory, including through path aliases', t => {
    const f = fixture(t);
    f.add('test', 'ok');
    f.write('other/data.txt', 'preserve');
    fs.symlinkSync(f.content, f.file('alias'), 'dir');
    for (const out of [f.dir, f.content, f.file('public/sub'), f.file('alias'), f.file('alias/new'), f.file('other')]) {
        assert.throws(() => generate(['--content', f.content, '--out', out]), /overlaps|Refusing|symlink/);
    }
    assert.equal(fs.readFileSync(f.file('other/data.txt'), 'utf8'), 'preserve');
    f.make();
    fs.unlinkSync(f.file('public/test'));
    f.make();
    assert.equal(f.exists('public/test'), false);
});

test('links stay within the published root and never copy filesystem aliases', t => {
    const f = fixture(t);
    f.add('dir/file.txt', 'example');
    fs.symlinkSync('dir', f.file('public/alias'), 'dir');
    fs.symlinkSync('dir/file.txt', f.file('public/link.txt'));
    f.make();
    assert.match(f.read('public/index.html'), /href="\/public\/dir\/" title="Symbolic link"/);
    assert.equal(f.read('public/link.txt'), 'example');
    assert.equal(fs.lstatSync(f.file('_site/public/link.txt')).isSymbolicLink(), false);
    f.write('outside.url', 'https://example.org/');
    fs.symlinkSync('../outside.url', f.file('public/bad.url'));
    assert.throws(() => f.make(), /excluded content/);
    fs.unlinkSync(f.file('public/bad.url'));
    fs.symlinkSync('missing', f.file('public/broken'));
    assert.throws(() => f.make(), /ENOENT/);
});

test('shortcut files and stable browser links support Windows encodings and uppercase extensions', t => {
    const f = fixture(t);
    f.add('links/Home.URL', Buffer.from('\ufeff[InternetShortcut]\r\nURL=https://example.org/a?x=1&y=2\r\nIconFile=ignored\r\n', 'utf16le'));
    f.add('mail.url', 'mailto:test@example.org');
    f.make('--base-path', '/docs/');
    const listing = f.read('public/links/index.html');
    assert.ok(listing.includes('href="https://example.org/a?x=1&amp;y=2"'));
    assert.ok(!listing.includes('urlConfirmModal'));
    assert.equal(f.read('public/links/Home.URL'), '[InternetShortcut]\r\nURL=https://example.org/a?x=1&y=2\r\n');
    assert.match(f.read('go/links/Home/index.html'), /url=https:\/\/example.org\/a\?x=1&amp;y=2/);
    assert.match(f.read('public/index.html'), /id="urlConfirmModal"/);
    assert.equal(f.exists('go/mail/index.html'), false);
    for (const invalid of ['broken', 'file:///sample', 'https://user:password@example.org', 'URL=https://example.org\nURL=https://other.example.org']) {
        f.add('invalid.url', invalid);
        assert.throws(() => f.make(), /unsupported shortcut/);
    }
});

test('custom pages survive and old plain directory bodies still render', t => {
    const f = fixture(t);
    f.add('index.html', '<p>My page</p>');
    f.add('a/index.html', '---\nlayout: directory\n---\n<p>Extra</p>');
    f.add('a/one');
    f.make();
    assert.equal(f.read('public/index.html'), '<p>My page</p>');
    assert.match(f.read('public/a/index.html'), /<table[\s\S]*<p>Extra<\/p>/);
    f.add('a/index.html', '---\nlayout: directory\n---\n{{ site.title }}');
    assert.throws(() => f.make(), /Convert the Liquid/);
});

test('custom content roots work, unsafe names are rejected', t => {
    const f = fixture(t);
    f.write('files/docs/report.pdf', 'data');
    build(f.dir, f.output, { CONTENT_ROOT: 'files/docs', BASE_PATH: '/custom/' });
    assert.match(f.read('index.html'), /\/custom\/files\/docs\//);
    for (const bad of ['..', 'private', '.github', '_drafts', '../other', '/etc', 'public/../../bad']) {
        assert.throws(() => build(f.dir, f.output, { CONTENT_ROOT: bad }));
    }
});

test('one-command setup works for a new owner and a non-main default branch without changing an existing source', () => {
    for (const source of ['new', 'workflow', 'legacy']) {
        const calls = [];
        const run = (...args) => {
            const line = args.join(' ');
            calls.push(line);
            if (args[0] === 'repo') return '{"nameWithOwner":"someone/files","defaultBranchRef":{"name":"stable"}}';
            if (line.includes('actions/workflows')) return '{"state":"active"}';
            if (line.includes('has_pages')) return String(source !== 'new');
            if (line.includes('build_type')) return source;
            return '';
        };
        if (source === 'legacy') assert.throws(() => setup(run), /already publishes/);
        else setup(run);
        assert.equal(calls.some(line => line.includes('--method POST')), source === 'new');
        assert.equal(calls.includes('workflow run pages.yml --repo someone/files --ref stable'), source !== 'legacy');
    }
});
