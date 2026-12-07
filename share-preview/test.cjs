const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { Miniflare, convertV4MiniflareOptions } = require("../worker/api/node_modules/miniflare");

const html = readFileSync(join(__dirname, "..", "index.html"), "utf8");
let apiFailure = false;
let apiCalls = [];
let originHeaders;
let mf;

before(() => {
    mf = new Miniflare(convertV4MiniflareOptions({
        modules: true,
        scriptPath: join(__dirname, "worker.mjs"),
        compatibilityDate: "2026-09-07",
        outboundService: async request => {
            originHeaders = request.headers;
            const path = new URL(request.url).pathname;
            if (path === "/style.css") {
                return new Response("body {}", { headers: { "content-type": "text/css" } });
            }
            if (path === "/legal/mentions-legales.md") return new Response("# Mentions légales\n\nTexte");
            if (path.startsWith("/page/")) return new Response("Not found", { status: 404 });
            return new Response(html, {
                headers: { "content-type": "text/html; charset=utf-8", etag: '"original"', "cache-control": "max-age=600" }
            });
        },
        serviceBindings: {
            API: async request => {
                const path = new URL(request.url).pathname;
                apiCalls.push(path);
                if (apiFailure) return new Response("Unavailable", { status: 503 });
                if (path === "/public/projects") return Response.json([
                    { id: 154, type: "book", state: "published", title: 'Book & "Title"', authors: [1], metadata: { description: "A long\nsummary", thumbnail: "/cover.webp" } },
                    { id: 155, type: "track", state: "draft", title: "Private", authors: [], metadata: {} },
                    { id: 156, type: "book", state: "published", title: "Cover", authors: [], metadata: { thumbnail: "https://api.melide.music/public/project-images/156/12345678-1234-1234-1234-123456789abc.webp" } },
                    { id: 157, type: "book", state: "published", title: "No image", authors: [], metadata: { thumbnail: "javascript:alert(1)" } }
                ]);
                if (path === "/public/authors") return Response.json([
                    { id: 1, name: "Artist", slug: "artist", thumbnail: "https://api.melide.music/public/author-images/1/12345678-1234-4234-8234-123456789abc.png" },
                    { id: 2, name: "No photo", slug: "no_photo", thumbnail: null }
                ]);
                if (path === "/public/news/my-article") return Response.json({
                    title: "Article & more", slug: "my-article", state: "published", summary: "Article summary",
                    banner_url: "https://api.melide.music/public/article-images/2/12345678-1234-1234-1234-123456789abc.webp"
                });
                if (path === "/public/news/draft") return Response.json({ title: "Private article", slug: "draft", state: "draft" });
                if (path === "/public/merch") return Response.json([
                    { id: 3, title: "A shirt", active: true, description: "A description", thumbnail: "https://example.com/shirt.png" },
                    { id: 4, title: "Private shirt", active: false }
                ]);
                if ([
                    "/public/project-images/156/12345678-1234-1234-1234-123456789abc.webp",
                    "/public/article-images/2/12345678-1234-1234-1234-123456789abc.webp",
                    "/public/author-images/1/12345678-1234-4234-8234-123456789abc.png"
                ].includes(path)) {
                    return new Response("image", { headers: { "content-type": "image/webp", "cache-control": "public, max-age=31536000, immutable" } });
                }
                return new Response("Not found", { status: 404 });
            }
        }
    }));
});

after(async () => { await mf.dispose(); });

test("project HTML includes escaped, project-specific sharing metadata", async () => {
    apiCalls = [];
    const response = await mf.dispatchFetch("https://www.melide.music/?project=154&type=books&from=search", {
        headers: { "If-None-Match": '"original"', Range: "bytes=0-99" }
    });
    const body = await response.text();
    assert.equal(response.status, 200);
    assert.equal(originHeaders.get("if-none-match"), null);
    assert.equal(originHeaders.get("range"), null);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("etag"), null);
    assert.match(body, /<title>Artist - Book &amp; "Title"<\/title>/);
    assert.match(body, /property="og:title" content="Artist - Book &amp; &quot;Title&quot;"/);
    assert.match(body, /property="og:image" content="https:\/\/www\.melide\.music\/cover\.webp"/);
    assert.match(body, /name="twitter:image" content="https:\/\/www\.melide\.music\/cover\.webp"/);
    assert.match(body, /property="og:description" content="A long summary"/);
    assert.match(body, /property="og:url" content="https:\/\/www\.melide\.music\/\?project=154"/);
    assert.deepEqual(apiCalls, ["/public/projects", "/public/authors"]);
});

test("API images support GET and HEAD through the image proxy", async () => {
    for (const [query, imagePath] of [
        ["project=156", "/public/project-images/156/12345678-1234-1234-1234-123456789abc.webp"],
        ["article=my-article", "/public/article-images/2/12345678-1234-1234-1234-123456789abc.webp"],
        ["author=artist", "/public/author-images/1/12345678-1234-4234-8234-123456789abc.png"]
    ]) {
        const response = await mf.dispatchFetch(`https://www.melide.music/?${query}`);
        const path = `/_share-preview${imagePath}`;
        assert.ok((await response.text()).includes(`content="https://www.melide.music${path}"`));
        for (const method of ["GET", "HEAD"]) {
            const image = await mf.dispatchFetch(`https://www.melide.music${path}`, { method });
            assert.equal(image.status, 200);
            assert.equal(await image.text(), method === "GET" ? "image" : "");
        }
    }
});

test("private, missing and wrongly typed projects keep generic metadata", async () => {
    for (const query of ["project=155", "project=999", "track=154"]) {
        const response = await mf.dispatchFetch(`https://www.melide.music/?${query}`);
        assert.match(await response.text(), /property="og:title" content="Melide - Accueil"/);
        assert.equal(response.headers.get("cache-control"), "no-store");
    }
});

test("articles, authors and active merchandise use their public metadata", async () => {
    for (const [query, title, canonical] of [
        ["author=1", "Melide - Artist", "author=artist"],
        ["author=artist", "Melide - Artist", "author=artist"],
        ["article=my-article", "Melide - Article &amp; more", "article=my-article"],
        ["merch=3", "Melide - A shirt", "merch=3"]
    ]) {
        const response = await mf.dispatchFetch(`https://www.melide.music/?${query}`);
        const body = await response.text();
        assert.ok(body.includes(`property="og:title" content="${title}"`));
        assert.ok(body.includes(`property="og:url" content="https://www.melide.music/?${canonical}"`));
        assert.equal(response.headers.get("cache-control"), "no-store");
    }
    const body = await (await mf.dispatchFetch("https://www.melide.music/?merch=3")).text();
    assert.ok(body.includes('property="og:description" content="A description"'));
    assert.ok(body.includes('property="og:image" content="https://example.com/shirt.png"'));
});

test("pages use their markdown heading and route precedence", async () => {
    const response = await mf.dispatchFetch("https://www.melide.music/?page=legal%2Fmentions-legales.md&project=154");
    const body = await response.text();
    assert.ok(body.includes('property="og:title" content="Melide - Mentions légales"'));
    assert.ok(body.includes('property="og:url" content="https://www.melide.music/?page=legal%2Fmentions-legales.md"'));
    assert.ok(body.includes('property="og:image" content="https://www.melide.music/assets/head_1_share.jpg"'));
    assert.ok((await (await mf.dispatchFetch("https://www.melide.music/?page=legal_mentions")).text()).includes('content="Melide - Mentions légales"'));
});

test("public article and merchandise listings have their own previews", async () => {
    apiCalls = [];
    for (const [query, title] of [["article=", "Melide - Articles"], ["merch=", "Melide - Boutique"]]) {
        const body = await (await mf.dispatchFetch(`https://www.melide.music/?${query}`)).text();
        assert.ok(body.includes(`property="og:title" content="${title}"`));
        assert.ok(body.includes('property="og:image" content="https://www.melide.music/assets/head_1_share.jpg"'));
    }
    assert.deepEqual(apiCalls, []);
});

test("missing and invalid images use the shared default", async () => {
    for (const query of ["project=157", "author=no_photo", "page=legal_mentions"]) {
        const response = await mf.dispatchFetch(`https://www.melide.music/?${query}`);
        const body = await response.text();
        assert.ok(body.includes('property="og:image" content="https://www.melide.music/assets/head_1_share.jpg"'));
        assert.ok(body.includes('name="twitter:image" content="https://www.melide.music/assets/head_1_share.jpg"'));
    }
});

test("missing, private and unsafe routes do not reveal content", async () => {
    for (const query of ["article=draft", "article=missing", "merch=4", "merch=999", "author=missing", "page=missing.md", "page=..%2Flegal%2Fmentions-legales.md"]) {
        const response = await mf.dispatchFetch(`https://www.melide.music/?${query}`);
        assert.ok((await response.text()).includes('property="og:title" content="Melide - Accueil"'));
    }
});

test("other routes and assets pass through without API requests", async () => {
    apiCalls = [];
    for (const path of ["/?author=&project=154", "/?article_edit=2&project=154", "/?project=invalid", "/style.css"]) {
        const response = await mf.dispatchFetch(`https://www.melide.music${path}`);
        assert.equal(response.headers.get("cache-control"), path === "/style.css" ? null : "max-age=600");
        await response.text();
    }
    assert.deepEqual(apiCalls, []);
});

test("API failures return the original page without caching", async () => {
    apiFailure = true;
    try {
        const response = await mf.dispatchFetch("https://www.melide.music/?project=154");
        assert.match(await response.text(), /property="og:title" content="Melide - Accueil"/);
        assert.equal(response.headers.get("cache-control"), "no-store");
    } finally {
        apiFailure = false;
    }
});
