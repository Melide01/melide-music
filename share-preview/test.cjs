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
            if (new URL(request.url).pathname === "/style.css") {
                return new Response("body {}", { headers: { "content-type": "text/css" } });
            }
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
                if (path === "/public/authors") return Response.json([{ id: 1, name: "Artist" }]);
                if (path === "/public/project-images/156/12345678-1234-1234-1234-123456789abc.webp") {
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

test("API covers support GET and HEAD through the image proxy", async () => {
    const response = await mf.dispatchFetch("https://www.melide.music/?project=156");
    const body = await response.text();
    const path = "/_share-preview/public/project-images/156/12345678-1234-1234-1234-123456789abc.webp";
    assert.ok(body.includes(`content="https://www.melide.music${path}"`));
    for (const method of ["GET", "HEAD"]) {
        const image = await mf.dispatchFetch(`https://www.melide.music${path}`, { method });
        assert.equal(image.status, 200);
        assert.equal(image.headers.get("content-type"), "image/webp");
        assert.equal(await image.text(), method === "GET" ? "image" : "");
    }
});

test("private, missing and wrongly typed projects keep generic metadata", async () => {
    for (const query of ["project=155", "project=999", "track=154"]) {
        const response = await mf.dispatchFetch(`https://www.melide.music/?${query}`);
        assert.match(await response.text(), /property="og:title" content="Melide - Accueil"/);
        assert.equal(response.headers.get("cache-control"), "no-store");
    }
});

test("invalid image URLs retain the default image", async () => {
    const response = await mf.dispatchFetch("https://www.melide.music/?project=157");
    assert.match(await response.text(), /property="og:image" content="https:\/\/melide\.music\/assets\/mld_logo_all_white\.png"/);
});

test("other routes and assets pass through without API requests", async () => {
    apiCalls = [];
    for (const path of ["/?author=solo&project=154", "/?project=invalid", "/style.css"]) {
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
