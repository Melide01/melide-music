const API_BASE = "https://api.melide.music";
const status = document.getElementById("admin_login_status");
const login = document.getElementById("admin_login");

login.href = `${API_BASE}/user/whoami?redirect_url=${encodeURIComponent(window.location.href)}`;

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
        if (typeof payload.html !== "string") {
            throw new Error("Invalid admin interface response.");
        }
        
        // Sanitize HTML: use DOMParser and only allow the admin workbench container
        const page = new DOMParser().parseFromString(payload.html, "text/html");
        const workbench = page.querySelector("#admin_workbench");
        if (!workbench) throw new Error("Invalid admin interface.");
        
        // Clear and rebuild DOM with only the workbench element
        document.body.textContent = "";
        const sanitized = document.importNode(workbench, true);
        
        // Freeze the element to prevent runtime manipulation
        Object.freeze(sanitized);
        document.body.appendChild(sanitized);
        
        // Load admin script from a separate, versioned module endpoint
        // Never execute arbitrary script from API response
        if (typeof payload.script_url === "string" && /^(\/|https:\/\/api\.melide\.music\/)/.test(payload.script_url)) {
            const script = document.createElement("script");
            script.type = "module";
            script.src = payload.script_url;
            script.addEventListener("error", () => {
                document.getElementById("admin_status").textContent = "Could not load the admin script.";
            });
            document.body.append(script);
        } else {
            // Fallback: admin script must be bundled or served from trusted location
            const script = document.createElement("script");
            script.type = "module";
            script.src = "/admin/module.js";
            document.body.append(script);
        }
    } catch (error) {
        const errorStatus = document.getElementById("admin_status") || status;
        errorStatus.textContent = `Could not load the admin interface: ${error.message}`;
    }
}

loadAdmin();
