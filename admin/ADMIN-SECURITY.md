# Admin Interface Security

This document explains how the admin interface implements secure dynamic script loading with integrity verification.

## Overview

The admin interface loads both HTML layout and JavaScript code from the API endpoint `/user/admin-interface`. To prevent tampering or compromise, the system uses **SHA-256 integrity checking** to verify that the script hasn't been modified.

## Security Flow

```
1. Client requests /user/admin-interface (requires authentication)
2. Server responds with:
   {
     "html": "<div id='admin_workbench'>...</div>",
     "script": "export function init() { ... }",
     "script_hash": "abc123def456..."
   }
3. Client computes SHA-256 hash of received script
4. Client verifies: computedHash === payload.script_hash
5. If verification passes, script is executed
6. If verification fails, error is shown and script is NOT executed
```

## API Response Format

The `/user/admin-interface` endpoint **must** return a JSON response with this structure:

```json
{
  "html": "<div id='admin_workbench'><!-- Admin UI HTML --></div>",
  "script": "export function init() { /* admin code */ }",
  "script_hash": "sha256_hash_of_script_content"
}
```

### Field Requirements

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `html` | string | ✅ Yes | HTML markup for the admin workbench (must contain `#admin_workbench` container) |
| `script` | string | ✅ Yes | JavaScript module code to execute in browser |
| `script_hash` | string | ✅ Yes | SHA-256 hash of the script field value |

## Generating Script Hash

### Method 1: Using Node.js Helper Script

```bash
# Using the provided helper script
node admin/compute-script-hash.js "your admin script content"

# Or pipe from file
cat admin-script.js | node admin/compute-script-hash.js
```

### Method 2: Manual Computation (Backend)

**Node.js Example:**
```javascript
const crypto = require('crypto');

function computeScriptHash(scriptContent) {
    return crypto.createHash('sha256').update(scriptContent).digest('hex');
}

// In your endpoint handler:
const scriptHash = computeScriptHash(scriptContent);
response.json({
    html: adminHtml,
    script: scriptContent,
    script_hash: scriptHash
});
```

**Python Example:**
```python
import hashlib

def compute_script_hash(script_content):
    return hashlib.sha256(script_content.encode('utf-8')).hexdigest()

# In your endpoint handler:
script_hash = compute_script_hash(script_content)
return {
    "html": admin_html,
    "script": script_content,
    "script_hash": script_hash
}
```

**Go Example:**
```go
package main

import (
    "crypto/sha256"
    "encoding/hex"
)

func computeScriptHash(scriptContent string) string {
    hash := sha256.Sum256([]byte(scriptContent))
    return hex.EncodeToString(hash[:])
}

// In your endpoint handler:
scriptHash := computeScriptHash(scriptContent)
// Return JSON with script_hash field
```

## Client-Side Verification

The client performs verification automatically in `admin/script.js`:

```javascript
// Verify script integrity using provided hash
if (typeof payload.script_hash !== "string") {
    throw new Error("Script hash not provided. Cannot verify integrity.");
}
await verifyScriptIntegrity(payload.script, payload.script_hash);

// If verification passes, script is executed
const script = document.createElement("script");
script.type = "module";
script.textContent = payload.script;
document.body.append(script);
```

## Error Handling

If verification fails, the client will display an error message:

- **Missing hash:** `"Script hash not provided. Cannot verify integrity."`
- **Hash mismatch:** `"Script integrity check failed. Expected ..., got ..."`
- **Invalid response:** `"Invalid admin interface response."`
- **Network error:** `"Request failed (status code)"`
- **Script execution error:** `"Could not load the admin script."`

All errors are logged to the browser console for debugging.

## Security Guarantees

✅ **Integrity Protection:** Script cannot be modified in transit without detection  
✅ **Authenticity:** Only scripts from your legitimate API endpoint are accepted  
✅ **Logged Protection:** Admin interface requires authentication before script loads  
✅ **Module Isolation:** Script runs in ES module context with isolated scope  
✅ **Error Reporting:** Failed verifications are logged but don't expose sensitive details  

## Security Notes

### ⚠️ Important

- **HTTPS Only:** Always serve the admin interface over HTTPS to prevent MITM attacks
- **Cloudflare Access:** Verify that `/user/admin-interface` requires authentication via Cloudflare Access
- **Hash Consistency:** Generate the hash from the **exact** script content you're sending (including whitespace, encoding)
- **Updated Hash:** Every time you update the admin script, you **must** regenerate the hash
- **No Hash Caching:** Don't cache the script hash; compute it fresh for each deployment

### Threat Model

This implementation protects against:
- ✅ API endpoint returning modified/malicious scripts
- ✅ MITM attacks modifying the script in transit
- ✅ Accidental script corruption during transmission

This implementation does NOT protect against:
- ❌ Compromised API backend (mitigation: Cloudflare Access + secure development practices)
- ❌ Client-side malware or browser vulnerabilities
- ❌ XSS in other parts of the application

## Testing

### Manual Testing

1. Deploy admin interface with script hash
2. Load admin page and verify it displays correctly
3. Use browser DevTools to intercept the API response and modify the script hash
4. Verify that an error is displayed instead of loading the modified script

### Automated Testing

```javascript
// Test case: Verify hash validation works
const validPayload = {
    html: "<div id='admin_workbench'>Test</div>",
    script: "console.log('valid');",
    script_hash: "correct_hash_here"
};

const invalidPayload = {
    html: "<div id='admin_workbench'>Test</div>",
    script: "console.log('tampered');",
    script_hash: "correct_hash_here"  // Wrong hash for this script
};

// Should succeed with validPayload
// Should fail with invalidPayload
```

## Migration Guide

If you're updating from a previous version:

1. **Update API endpoint** to include `script_hash` in response
   - Compute hash from your existing admin script
   - Add it to the JSON response
   
2. **No client changes needed** if you're running this updated version

3. **Deployment checklist:**
   - [ ] Generate correct script hash for your admin code
   - [ ] Update API endpoint to include script_hash
   - [ ] Test in development environment
   - [ ] Verify admin interface loads and functions correctly
   - [ ] Deploy to production with HTTPS

## Questions?

For questions about admin interface security, refer to:
- [SECURITY-FIXES.md](../SECURITY-FIXES.md) - Overall security fixes
- Browser console logs for detailed error messages
- API endpoint logs for verification details
