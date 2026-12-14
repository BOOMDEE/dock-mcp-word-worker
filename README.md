# Dock MCP Word Parser Worker

Private service-binding Worker for `.docx, .docm` parsing. The main Dock MCP Worker handles paths, quotas, and public-file retrieval, then sends the bounded binary input here.

- Input limit: 8 MiB.
- Expanded-data limit: 500 MiB.
- Returned text: up to 128 KiB.
- No `workers.dev` route or public parsing endpoint; the main Worker calls `/parse` through a Service Binding.
- This split keeps the service modular; Cloudflare combines parent/child CPU for the request, so it does not multiply CPU allowance.

Run `npm test` for the Worker boundary tests. Main project: https://github.com/BOOMDEE/Dock.
