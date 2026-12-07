# Sharing previews

The `share-preview` Worker adds Open Graph and Twitter metadata for public projects, author profiles, articles, merchandise and Markdown pages without changing the GitHub Pages hosting. Article and merchandise listings also have their own titles. The Worker uses the public endpoints of the Cloudflare Worker named `api`; drafts and inactive products are not included. The private author space is not rewritten.

Previews use the project cover, profile picture, article banner or merchandise thumbnail when available. Without one, they use `assets/head_1_share.jpg`, an optimized copy of `assets/head_1.png`. The same fallback is in the static page metadata. Images must be publicly accessible over HTTPS. Images stored by the API pass through this Worker to support both GET and HEAD requests from sharing platforms.

Markdown page identifiers follow the same allowlist and filename rules as `js/Pages.js`; update both if those rules change. Page titles come from the first Markdown heading. The Worker reads the page from GitHub Pages, without forwarding visitor credentials.

Before deploying, verify that the `melide.music` and `www.melide.music` DNS records are proxied by Cloudflare, their GitHub Pages origin works, and the deployed API Worker is named `api` in the same account. From `worker\api`, where Wrangler is installed, deploy the separate Worker:

```powershell
npx.cmd wrangler deploy --config ..\..\share-preview\wrangler.jsonc
```

This installs the Cloudflare routes `melide.music/*` and `www.melide.music/*` in front of GitHub Pages. Check that they do not replace an existing Worker route. All requests to these domains count toward Worker usage; other pages and files are passed through to the origin.

Publish the static site changes, including `assets/head_1_share.jpg`, before deploying the Worker. Check the HTML of links such as `https://www.melide.music/?project=<ID>`, `?author=<SLUG>`, `?article=<SLUG>`, `?merch=<ID>` and `?page=legal_mentions` with `curl.exe -L` and platform preview tools. Platforms may cache an old preview. If the API or page fetch fails, the Worker logs the error and serves the original page with generic metadata.

Local tests use Miniflare from `worker\api` dependencies. From the repository root, run:

```powershell
node --test share-preview\test.cjs
```