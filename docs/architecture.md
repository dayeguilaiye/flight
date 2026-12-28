# Flight Architecture

## 1. Design goals

Flight is a collection of unrelated experiments and tools. The architecture optimizes for:

1. Adding a feature without touching unrelated features.
2. Keeping a feature usable without a backend when it does not need one.
3. Keeping the HTTP and persistence seams small enough to replace in tests.
4. Shipping one Go binary containing the compiled frontend.
5. Keeping every application-owned writable file under one mountable data root.

The repository is intentionally a modular monolith, not a microservice system. A feature is a vertical slice; `shared` and `platform` are supporting modules, not dumping grounds.

Frontend visual decisions live in `docs/conventions/frontend/visual-design.md` and `docs/conventions/frontend/surface-modes.md`. A feature may choose a mode and local accent, but it must inherit the project tokens and accessibility rules.

## 2. Repository layout

```text
.
├── cmd/flight/                 # composition root; wires config, routes and server
├── internal/
│   ├── app/                    # application lifecycle and dependency wiring
│   ├── config/                 # environment/config decoding
│   ├── httpapi/                # transport concerns: middleware, response, routing
│   ├── platform/               # replaceable technical adapters (clock, logging, database, storage)
│   │   ├── database/           # one shared SQLite instance and migration coordinator
│   │   ├── auth/               # instance owner session primitives
│   │   ├── egress/             # outbound URL safety policies
│   │   └── secrets/            # authenticated encryption primitives
│   ├── features/               # independent backend vertical slices
│   │   └── <feature>/          # handler, service, domain, repository as needed
│   └── web/                    # Go embed adapter and generated static assets
├── web/                        # optional public/static metadata, not feature logic
├── frontend/
│   ├── src/app/                # router, shell, feature registry, app providers
│   ├── src/features/<feature>/ # page, UI, state, API and domain for one feature
│   ├── src/shared/             # stable cross-feature UI and utilities
│   └── public/                 # files copied as-is by Vite
├── scripts/                    # repeatable dev/build/check entry points
├── data/                        # runtime writable root; ignored by Git and mountable as one volume
├── docs/                       # human-facing architecture and decisions
├── PRODUCT.md                  # product facts used by design and planning tools
├── go.mod
└── pnpm-workspace.yaml         # only if more frontend packages are added later
```

`internal/` is the default for Go code. Do not create `pkg/` until another repository must import that code. Generated frontend output is not hand-edited and should be ignored by Git except for a small placeholder required by `go:embed`.

`data/` is not source code. It is the default local runtime data root and must contain every application-owned writable artifact:

```text
data/
├── flight.sqlite3              # SQLite database when any feature needs persistence
├── uploads/                    # optional user/imported files
├── exports/                    # optional generated files
└── <feature>/                  # optional feature-specific durable state
```

The root is configurable with `FLIGHT_DATA_DIR` (default `./data` locally; production can use `/var/lib/flight`). The application creates required subdirectories at startup and fails fast if the root is not writable. Docker and Kubernetes should mount one volume at the configured root rather than mounting individual files. Application code must not write durable state beside the binary, in the repository, or in unrelated absolute paths.

## 3. Feature vertical slices

Use a stable kebab-case feature slug in URLs and a lower-case Go/TypeScript identifier in code. A feature owns its UI, domain rules, API client and tests:

```text
frontend/src/features/salary/
├── pages/SalaryPage.tsx
├── components/SalaryForm.tsx
├── domain/calculateSalary.ts
├── api/client.ts              # only when a backend is needed
├── hooks/useSalary.ts         # only when stateful reuse exists
├── types.ts
└── __tests__/

internal/features/salary/
├── handler.go                 # HTTP adapter; absent for frontend-only features
├── service.go                 # use-case orchestration
├── domain.go                  # pure rules and domain types
├── repository.go              # interface, only when persistence/external I/O exists
├── sqlite_repository.go       # concrete adapter, only when needed
└── *_test.go
```

Start with the smallest shape. Do not add a repository, global store, service layer or generic helper merely because the directory template contains one. A module earns a seam when a second adapter, a test double, or a real variation exists.

## 4. Dependency direction

```text
HTTP handler → feature service/use case → feature domain
                               └──────→ feature adapter (repository/gateway)
frontend page → feature UI/domain → feature API client
feature repository → shared platform database instance
```

Feature code may depend on `httpapi`, `platform` or `shared` interfaces, but one feature must not import another feature's implementation. Cross-feature communication goes through a deliberately small app-level interface or a URL/API contract. Keep transport DTOs at the transport seam; do not expose database rows to React.

## 5. Frontend/backend boundary

- Browser API paths are `/api/v1/<feature>/<resource>`.
- JSON uses camelCase; dates and times use RFC 3339 strings; money is represented as integer minor units plus an explicit currency when precision matters.
- Successful mutations return the resource or a documented result, never an unstructured message.
- Errors use `{ "error": { "code": "stable_code", "message": "safe English diagnostic", "field": "optionalField", "params": {}, "requestId": "optional-id" } }`; SSE error events carry the same object. Browser clients translate the stable code instead of rendering backend prose.
- Validate external input once at the boundary, then pass typed values inward. Frontend validation improves UX; Go validation remains authoritative.

For a small feature, define the request/response types next to the feature API client and Go handler. Introduce OpenAPI or generated clients only when multiple consumers or contract drift justify the cost.

### MCP endpoints for AI agents

A feature may also serve its data to AI agents (Claude, ChatGPT) as a remote MCP server at `/api/v1/<feature>/mcp`. Stardew is the first: `internal/features/stardew/mcp*.go` is a second adapter over the same `Service` the browser API uses, so the rules and limits are shared.

- The endpoint is stateless streamable HTTP with plain JSON responses: a release restarts the process, and nothing here needs server-sent events.
- It is opened by `FLIGHT_MCP_TOKEN`, sent as `Authorization: Bearer <token>` or `X-API-Key`, never by the owner session, and it is off (404) while the token is unset. The token reaches one feature's tools only, so losing it does not expose the rest of the instance.
- Tool names and parameters are English `snake_case`; descriptions and results are written for a model in the language of the data. A tool takes a list where a person would name several things at once, so one approval in the agent covers them.
- Reference data a tool needs but the frontend owns is mirrored into the feature package and compared by a test (`bundles.json` for Stardew), rather than imported across the frontend/backend boundary.

## 6. Persistence and SQLite

SQLite is the default and only supported database for the initial project. The platform/application composition layer opens one shared Go `*sql.DB` instance at `<FLIGHT_DATA_DIR>/flight.sqlite3` and injects it into feature-owned repositories. Features own their tables and SQL, but never open or close their own SQLite connection. Migration SQL remains source code under the owning feature's `migrations/` directory and is applied by one application-level coordinator.

Each feature may add a subdirectory under the data root for files that belong to it. The feature must document its path, creation policy and cleanup/backup semantics. A feature must not create a second data root. Schema migrations are applied explicitly during startup or an administrative command, and the process must report a clear error when the volume is unavailable.

## 7. Build and embed flow

The canonical release flow is:

```text
pnpm --dir frontend build
        ↓
frontend/dist (generated)
        ↓ copied/targeted into internal/web/dist
go build ./cmd/flight
        ↓
single binary serving embedded assets + /api/v1/*
```

The Go server serves the embedded `index.html` for known frontend routes and static assets directly; `/api/` is reserved for backend endpoints. A missing frontend build must fail the release build rather than silently shipping an empty shell.

## 8. What is deliberately deferred

- No global state library until two features need shared client state.
- No database tables until a feature has a persistence requirement; the SQLite file location is fixed by the data-root contract above.
- No ORM; use `database/sql` behind a feature-owned repository interface.
- No cross-feature design system beyond small, accessible primitives in `frontend/src/shared/ui`.
- No public Go packages or microservices.
