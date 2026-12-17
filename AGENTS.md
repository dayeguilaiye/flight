# Flight

A personal site of independent tools and experiments: a React frontend embedded in one Go binary, with SQLite for the features that store data.

- [PRODUCT.md](PRODUCT.md) — what the product is and what each page does. Update it when a feature is added or changes.
- [docs/architecture.md](docs/architecture.md) — layout, API boundaries and the build.
- [DESIGN.md](DESIGN.md) — the implemented visual tokens and named design rules.
- [docs/conventions/](docs/conventions/) — coding conventions for `backend/` and `frontend/`. Read the files for the layer you are about to change.
- [docs/deployment.md](docs/deployment.md) — deployment, backups and rollback.

A feature is a vertical slice: `internal/features/<feature>` and `frontend/src/features/<feature>`. Features do not import each other.

This is a personal project with one author. Commit straight to `main`: no feature branches and no pull or merge requests, even where a general rule says to branch first. Pushing `main` deploys to production (see [docs/deployment.md](docs/deployment.md)), so commit and push only when asked.

Before calling a change done:

```bash
gofmt -l . && go vet ./... && go test ./...
go run github.com/golangci/golangci-lint/v2/cmd/golangci-lint@v2.15.0 run ./...
pnpm --dir frontend lint && pnpm --dir frontend typecheck && pnpm --dir frontend test
```

Do not build or run the Docker image to verify a change locally; the release workflow builds it.
