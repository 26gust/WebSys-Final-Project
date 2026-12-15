// Only public files belong in the static deployment.
const { copyFileSync, mkdirSync, readdirSync, rmSync } = require('node:fs');
const { dirname } = require('node:path');

const images = readdirSync('assets', { withFileTypes: true })
    .filter(file => file.isFile() && /\.(png|jpe?g|webp|ico)$/i.test(file.name))
    .map(file => 'assets/' + file.name);

// Drop stale copies after an image is renamed or removed.
rmSync('dist/assets', { recursive: true, force: true });
for (const file of [
    'index.html', 'student.html', 'js/portal.js', 'js/login.js', 'css/style.css', 'js/app.js', 'admin.html', 'css/admin.css', 'js/admin.js', 'backend/config/rules.js',
    ...images
]) {
    const output = 'dist/' + file;
    mkdirSync(dirname(output), { recursive: true });
    copyFileSync(file, output);
}
