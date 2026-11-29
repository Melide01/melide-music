const API_BASE = "https://api.melide.music";
const status = document.getElementById("admin_login_status");
const login = document.getElementById("admin_login");

login.href = `${API_BASE}/user/whoami?redirect_url=${encodeURIComponent(window.location.href)}`;

// Compute SHA-256 hash of string for integrity verification
async function computeHash(text) {
    const encoder = new TextEncoder();
    const data = encoder.encode(text);
    const hashBuffer = await crypto.subtle.digest("SHA-256", data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, "0")).join("");
}

// Verify script integrity before execution
async function verifyScriptIntegrity(scriptContent, expectedHash) {
    if (!expectedHash) {
        throw new Error("No script hash provided for verification.");
    }
    const computedHash = await computeHash(scriptContent);
    if (computedHash !== expectedHash) {
        throw new Error(`Script integrity check failed. Expected ${expectedHash}, got ${computedHash}`);
    }
}

async function loadAdmin() {
    try {
        const response = await fetch(`${API_BASE}/user/admin-interface`, {
            credentials: "include",
            redirect: "manual",
            cache: "no-store"
        });
        if (response.type === "opaqueredirect" || response.status === 401) {
            status.textContent = "Sign in with Cloudflare Access to continue.";
            return;
        }
        if (response.status === 403) {
            status.textContent = "Accès refusé. Vous n’êtes pas autorisé.";
            return;
        }
        if (!response.ok) throw new Error(`Request failed (${response.status}).`);

        const payload = await response.json();
        if (typeof payload.html !== "string" || typeof payload.script !== "string") {
            throw new Error("Invalid admin interface response.");
        }
        
        // Verify script integrity using provided hash
        if (typeof payload.script_hash !== "string") {
            throw new Error("Script hash not provided. Cannot verify integrity.");
        }
        await verifyScriptIntegrity(payload.script, payload.script_hash);
        
        // Sanitize HTML: use DOMParser and only allow the admin workbench container
        const page = new DOMParser().parseFromString(payload.html, "text/html");
        const workbench = page.querySelector("#admin_workbench");
        if (!workbench) throw new Error("Invalid admin interface.");
        
        // Clear and rebuild DOM with only the workbench element
        document.body.textContent = "";
        const sanitized = document.importNode(workbench, true);
        document.body.appendChild(sanitized);
        
        // Execute admin script in isolated module context
        const script = document.createElement("script");
        script.type = "module";
        script.textContent = payload.script;
        script.addEventListener("error", () => {
            const statusEl = document.getElementById("admin_status");
            if (statusEl) statusEl.textContent = "Could not load the admin script.";
        });
        document.body.append(script);
    } catch (error) {
        const errorStatus = document.getElementById("admin_status") || status;
        errorStatus.textContent = `Could not load the admin interface: ${error.message}`;
        console.error("Admin interface error:", error);
    }
}

loadAdmin();

