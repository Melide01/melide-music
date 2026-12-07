const API_ORIGIN = "https://api.melide.music";
const SITE_ORIGIN = "https://www.melide.music";
const IMAGE_PATH = /^\/public\/(?:project|merch)-images\/\d+\/[0-9a-f-]{36}\.webp$/;
const IMAGE_PREFIX = "/_share-preview";
const OTHER_VIEWS = ["page", "article_edit", "article", "news", "order_success", "order", "author", "orders", "cart", "order_cancel", "merch"];

function projectSelector(url) {
    if (url.pathname !== "/" && url.pathname !== "/index.html") return null;
    if (OTHER_VIEWS.some(name => url.searchParams.has(name))) return null;
    for (const [name, type] of [["project", null], ["book", "book"], ["track", "track"], ["game", "game"]]) {
        if (!url.searchParams.has(name)) continue;
        const id = url.searchParams.get(name);
        return /^\d+$/.test(id) ? { id, type } : null;
    }
    return null;
}

function projectMatches(project, selector) {
    if (String(project.id) !== selector.id || project.state !== "published") return false;
    const type = String(project.type || "").toLowerCase();
    return !selector.type || (selector.type === "game" ? ["game", "videogame", "video_game"].includes(type) : type === selector.type);
}

async function publicData(api, path) {
    const response = await api.fetch(new Request(`${API_ORIGIN}${path}`));
    if (!response.ok) throw new Error(`Public API ${path} returned ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error(`Public API ${path} returned invalid data`);
    return data;
}

function imageUrl(value) {
    if (typeof value !== "string" || !value.trim()) return null;
    try {
        const url = new URL(value, SITE_ORIGIN);
        if (url.protocol !== "https:" || url.username || url.password) return null;
        if (url.origin === API_ORIGIN && IMAGE_PATH.test(url.pathname) && !url.search && !url.hash) {
            return `${SITE_ORIGIN}${IMAGE_PREFIX}${url.pathname}`;
        }
        return url.href;
    } catch {
        return null;
    }
}

function updateMetadata(response, project, authors) {
    const names = (Array.isArray(project.authors) ? project.authors : [])
        .map(id => authors.find(author => String(author.id) === String(id))?.name)
        .filter(name => typeof name === "string" && name.trim());
    const title = `${names.length ? `${names.join(", ")} - ` : ""}${project.title}`;
    const description = typeof project.metadata?.description === "string"
        ? project.metadata.description.replace(/\s+/g, " ").trim()
        : "";
    const image = imageUrl(project.metadata?.thumbnail);
    const canonical = new URL("/", SITE_ORIGIN);
    canonical.searchParams.set("project", String(project.id));

    const attributes = {
        'meta[property="og:title"]': title,
        'meta[name="twitter:title"]': title,
        'meta[property="og:url"]': canonical.href,
        'link[rel="canonical"]': canonical.href,
        ...(description ? {
            'meta[name="description"]': description,
            'meta[property="og:description"]': description,
            'meta[name="twitter:description"]': description
        } : {}),
        ...(image ? {
            'meta[property="og:image"]': image,
            'meta[property="og:image:alt"]': project.title,
            'meta[name="twitter:image"]': image
        } : {})
    };

    let rewriter = new HTMLRewriter().on("title", {
        element(element) { element.setInnerContent(title); }
    });
    for (const [selector, value] of Object.entries(attributes)) {
        rewriter = rewriter.on(selector, {
            element(element) { element.setAttribute(selector.startsWith("link") ? "href" : "content", value.replace(/&/g, "&amp;")); }
        });
    }
    return rewriter.transform(response);
}

function preventCaching(response) {
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "no-store");
    headers.delete("ETag");
    headers.delete("Last-Modified");
    headers.delete("Content-Length");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        const imagePath = url.pathname.startsWith(IMAGE_PREFIX) ? url.pathname.slice(IMAGE_PREFIX.length) : "";
        if (["GET", "HEAD"].includes(request.method) && IMAGE_PATH.test(imagePath)) {
            const image = await env.API.fetch(new Request(`${API_ORIGIN}${imagePath}`));
            if (request.method === "GET") return image;
            if (image.body) await image.body.cancel();
            return new Response(null, { status: image.status, statusText: image.statusText, headers: image.headers });
        }

        const selector = request.method === "GET" ? projectSelector(url) : null;
        if (!selector) return fetch(request);

        const headers = new Headers(request.headers);
        for (const name of ["If-None-Match", "If-Modified-Since", "If-Range", "Range"]) headers.delete(name);
        const origin = await fetch(new Request(request, { headers, redirect: "manual" }));
        if (origin.status !== 200 || !origin.headers.get("Content-Type")?.toLowerCase().includes("text/html")) return origin;

        try {
            const projects = await publicData(env.API, "/public/projects");
            const project = projects.find(item => projectMatches(item, selector));
            if (!project || typeof project.title !== "string" || !project.title.trim()) return preventCaching(origin);
            const authors = await publicData(env.API, "/public/authors");
            return preventCaching(updateMetadata(origin, project, authors));
        } catch (error) {
            console.error("Could not generate project sharing metadata:", error);
            return preventCaching(origin);
        }
    }
};
