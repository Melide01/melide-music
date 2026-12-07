# Project sharing previews

The `share-preview` Worker adds the title, description and cover of published projects to Open Graph and Twitter metadata without changing the GitHub Pages hosting. It uses the public endpoints of the Cloudflare Worker named `api`; private projects are not included. Covers must be publicly accessible over HTTPS. Covers stored by the API pass through this Worker to support both GET and HEAD requests from sharing platforms.

Before deploying, verify that the `melide.music` and `www.melide.music` DNS records are proxied by Cloudflare, their GitHub Pages origin works, and the deployed API Worker is named `api` in the same account. From `worker\api`, where Wrangler is installed, deploy the separate Worker:

```powershell
npx.cmd wrangler deploy --config ..\..\share-preview\wrangler.jsonc
```

This installs the Cloudflare routes `melide.music/*` and `www.melide.music/*` in front of GitHub Pages. Check that they do not replace an existing Worker route. All requests to these domains count toward Worker usage; other pages and files are passed through to the origin.

Check the HTML of a link such as `https://www.melide.music/?project=<ID>` with `curl.exe -L` and platform preview tools. Platforms may cache an old preview. If the API fails, the Worker logs the error and serves the original page with generic metadata.

Local tests use Miniflare from `worker\api` dependencies. From the repository root, run:

```powershell
node --test share-preview\test.cjs
```