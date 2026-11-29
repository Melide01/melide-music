# Admin Interface Integration Checklist

## 🔒 Security Model: Integrity Verification

The admin interface now verifies script integrity using **SHA-256 hashes** instead of blocking dynamic loading. This allows the admin to work while preventing tampering.

---

## ✅ Backend Integration Steps

### Step 1: Generate Script Hash

Compute the SHA-256 hash of your admin script content:

```bash
# Using the provided Node.js helper
node admin/compute-script-hash.js "your admin script content"
```

Or use your preferred language:
- **Node.js:** `crypto.createHash('sha256').update(text).digest('hex')`
- **Python:** `hashlib.sha256(text.encode()).hexdigest()`
- **Go:** `sha256.Sum256()` and `hex.EncodeToString()`

### Step 2: Update API Endpoint Response

Your `/user/admin-interface` endpoint must return:

```json
{
  "html": "<div id='admin_workbench'><!-- Your admin UI --></div>",
  "script": "export function init() { /* Your admin code */ }",
  "script_hash": "abc123def456..."
}
```

**Required fields:**
- ✅ `html` - HTML markup (must contain `#admin_workbench`)
- ✅ `script` - JavaScript module code
- ✅ `script_hash` - SHA-256 hash of the script field

### Step 3: Test

1. Load admin page in browser
2. Verify admin interface displays and functions correctly
3. Open DevTools > Network tab
4. Confirm `/user/admin-interface` response includes `script_hash`
5. Modify the response hash (simulating tampering)
6. Verify that an error is displayed instead of loading modified script

---

## 📋 Implementation Examples

### Node.js/Express

```javascript
const crypto = require('crypto');

app.get('/user/admin-interface', authenticate, authorize('admin'), (req, res) => {
    const adminHtml = fs.readFileSync('./admin-ui.html', 'utf-8');
    const adminScript = fs.readFileSync('./admin-script.js', 'utf-8');
    
    // Compute hash
    const scriptHash = crypto
        .createHash('sha256')
        .update(adminScript)
        .digest('hex');
    
    res.json({
        html: adminHtml,
        script: adminScript,
        script_hash: scriptHash
    });
});
```

### Python/FastAPI

```python
from fastapi import FastAPI, Depends
from fastapi.responses import JSONResponse
import hashlib

@app.get('/user/admin-interface')
async def admin_interface(user: User = Depends(verify_admin)):
    with open('admin-ui.html', 'r') as f:
        admin_html = f.read()
    
    with open('admin-script.js', 'r') as f:
        admin_script = f.read()
    
    # Compute hash
    script_hash = hashlib.sha256(admin_script.encode()).hexdigest()
    
    return {
        "html": admin_html,
        "script": admin_script,
        "script_hash": script_hash
    }
```

### Go

```go
package main

import (
    "crypto/sha256"
    "encoding/hex"
    "encoding/json"
    "net/http"
)

func AdminInterface(w http.ResponseWriter, r *http.Request) {
    // Verify authentication/authorization
    
    adminHtml := loadFile("admin-ui.html")
    adminScript := loadFile("admin-script.js")
    
    // Compute hash
    hash := sha256.Sum256([]byte(adminScript))
    scriptHash := hex.EncodeToString(hash[:])
    
    w.Header().Set("Content-Type", "application/json")
    json.NewEncoder(w).Encode(map[string]string{
        "html": adminHtml,
        "script": adminScript,
        "script_hash": scriptHash,
    })
}
```

---

## 🔄 Deployment Flow

```
1. Backend computes script hash from current admin code
2. API endpoint returns script + hash
3. Browser downloads response
4. Browser computes hash of received script (crypto.subtle.digest)
5. Browser compares: computedHash === payload.script_hash
6. If match: script executes ✅
7. If mismatch: error shown, script blocked ❌
```

---

## ⚠️ Important Notes

- **Hash must be exact:** Different encoding, whitespace, or line endings = different hash
- **Update hash on deploy:** Every code change requires new hash
- **HTTPS only:** Always use HTTPS to prevent MITM attacks
- **Cloudflare Access:** Verify endpoint is protected by Cloudflare Access authentication
- **No caching:** Compute hash fresh on each request (or invalidate cache with version)

---

## 🧪 Testing Checklist

- [ ] Admin page loads successfully
- [ ] Admin interface displays correctly
- [ ] Admin scripts execute and function properly
- [ ] DevTools shows no console errors
- [ ] Intercepting response and changing hash shows error
- [ ] Error message doesn't expose sensitive details
- [ ] Authentication required (can't access without login)
- [ ] HTTPS enforced in production

---

## 📚 Documentation

- **[admin/ADMIN-SECURITY.md](admin/ADMIN-SECURITY.md)** - Complete security implementation guide
- **[SECURITY-FIXES.md](SECURITY-FIXES.md)** - Full security audit findings
- **[admin/compute-script-hash.js](admin/compute-script-hash.js)** - Helper script for hash generation

---

## 🆘 Troubleshooting

### Admin page shows "Could not load the admin interface" error

**Check:**
1. Is the script hash in the API response?
2. Is the hash correct (use `compute-script-hash.js` to verify)?
3. Are you on HTTPS?
4. Is authentication working (Cloudflare Access)?
5. Check browser console for detailed error message

### Admin interface loads but scripts don't execute

**Check:**
1. Script hash validation error? (Check console)
2. Is the script module-compatible (uses `export`)?
3. Are there network errors loading the endpoint?
4. Test with simpler script to isolate issue

### Hash mismatch error

**Solutions:**
1. Regenerate hash: `node admin/compute-script-hash.js "script content"`
2. Check for encoding differences (UTF-8 vs others)
3. Verify exact script content is being hashed
4. Ensure no post-processing modifies the script

---

## Support

For questions about implementation, refer to:
- Backend security guide: [admin/ADMIN-SECURITY.md](admin/ADMIN-SECURITY.md)
- Code examples above in multiple languages
- Helper script: `node admin/compute-script-hash.js --help`

**Last Updated:** November 28, 2026
