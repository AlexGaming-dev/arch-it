#!/usr/bin/env node

const fs = require('fs-extra');
const os = require('node:os');
const path = require('node:path');
const chalk = require('chalk');
const { performance } = require('node:perf_hooks');

const version = require('../package.json').version;
const undoFileName = '.arch-it-undo.json';
const spinnerFrames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
const colors = {
    cyan: '#1E90C4',
    green: '#92F507',
    yellow: '#FFCD56',
    red: '#F87171',
    grey: '#9A9C9A'
};

function parseArgs(args) {
    const options = {
        blueprintPath: undefined,
        outputPath: '.',
        undo: false,
        dryRun: false,
        validate: false,
        verbose: false,
        json: false,
        noColor: false,
        help: false
    };
    let commandSelected = false;

    for (let index = 0; index < args.length; index += 1) {
        const arg = args[index];
        if (arg === '--help' || arg === '-h') {
            options.help = true;
        } else if (arg === '--undo') {
            options.undo = true;
        } else if (arg === '--dry-run' || arg === '-d') {
            options.dryRun = true;
        } else if (arg === '--validate' || arg === 'validate') {
            if (commandSelected) {
                throw new Error('The validate command can only be specified once.');
            }
            options.validate = true;
            commandSelected = true;
        } else if (arg === '--verbose' || arg === '-v') {
            options.verbose = true;
        } else if (arg === '--json') {
            options.json = true;
        } else if (arg === '--no-color') {
            options.noColor = true;
        } else if (arg === '--blueprint' || arg === '-b') {
            options.blueprintPath = args[++index];
            if (!options.blueprintPath || options.blueprintPath.startsWith('-')) {
                throw new Error(`${arg} requires a JSON file path.`);
            }
        } else if (arg === '--output' || arg === '-o') {
            options.outputPath = args[++index];
            if (!options.outputPath || options.outputPath.startsWith('-')) {
                throw new Error(`${arg} requires a directory path.`);
            }
        } else if (arg.startsWith('-')) {
            throw new Error(`Unknown option: ${arg}`);
        } else if (options.blueprintPath) {
            throw new Error('Only one blueprint file can be specified.');
        } else {
            options.blueprintPath = arg;
        }
    }

    if (options.undo && options.blueprintPath) {
        throw new Error('--undo cannot be combined with a blueprint file.');
    }
    if (options.undo && (options.dryRun || options.validate)) {
        throw new Error('--undo cannot be combined with --dry-run or --validate.');
    }
    if (options.dryRun && options.validate) {
        throw new Error('--dry-run cannot be combined with --validate.');
    }

    return options;
}

function resolveInsideRoot(root, relativePath) {
    const resolved = path.resolve(root, relativePath);
    const relative = path.relative(root, resolved);
    if (path.isAbsolute(relative) || relative === '..' || relative.startsWith(`..${path.sep}`)) {
        throw new Error(`Blueprint path escapes the output directory: ${relativePath}`);
    }
    return resolved;
}

function isColorEnabled(options) {
    return !options.json && !options.noColor && process.env.NO_COLOR === undefined && Boolean(process.stdout.isTTY);
}

function isAnimationEnabled(options) {
    return isColorEnabled(options);
}

function paint(text, color, enabled) {
    return enabled ? chalk.hex(colors[color])(text) : text;
}

function createSpinner(enabled, message) {
    if (!enabled) {
        return { stop() {} };
    }

    let frame = 0;
    let hasDrawn = false;
    const timer = setInterval(() => {
        process.stdout.write(`\r\u001b[2K${paint(`${spinnerFrames[frame]} ${message}`, 'cyan', true)}`);
        frame = (frame + 1) % spinnerFrames.length;
        hasDrawn = true;
    }, 80);
    timer.unref();

    return {
        stop() {
            clearInterval(timer);
            if (hasDrawn) {
                process.stdout.write('\r\u001b[2K');
            }
        }
    };
}

function getHelpBanner(columns) {
    if (!Number.isInteger(columns) || columns < 65) {
        return `◆ arch-it v${version}`;
    }
    return `  +--------------------------+
  |        ARCH-IT           |
  |  BLUEPRINT GENERATOR CLI |
  +--------------------------+`;
}

function printHelp(options) {
    if (process.stdout.isTTY && process.env.NO_COLOR === undefined) {
        console.log(paint(getHelpBanner(process.stdout.columns), 'cyan', !options.noColor && !options.json));
        console.log('');
    }
    console.log(`Usage:
  arch-it [blueprint.json] [options]
  arch-it validate [blueprint.json] [options]
  arch-it --undo [--output <directory>]

Options:
  --blueprint, -b <file>  Read a JSON blueprint (default: ./blueprint.json)
  --output, -o <directory>  Write to a target directory (default: current directory)
  --dry-run, -d           Preview planned files without writing them or undo state
  --validate              Validate a blueprint and target paths without writing
  validate                Alias for --validate
  --verbose, -v           Show each planned, generated, restored, or removed file
  --json                  Write one machine-readable result to stdout
  --no-color              Disable colors and spinner animation
  --undo                  Undo the latest generation run for the output directory
  --help, -h              Show this help`);
}

function pathLabel(targetPath) {
    const home = os.homedir();
    const relative = path.relative(home, targetPath);
    if (!relative) {
        return '~';
    }
    if (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)) {
        return `~/${relative.split(path.sep).join('/')}`;
    }
    return targetPath.split(path.sep).join('/');
}

function groupFiles(files) {
    const groups = new Map();
    for (const file of files) {
        const directory = path.posix.dirname(file.path.split(path.sep).join('/'));
        groups.set(directory, (groups.get(directory) || 0) + 1);
    }
    return [...groups.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([directory, count]) => ({ directory, count }));
}

function printBuildResult(result, options, outputPath) {
    if (options.json) {
        process.stdout.write(`${JSON.stringify(result)}\n`);
        return;
    }

    const colored = isColorEnabled(options);
    console.log(paint(`◆ arch-it v${version} · ${pathLabel(outputPath)}`, 'cyan', colored));
    console.log('');
    if (result.command === 'validate') {
        console.log(paint(`│ ✔ Blueprint valid · ${result.summary.planned} files planned`, 'green', colored));
    } else if (result.dryRun) {
        console.log(paint('│ Preview only; no files or undo state were written.', 'yellow', colored));
    }

    const action = result.command === 'validate' ? '·' : result.dryRun ? '·' : '✔';
    for (const group of result.groups) {
        console.log(paint(`│ ${action} ${group.directory.padEnd(18)} →  ${group.count} files`, result.dryRun ? 'cyan' : 'green', colored));
    }
    if (options.verbose) {
        for (const file of result.files) {
            const verb = result.command === 'validate' || result.dryRun ? 'PLAN' : file.action.toUpperCase();
            console.log(paint(`│ ${verb.padEnd(10)} ${file.path}`, 'grey', colored));
        }
    }
    if (result.files.length === 0) {
        console.log(paint('│ No files are defined in this blueprint.', 'grey', colored));
    }

    const status = result.command === 'validate' ? 'Validation complete' : result.dryRun ? 'Preview complete' : 'Done';
    const undoHint = result.command === 'generate' && !result.dryRun && result.files.length > 0
        ? ' · Run `arch-it --undo` to revert'
        : '';
    console.log(paint(`└ ${status} in ${result.durationMs}ms${undoHint}`, 'grey', colored));
}

function printUndoResult(result, options, outputPath) {
    if (options.json) {
        process.stdout.write(`${JSON.stringify(result)}\n`);
        return;
    }

    const colored = isColorEnabled(options);
    console.log(paint(`◆ arch-it v${version} · ${pathLabel(outputPath)} · undo`, 'cyan', colored));
    console.log('');
    console.log(paint(`│ ✔ Restored ${result.summary.restored} · Removed ${result.summary.removed}`, 'green', colored));
    if (result.conflicts.length > 0) {
        console.log(paint(`│ ▲ Conflicts → ${result.conflicts.length}`, 'yellow', colored));
    }
    if (options.verbose) {
        for (const file of result.files) {
            console.log(paint(`│ ${file.action.toUpperCase().padEnd(10)} ${file.path}`, 'grey', colored));
        }
        for (const conflict of result.conflicts) {
            console.log(paint(`│ CONFLICT   ${conflict.path} · ${conflict.reason}`, 'yellow', colored));
        }
    }
    const status = result.conflicts.length > 0 ? 'Undo stopped on conflicts' : 'Undo complete';
    console.log(paint(`└ ${status} in ${result.durationMs}ms`, 'grey', colored));
    if (result.conflicts.length > 0 && !options.json) {
        process.stderr.write(`Undo preserved modified files; resolve these conflicts and retry: ${result.conflicts.map((conflict) => conflict.path).join(', ')}\n`);
    }
}

async function loadPlan(workingDirectory, options) {
    const outputPath = path.resolve(workingDirectory, options.outputPath);
    const blueprintPath = path.resolve(workingDirectory, options.blueprintPath || 'blueprint.json');
    if (!await fs.pathExists(blueprintPath)) {
        throw new Error(`Blueprint file not found: ${blueprintPath}`);
    }

    const readSpinner = createSpinner(isAnimationEnabled(options), 'Reading blueprint...');
    let blueprint;
    try {
        blueprint = await fs.readJson(blueprintPath);
    } finally {
        readSpinner.stop();
    }
    if (!blueprint || typeof blueprint !== 'object' || Array.isArray(blueprint)
        || !blueprint.structure || typeof blueprint.structure !== 'object' || Array.isArray(blueprint.structure)) {
        throw new Error('Blueprint must contain a "structure" object.');
    }

    const outputExists = await fs.pathExists(outputPath);
    if (outputExists && !(await fs.stat(outputPath)).isDirectory()) {
        throw new Error(`Output path is not a directory: ${outputPath}`);
    }

    const historyPath = path.join(outputPath, undoFileName);
    const operations = [];
    const createdDirectories = new Set();
    if (!outputExists) {
        createdDirectories.add('.');
    }

    for (const [folder, files] of Object.entries(blueprint.structure)) {
        if (!files || typeof files !== 'object' || Array.isArray(files)) {
            throw new Error(`Blueprint folder "${folder}" must contain a file-to-content object.`);
        }
        const folderPath = resolveInsideRoot(outputPath, folder);
        let directory = folderPath;
        while (directory !== outputPath) {
            if (!await fs.pathExists(directory)) {
                createdDirectories.add(path.relative(outputPath, directory));
            }
            directory = path.dirname(directory);
        }

        for (const [fileName, content] of Object.entries(files)) {
            if (typeof content !== 'string') {
                throw new Error(`Content for "${path.join(folder, fileName)}" must be a string.`);
            }
            const filePath = resolveInsideRoot(folderPath, fileName);
            const reservedPath = process.platform === 'win32'
                ? filePath.toLowerCase() === historyPath.toLowerCase()
                : filePath === historyPath;
            if (reservedPath) {
                throw new Error(`Blueprint cannot write to the reserved undo history file: ${undoFileName}`);
            }
            if (await fs.pathExists(filePath) && !(await fs.stat(filePath)).isFile()) {
                throw new Error(`Output file path is not a regular file: ${filePath}`);
            }

            let parent = path.dirname(filePath);
            while (parent !== outputPath) {
                if (!await fs.pathExists(parent)) {
                    createdDirectories.add(path.relative(outputPath, parent));
                }
                parent = path.dirname(parent);
            }

            const generated = Buffer.from(content, 'utf8');
            const existedBefore = await fs.pathExists(filePath);
            operations.push({
                path: path.relative(outputPath, filePath),
                original: existedBefore ? (await fs.readFile(filePath)).toString('base64') : null,
                generated: generated.toString('base64'),
                action: existedBefore ? 'overwrite' : 'create'
            });
        }
    }

    return {
        blueprint,
        blueprintPath,
        outputPath,
        historyPath,
        operations,
        createdDirectories
    };
}

async function build(args = process.argv.slice(2)) {
    const options = parseArgs(args);
    if (options.help) {
        printHelp(options);
        return { exitCode: 0 };
    }

    const started = performance.now();
    const workingDirectory = process.cwd();
    const outputPath = path.resolve(workingDirectory, options.outputPath);
    if (options.undo) {
        const result = await undoBuild(outputPath);
        printUndoResult(result, options, outputPath);
        return { ...result, exitCode: result.conflicts.length > 0 ? 1 : 0 };
    }

    const plan = await loadPlan(workingDirectory, options);
    const files = plan.operations.map(({ path: filePath, action }) => ({ path: filePath.split(path.sep).join('/'), action }));
    const command = options.validate ? 'validate' : 'generate';
    const dryRun = options.dryRun || options.validate;

    if (!options.dryRun && !options.validate && (plan.operations.length > 0 || plan.createdDirectories.size > 0)) {
        await fs.ensureDir(plan.outputPath);
        if (await fs.pathExists(plan.historyPath)) {
            const previousHistory = await fs.readJson(plan.historyPath);
            if (!previousHistory || previousHistory.tool !== 'arch-it' || previousHistory.version !== 1
                || !Array.isArray(previousHistory.files) || !Array.isArray(previousHistory.directories)) {
                throw new Error(`Refusing to overwrite an unrecognized undo history file: ${plan.historyPath}`);
            }
        }
        await fs.writeJson(plan.historyPath, {
            tool: 'arch-it',
            version: 1,
            files: plan.operations.map(({ path: filePath, original, generated }) => ({ path: filePath, original, generated })),
            directories: [...plan.createdDirectories]
        }, { spaces: 2 });

        const spinner = createSpinner(
            isAnimationEnabled(options) && plan.operations.length >= 10,
            `Generating ${plan.operations.length} files...`
        );
        try {
            for (const operation of plan.operations) {
                const filePath = resolveInsideRoot(plan.outputPath, operation.path);
                await fs.ensureDir(path.dirname(filePath));
                await fs.writeFile(filePath, Buffer.from(operation.generated, 'base64'));
            }
        } finally {
            spinner.stop();
        }
    }

    const result = {
        command,
        version,
        projectName: typeof plan.blueprint.projectName === 'string' ? plan.blueprint.projectName : 'project',
        outputDirectory: plan.outputPath,
        dryRun,
        valid: true,
        durationMs: Math.round(performance.now() - started),
        summary: {
            planned: plan.operations.length,
            created: plan.operations.filter((operation) => operation.action === 'create').length,
            overwritten: plan.operations.filter((operation) => operation.action === 'overwrite').length,
            conflicts: 0
        },
        groups: groupFiles(files),
        files,
        conflicts: []
    };
    printBuildResult(result, options, plan.outputPath);
    return { ...result, exitCode: 0 };
}

async function undoBuild(outputPath) {
    const started = performance.now();
    const historyPath = path.join(outputPath, undoFileName);
    if (!await fs.pathExists(historyPath)) {
        throw new Error(`No Arch-It run to undo in: ${outputPath}`);
    }

    const history = await fs.readJson(historyPath);
    if (!history || history.tool !== 'arch-it' || history.version !== 1
        || !Array.isArray(history.files) || !Array.isArray(history.directories)) {
        throw new Error(`Invalid Arch-It undo history: ${historyPath}`);
    }

    const files = [];
    const conflicts = [];
    let restored = 0;
    let removed = 0;
    let unchanged = 0;
    for (const operation of history.files) {
        if (!operation || typeof operation.path !== 'string'
            || typeof operation.generated !== 'string'
            || (operation.original !== null && typeof operation.original !== 'string')) {
            throw new Error(`Invalid Arch-It undo history entry: ${historyPath}`);
        }
        const filePath = resolveInsideRoot(outputPath, operation.path);
        const generated = Buffer.from(operation.generated, 'base64');
        const original = operation.original === null ? null : Buffer.from(operation.original, 'base64');
        if (!await fs.pathExists(filePath)) {
            if (original !== null) {
                await fs.ensureDir(path.dirname(filePath));
                await fs.writeFile(filePath, original);
                restored += 1;
                files.push({ path: operation.path, action: 'restored' });
            } else {
                unchanged += 1;
                files.push({ path: operation.path, action: 'unchanged' });
            }
            continue;
        }

        const current = await fs.readFile(filePath);
        if (current.equals(generated)) {
            if (original === null) {
                await fs.remove(filePath);
                removed += 1;
                files.push({ path: operation.path, action: 'removed' });
            } else {
                await fs.writeFile(filePath, original);
                restored += 1;
                files.push({ path: operation.path, action: 'restored' });
            }
        } else if (original !== null && current.equals(original)) {
            unchanged += 1;
            files.push({ path: operation.path, action: 'unchanged' });
        } else {
            conflicts.push({ path: operation.path, reason: 'modified-after-generation' });
        }
    }

    if (conflicts.length === 0) {
        await fs.remove(historyPath);
        const directories = history.directories
            .filter((directory) => typeof directory === 'string')
            .sort((left, right) => right.length - left.length);
        for (const directory of directories) {
            const directoryPath = directory === '.' ? outputPath : resolveInsideRoot(outputPath, directory);
            try {
                await fs.rmdir(directoryPath);
            } catch (error) {
                if (error.code !== 'ENOTEMPTY' && error.code !== 'EEXIST' && error.code !== 'ENOENT') {
                    throw error;
                }
            }
        }
    }

    return {
        command: 'undo',
        version,
        durationMs: Math.round(performance.now() - started),
        summary: { restored, removed, unchanged, conflicts: conflicts.length },
        files,
        conflicts
    };
}

function errorCommand(args) {
    if (args.includes('--undo')) {
        return 'undo';
    }
    if (args.includes('--validate') || args.includes('validate')) {
        return 'validate';
    }
    return 'generate';
}

if (require.main === module) {
    const args = process.argv.slice(2);
    build(args).then((result) => {
        if (result && result.exitCode) {
            process.exitCode = result.exitCode;
        }
    }).catch((error) => {
        if (args.includes('--json')) {
            process.stdout.write(`${JSON.stringify({ command: errorCommand(args), version, error: error.message })}\n`);
        } else {
            const enabled = !args.includes('--no-color')
                && process.env.NO_COLOR === undefined
                && Boolean(process.stdout.isTTY);
            process.stderr.write(`${paint('✖ Arch-It failed:', 'red', enabled)} ${error.message}\n`);
        }
        process.exitCode = 1;
    });
}

module.exports = {
    build,
    parseArgs,
    resolveInsideRoot,
    undoBuild,
    getHelpBanner
};
