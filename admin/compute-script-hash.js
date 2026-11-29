#!/usr/bin/env node

/**
 * Helper utility to compute SHA-256 hash of admin script content
 * 
 * Usage:
 *   node compute-script-hash.js "your script content here"
 *   OR
 *   cat admin_script.js | node compute-script-hash.js
 * 
 * This hash should be included in the API response as `payload.script_hash`
 * so the client can verify script integrity before execution.
 */

const crypto = require('crypto');

async function computeHash(text) {
    return crypto.createHash('sha256').update(text).digest('hex');
}

async function main() {
    let scriptContent = '';

    if (process.argv[2]) {
        // Script content passed as argument
        scriptContent = process.argv[2];
    } else {
        // Read from stdin
        for await (const chunk of process.stdin) {
            scriptContent += chunk;
        }
    }

    if (!scriptContent.trim()) {
        console.error('Error: No script content provided');
        console.error('Usage: node compute-script-hash.js "script content"');
        console.error('   OR: cat script.js | node compute-script-hash.js');
        process.exit(1);
    }

    const hash = await computeHash(scriptContent);
    console.log(hash);
}

main().catch(err => {
    console.error('Error:', err.message);
    process.exit(1);
});
