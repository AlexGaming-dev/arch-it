const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { getHelpBanner } = require('../bin/index');
const { showWelcome } = require('../bin/postinstall');
const { test } = require('node:test');

const cli = path.resolve(__dirname, '../bin/index.js');

function run(args, cwd, env = {}) {
    return spawnSync(process.execPath, [cli, ...args], {
        cwd,
        encoding: 'utf8',
        env: { ...process.env, ...env }
    });
}

test('uses a selected blueprint and output directory', (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arch-it-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    fs.mkdirSync(path.join(root, 'templates'));
    fs.writeFileSync(path.join(root, 'templates', 'api.json'), JSON.stringify({
        projectName: 'api',
        structure: { src: { 'index.js': 'console.log("api");' } }
    }));

    const result = run(['--blueprint', 'templates/api.json', '--output', 'generated'], root);

    assert.equal(result.status, 0, result.stderr);
    assert.equal(fs.readFileSync(path.join(root, 'generated', 'src', 'index.js'), 'utf8'), 'console.log("api");');
});

test('fails for an invalid blueprint path', (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arch-it-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));

    const result = run(['missing.json'], root);

    assert.equal(result.status, 1);
    assert.match(result.stderr, /Blueprint file not found/);
});

test('undo removes generated files and restores overwritten files', (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arch-it-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const output = path.join(root, 'generated');
    fs.mkdirSync(path.join(output, 'src'), { recursive: true });
    fs.writeFileSync(path.join(output, 'src', 'existing.txt'), 'original');
    fs.writeFileSync(path.join(root, 'blueprint.json'), JSON.stringify({
        structure: { src: { 'existing.txt': 'updated', 'new.txt': 'created' } }
    }));

    const buildResult = run(['--blueprint', 'blueprint.json', '--output', 'generated'], root);
    assert.equal(buildResult.status, 0, buildResult.stderr);
    assert.equal(fs.readFileSync(path.join(output, 'src', 'existing.txt'), 'utf8'), 'updated');

    const undoResult = run(['--undo', '--output', 'generated'], root);
    assert.equal(undoResult.status, 0, undoResult.stderr);
    assert.equal(fs.readFileSync(path.join(output, 'src', 'existing.txt'), 'utf8'), 'original');
    assert.equal(fs.existsSync(path.join(output, 'src', 'new.txt')), false);
    assert.equal(fs.existsSync(path.join(output, '.arch-it-undo.json')), false);
});

test('undo preserves generated files changed after scaffolding', (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arch-it-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    fs.writeFileSync(path.join(root, 'blueprint.json'), JSON.stringify({
        structure: { src: { 'app.txt': 'generated' } }
    }));
    assert.equal(run(['blueprint.json', '--output', 'generated'], root).status, 0);
    fs.writeFileSync(path.join(root, 'generated', 'src', 'app.txt'), 'user edit');

    const result = run(['--undo', '--output', 'generated'], root);

    assert.equal(result.status, 1);
    assert.match(result.stderr, /preserved modified files/);
    assert.equal(fs.readFileSync(path.join(root, 'generated', 'src', 'app.txt'), 'utf8'), 'user edit');
    assert.equal(fs.existsSync(path.join(root, 'generated', '.arch-it-undo.json')), true);
});

test('dry-run JSON previews generated and overwritten files without writing output or undo state', (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arch-it-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    fs.writeFileSync(path.join(root, 'blueprint.json'), JSON.stringify({
        structure: { src: { 'new.txt': 'new', 'existing.txt': 'updated' } }
    }));
    const output = path.join(root, 'generated');
    fs.mkdirSync(path.join(output, 'src'), { recursive: true });
    fs.writeFileSync(path.join(output, 'src', 'existing.txt'), 'original');

    const result = run(['--blueprint', 'blueprint.json', '--output', 'generated', '--dry-run', '--json'], root);

    assert.equal(result.status, 0, result.stderr);
    const response = JSON.parse(result.stdout);
    assert.equal(response.command, 'generate');
    assert.equal(response.dryRun, true);
    assert.deepEqual(response.summary, { planned: 2, created: 1, overwritten: 1, conflicts: 0 });
    assert.equal(fs.existsSync(path.join(output, 'src', 'new.txt')), false);
    assert.equal(fs.readFileSync(path.join(output, 'src', 'existing.txt'), 'utf8'), 'original');
    assert.equal(fs.existsSync(path.join(output, '.arch-it-undo.json')), false);
});

test('validate checks the blueprint without creating output', (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arch-it-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    fs.writeFileSync(path.join(root, 'blueprint.json'), JSON.stringify({
        projectName: 'validated',
        structure: { src: { 'index.js': 'console.log("ok");' } }
    }));

    const result = run(['validate', 'blueprint.json', '--output', 'generated', '--json'], root);

    assert.equal(result.status, 0, result.stderr);
    const response = JSON.parse(result.stdout);
    assert.equal(response.command, 'validate');
    assert.equal(response.valid, true);
    assert.equal(response.summary.planned, 1);
    assert.equal(fs.existsSync(path.join(root, 'generated')), false);
});

test('JSON output contains the generation plan and success result', (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arch-it-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    fs.writeFileSync(path.join(root, 'blueprint.json'), JSON.stringify({
        structure: { src: { 'index.js': 'console.log("ok");' } }
    }));

    const result = run(['--json'], root);

    assert.equal(result.status, 0, result.stderr);
    const response = JSON.parse(result.stdout);
    assert.equal(response.command, 'generate');
    assert.equal(response.files[0].path, 'src/index.js');
    assert.equal(fs.existsSync(path.join(root, 'src', 'index.js')), true);
    assert.equal(fs.existsSync(path.join(root, '.arch-it-undo.json')), true);
});

test('help banner adapts to terminal width and stays hidden when output is piped', (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arch-it-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));

    assert.equal(getHelpBanner(64), '◆ arch-it v1.2.0');
    assert.match(getHelpBanner(65), /\+--------------------------\+/);
    const result = run(['--help'], root);
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /ARCH-IT|◆ arch-it/);
    assert.match(result.stdout, /--dry-run, -d/);
});

test('postinstall welcome is limited to interactive non-CI installs', () => {
    let output = '';
    const terminal = { isTTY: true, write: (value) => { output += value; } };

    assert.equal(showWelcome({}, terminal), true);
    assert.match(output, /Arch-It v1\.2\.0/);
    assert.equal(showWelcome({ CI: 'true' }, terminal), false);
    assert.equal(showWelcome({}, { isTTY: false, write: () => assert.fail('must not write') }), false);
});
