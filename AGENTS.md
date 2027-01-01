# TrackMyExpense project instructions

These instructions apply throughout this private npm workspace. Read the current request and [README.md](README.md) before making changes.

## Scope

The application includes local imports, analysis, classifications, reports, settings, macOS launchers and an optional Chrome companion. Preserve the three live health checks and /status. Consult the six design references before changing the visual system. Keep installation of the unpacked extension under user control.

### Confirmed product requirements

- Provide private, local-first personal expense tracking on a MacBook Air M4 with 16 GB of unified memory.
- Preserve local file imports and user-initiated Zepto scans in the paired companion. Keep website reads limited to visible order fields for local preview. Document merchant restrictions and require review before saving. Read docs/import-strategy.md before adding a merchant. Include historical orders from **1 December 2026** onward. Never add manual expense entry.
- Isolate merchant-specific extraction from shared contracts, storage and analysis. Future merchants should reuse the same core services.
- Track individual products, multiple shipments, cancellations, partial deliveries, refunds and product-level price history.
- Use local AI for automatic categorisation and grouping product families across brands.
- Support category spending, interactive analytics dashboards, PDF reports, and local database backup and restoration.

## Privacy and access

- Keep financial data, backups, generated reports and inference on the user's machine. Never use external AI services, hosted databases, analytics or telemetry.
- Never store Zepto passwords, OTPs, session cookies or authentication tokens. Do not copy them into logs, the database, source, documentation or debugging output.
- Use loopback only. Keep Vite on port 3000, Express on 3001 and Ollama on 11434 by default. Use the Vite `/api` proxy and limit CORS to the configured local frontend. Never bind development servers to all network interfaces.
- Log only safe request metadata. Do not log raw URLs, query strings, bodies, headers, personal data or database query results. Return structured errors without stack traces or secrets.
- Keep the model check lightweight. List local tags, match `qwen3:4b` exactly and report unknown availability if Ollama is offline. Do not pull, warm or run the model for health checks.
- Minimise extension permissions. Scope the pairing script to the exact workspace origin. Limit on-demand merchant reads to Zepto order pages in the paired window. Never bypass access controls or rate limits. Preserve Origin, Host, content-type and custom header checks.
- Keep this a local Git repository on `main`. Do not create a remote repository, push code or publish artifacts without explicit authorisation.

## Stack and boundaries

| Workspace    | Use                                                                                                                                                                        |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/`  | React, strict TypeScript, Vite, Tailwind CSS, shadcn/ui with CSS variables, Lucide React, React Router, TanStack Query and Recharts. Use `@/` for frontend source imports. |
| `backend/`   | Node.js 24, Express, strict TypeScript, Zod, Prisma ORM and SQLite. Keep database access and Ollama calls here.                                                            |
| `shared/`    | Portable TypeScript types, API contracts, constants and future merchant-independent models. Keep this package free of server, DOM and merchant dependencies.               |
| `extension/` | TypeScript and Chrome Manifest V3. Keep artifacts in `extension/dist/`.                                                                                                    |
| Reports      | Use Puppeteer for local PDF generation when requested.                                                                                                                     |

## Persistence rules

- Read [database design](docs/database-design.md) and [import strategy](docs/import-strategy.md) before changing the schema or import services. Reuse the existing Prisma 7 client, better-sqlite3 adapter and SQLite file. Preserve the metadata table, migration history, restrictive foreign keys, SQL checks and classification triggers.
- Keep Zod wire contracts merchant-independent in shared. Use the transactional repository in backend/src/persistence for future order imports. Preserve stable identities, historical line snapshots, confirmed evidence and manual corrections. Never delete absent records from a sync fragment.
- Use [integer paise](docs/expense-accounting.md) as bigint internally and decimal integer strings in JSON. Keep missing amounts null. Separate listed, delivered and paid amounts. Never infer payment from an order, refund completion from time or a return from a refund.
- Follow [quantity normalisation](docs/quantity-normalisation.md). Preserve raw labels and use exact scaled canonical units. Separate pack quantity from purchased packs and keep incompatible dimensions apart.
- Store classification history with one current assignment. Manual overrides take precedence. Keep sync error summaries sanitised. Seed only missing reference rows and preserve user edits.
- Keep OCR, AI and PDFs local. Preserve one-at-a-time inference and use screened product labels only. Treat merchant fields and model outputs as untrusted. Keep deterministic calculations separate. Exclude email integration, budget management, health judgements and manual expense entry. Do not commit or push unless explicitly asked.

## Development conventions

- Use npm 11 workspaces and a single root `package-lock.json`. Run commands from the project root. Add dependencies to the owning workspace with `npm install -w <workspace> <package>`.
- Use stable, compatible packages. Keep Prisma CLI, client and adapter versions aligned. Revisit root dependency overrides and install-script approvals when updating packages.
- Keep strict TypeScript, ESM, small modules, shared response contracts and explicit validation at input boundaries. Prefer simple implementations. Avoid speculative abstractions.
- Use ESLint and Prettier with the project configuration. Do not add automated tests, testing frameworks or mock transactions.
- Keep local configuration in ignored workspace `.env` files. Update the corresponding `.env.example` files with safe defaults. Never expose secrets through frontend variables.
- Keep migration SQL and the migration lock under version control. Never edit an already-applied migration. Avoid destructive database resets. Leave the generated client, SQLite files and sidecars, logs, backups, reports, dependency folders and build outputs out of Git.
- On a fresh checkout, run `npm ci`, `npm run db:generate`, `npm run db:migrate` and `npm run db:seed`. Use `npm run dev` for development. Keep the README up to date when commands or ports change.
- Before handing off changes, run `npm run format:check`, `npm run lint`, `npm run typecheck` and `npm run build`. Manually verify the affected local behaviour without using real purchase data. Report what was checked and any remaining issues.
