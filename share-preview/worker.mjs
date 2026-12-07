const API_ORIGIN = "https://api.melide.music";
const SITE_ORIGIN = "https://www.melide.music";
const IMAGE_PATH = /^\/public\/(?:(?:project|article|merch)-images\/\d+\/[0-9a-f-]{36}\.webp|author-images\/\d+\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.png)$/;
const IMAGE_PREFIX = "/_share-preview";
const DEFAULT_IMAGE = `${SITE_ORIGIN}/assets/head_1_share.jpg`;
const PAGE_SOURCES = new Map([
    ["legal/mentions-legales.md", "/legal/mentions-legales.md"],
    ["mentions-legales.md", "/legal/mentions-legales.md"],
    ["legal_mentions", "/legal/mentions-legales.md"],
    ["legal/politique-protection-donnees.md", "/legal/politique-protection-donnees.md"],
    ["politique-protection-donnees.md", "/legal/politique-protection-donnees.md"],
    ["data_protection_policy", "/legal/politique-protection-donnees.md"],
    ["rgpd", "/legal/politique-protection-donnees.md"],
    ["legal/condition-d-utilisation.md", "/legal/condition-d-utilisation.md"],
    ["condition-d-utilisation.md", "/legal/condition-d-utilisation.md"],
    ["terms", "/legal/condition-d-utilisation.md"]
]);

function routeSelector(url) {
    if (url.pathname !== "/" && url.pathname !== "/index.html") return null;
    const params = url.searchParams;
    if (params.has("page")) return params.get("page") ? { kind: "page", id: params.get("page").trim() } : null;
    if (params.has("article_edit")) return null;
    if (params.has("article")) {
        const slug = params.get("article");
        if (!slug) return { kind: "article", id: "" };
        return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ? { kind: "article", id: slug } : null;
    }
    if (["news", "order_success", "order"].some(name => params.has(name))) return null;
    if (params.has("author")) return params.get("author") ? { kind: "author", id: params.get("author") } : null;
    if (["orders", "cart", "order_cancel"].some(name => params.has(name))) return null;
    if (params.has("merch")) {
        const id = params.get("merch");
        if (!id) return { kind: "merch", id: "" };
        return /^\d+$/.test(id) ? { kind: "merch", id } : null;
    }
    for (const [name, type] of [["project", null], ["book", "book"], ["track", "track"], ["game", "game"]]) {
        if (!params.has(name)) continue;
        const id = params.get(name);
        return /^\d+$/.test(id) ? { kind: "project", id, type } : null;
    }
    return null;
}

function projectMatches(project, selector) {
    if (String(project.id) !== selector.id || project.state !== "published") return false;
    const type = String(project.type || "").toLowerCase();
    return !selector.type || (selector.type === "game" ? ["game", "videogame", "video_game"].includes(type) : type === selector.type);
}

async function publicData(api, path, list = true) {
    const response = await api.fetch(new Request(`${API_ORIGIN}${path}`));
    if (response.status === 404 && !list) return null;
    if (!response.ok) throw new Error(`Public API ${path} returned ${response.status}`);
    const data = await response.json();
    if (list ? !Array.isArray(data) : !data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error(`Public API ${path} returned invalid data`);
    }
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

async function pagePreview(requestUrl, id) {
    let source = PAGE_SOURCES.get(id);
    if (!source) {
        const filename = id.startsWith("page/") ? id.slice(5) : id;
        if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*\.md$/.test(filename)) return null;
        source = `/page/${encodeURIComponent(filename)}`;
    }
    const response = await fetch(new Request(new URL(source, requestUrl), { redirect: "manual" }));
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Page ${source} returned ${response.status}`);
    const markdown = await response.text();
    const heading = markdown.match(/^\s*#{1,6}\s+(.+?)\s*#*\s*$/m);
    const fallback = id.split("/").pop().replace(/\.md$/i, "").replace(/[-_]+/g, " ").trim();
    return { title: `Melide - ${heading?.[1] || fallback || "Page"}`, id, kind: "page" };
}

async function findPreview(selector, env, requestUrl) {
    const { kind, id } = selector;
    if (kind === "page") return pagePreview(requestUrl, id);
    if (!id && kind === "article") return { kind, id, title: "Melide - Articles" };
    if (!id && kind === "merch") return { kind, id, title: "Melide - Boutique" };
    if (kind === "article") {
        const article = await publicData(env.API, `/public/news/${encodeURIComponent(id)}`, false);
        if (!article || article.state !== "published" || article.slug !== id || typeof article.title !== "string" || !article.title.trim()) return null;
        return { kind, id, title: `Melide - ${article.title}`, description: article.summary, image: article.banner_url, imageAlt: article.title };
    }
    if (kind === "author") {
        const authors = await publicData(env.API, "/public/authors");
        const author = authors.find(item => String(item.id) === id || item.slug === id);
        if (!author || typeof author.name !== "string" || !author.name.trim()) return null;
        return { kind, id: author.slug || String(author.id), title: `Melide - ${author.name}`, image: author.thumbnail, imageAlt: author.name };
    }
    if (kind === "merch") {
        const products = await publicData(env.API, "/public/merch");
        const product = products.find(item => String(item.id) === id && item.active);
        if (!product || typeof product.title !== "string" || !product.title.trim()) return null;
        return { kind, id: String(product.id), title: `Melide - ${product.title}`, description: product.description, image: product.thumbnail, imageAlt: product.title };
    }
    const projects = await publicData(env.API, "/public/projects");
    const project = projects.find(item => projectMatches(item, selector));
    if (!project || typeof project.title !== "string" || !project.title.trim()) return null;
    const authors = await publicData(env.API, "/public/authors");
    const names = (Array.isArray(project.authors) ? project.authors : [])
        .map(authorId => authors.find(author => String(author.id) === String(authorId))?.name)
        .filter(name => typeof name === "string" && name.trim());
    return {
        kind: "project",
        id: String(project.id),
        title: `${names.length ? `${names.join(", ")} - ` : ""}${project.title}`,
        description: project.metadata?.description,
        image: project.metadata?.thumbnail,
        imageAlt: project.title
    };
}

function updateMetadata(response, preview) {
    const { title } = preview;
    const description = typeof preview.description === "string" ? preview.description.replace(/\s+/g, " ").trim() : "";
    const image = imageUrl(preview.image) || DEFAULT_IMAGE;
    const canonical = new URL("/", SITE_ORIGIN);
    canonical.searchParams.set(preview.kind, preview.id);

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
        'meta[property="og:image"]': image,
        'meta[property="og:image:alt"]': image === DEFAULT_IMAGE ? "Melide" : preview.imageAlt || title,
        'meta[name="twitter:image"]': image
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

        const selector = request.method === "GET" ? routeSelector(url) : null;
        if (!selector) return fetch(request);

        const headers = new Headers(request.headers);
        for (const name of ["If-None-Match", "If-Modified-Since", "If-Range", "Range"]) headers.delete(name);
        const origin = await fetch(new Request(request, { headers, redirect: "manual" }));
        if (origin.status !== 200 || !origin.headers.get("Content-Type")?.toLowerCase().includes("text/html")) return origin;

        try {
            const preview = await findPreview(selector, env, request.url);
            return preventCaching(preview ? updateMetadata(origin, preview) : origin);
        } catch (error) {
            console.error("Could not generate sharing metadata:", error);
            return preventCaching(origin);
        }
    }
};
