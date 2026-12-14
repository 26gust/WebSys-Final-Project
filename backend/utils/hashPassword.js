// Read from stdin so the password stays out of command arguments and shell history.
const bcrypt = require('bcryptjs');
const password = require('node:fs').readFileSync(0, 'utf8').replace(/\r?\n$/, '');
if (!password || /[\r\n]/.test(password) || Buffer.byteLength(password) > 72) {
    console.error('Provide one non-empty password up to 72 bytes.');
    process.exitCode = 1;
} else {
    console.log(bcrypt.hashSync(password, 10));
}
