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
            status.textContent = "Connectez-vous avec Cloudflare Access pour continuer.";
            return;
        }
        if (response.status === 403) {
            status.textContent = "Accès refusé. Vous n’êtes pas autorisé.";
            return;
        }
        if (!response.ok) throw new Error(`La requête a échoué (${response.status}).`);

        const payload = await response.json();
        if (typeof payload.html !== "string" || typeof payload.script !== "string") {
            throw new Error("Réponse de l’interface d’administration invalide.");
        }
        const page = new DOMParser().parseFromString(payload.html, "text/html");
        if (!page.querySelector("#admin_workbench")) throw new Error("Interface d’administration invalide.");
        document.body.replaceChildren(...page.body.childNodes);

        const script = document.createElement("script");
        script.type = "module";
        script.textContent = payload.script;
        script.addEventListener("error", () => {
            const statusEl = document.getElementById("admin_status");
            if (statusEl) statusEl.textContent = "Impossible de charger le script d’administration.";
        });
        document.body.append(script);
    } catch (error) {
        const errorStatus = document.getElementById("admin_status") || status;
        errorStatus.textContent = `Impossible de charger l’interface d’administration : ${error.message}`;
        console.error("Admin interface error:", error);
    }
}

loadAdmin();

