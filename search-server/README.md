# eywa search server

Powers eywa.lol/search: [SearXNG](https://github.com/searxng/searxng) asks DuckDuckGo, Brave, Bing, Qwant,
Google and Wikipedia and returns the results as JSON; eywa.lol shows them in its own design.
Only eywa.lol can use it (header `X-Eywa-Key`).

Host settings:
- `SEARXNG_SECRET` any long random text
- `EYWA_SEARCH_KEY` another long random text, the same one goes into vercel as `EYWA_SEARCH_KEY`
- health check path: `/healthz`
