const packageVersion = require('../package.json').version;

function showWelcome(env = process.env, stdout = process.stdout) {
    if (env.CI || !stdout.isTTY) {
        return false;
    }

    stdout.write(`\n+----------------------------+\n|     Arch-It v${packageVersion}         |\n|  Run arch-it --help first. |\n+----------------------------+\n\n`);
    return true;
}

if (require.main === module) {
    showWelcome();
}

module.exports = { showWelcome };
