// Only public files belong in the static deployment.
const { copyFileSync, mkdirSync, readdirSync, rmSync } = require('node:fs');
const { dirname } = require('node:path');

const images = readdirSync('assets', { withFileTypes: true })
    .filter(file => file.isFile() && /\.(png|jpe?g|webp|ico)$/i.test(file.name))
    .map(file => 'assets/' + file.name);

// Keep the public page URLs and their relative asset paths unchanged.
mkdirSync('dist', { recursive: true });
for (const page of ['index.html', 'student.html', 'admin.html']) {
    copyFileSync('frontend/' + page, 'dist/' + page);
}

// Drop stale copies after an image is renamed or removed.
rmSync('dist/assets', { recursive: true, force: true });
for (const file of [
    'css/style.css', 'css/admin.css',
    'js/portal.js', 'js/history.js', 'js/login.js', 'js/app.js', 'js/admin.js',
    'backend/config/rules.js',
    ...images
]) {
    const output = 'dist/' + file;
    mkdirSync(dirname(output), { recursive: true });
    copyFileSync(file, output);
}
