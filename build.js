// Only these public files belong in the static deployment.
const { copyFileSync, mkdirSync } = require('node:fs');
const { dirname } = require('node:path');

for (const file of [
    'index.html', 'css/style.css', 'js/app.js', 'backend/config/rules.js',
    'assets/rtu-logo.png', 'assets/rtu3.jpg', 'assets/favicon.jpg'
]) {
    const output = 'dist/' + file;
    mkdirSync(dirname(output), { recursive: true });
    copyFileSync(file, output);
}
