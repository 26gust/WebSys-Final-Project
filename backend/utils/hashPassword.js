const bcrypt = require('bcryptjs');

async function hashPassword(password) {
    const salt = await bcrypt.genSalt(10);
    const hash = await bcrypt.hash(password, salt);
    return hash;
}

// Generate hashes for default password: 'password123'
(async () => {
    console.log('Password: password123');
    console.log('Hash:', await hashPassword('password123'));
})();
