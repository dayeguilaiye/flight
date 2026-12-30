package app

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/ziyuanhe/flight/internal/config"
	"github.com/ziyuanhe/flight/internal/features/fitness"
	llm "github.com/ziyuanhe/flight/internal/features/llm_api_tester"
	"github.com/ziyuanhe/flight/internal/features/llm_api_tester/protocol"
	"github.com/ziyuanhe/flight/internal/features/stardew"
	"github.com/ziyuanhe/flight/internal/features/trips"
	"github.com/ziyuanhe/flight/internal/httpapi"
	"github.com/ziyuanhe/flight/internal/platform/auth"
	"github.com/ziyuanhe/flight/internal/platform/database"
	"github.com/ziyuanhe/flight/internal/platform/secrets"
	"github.com/ziyuanhe/flight/internal/web"
)

// App owns process-level dependencies and lifecycle. Features are wired here,
// rather than constructing their own database or HTTP servers.
type App struct {
	config config.Config
	db     *database.DB
	server *http.Server
}

// New opens shared infrastructure and wires the initial HTTP surface.
func New(ctx context.Context, cfg config.Config, logger *slog.Logger) (*App, error) {
	db, err := database.Open(ctx, cfg.DataDir)
	if err != nil {
		return nil, err
	}
	migrations := append(llm.Migrations(), fitness.Migrations()...)
	migrations = append(migrations, stardew.Migrations()...)
	migrations = append(migrations, trips.Migrations()...)
	if err := database.ApplyMigrations(ctx, db, migrations); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("apply migrations: %w", err)
	}
	box, err := secrets.NewBox(cfg.MasterKey)
	if err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("initialize secret storage: %w", err)
	}
	ownerAuth := auth.NewSessionManager(cfg.AdminPassword, cfg.MasterKey)
	featureRepository := llm.NewSQLiteRepository(db)
	featureService := llm.NewService(featureRepository, box)
	featureService.SetAdapters(protocol.NewRegistry())
	featureHandler := llm.NewHandler(featureService, ownerAuth)
	runHandler := llm.NewRunHandler(featureService, ownerAuth)
	fitnessHandler := fitness.NewHandler(fitness.NewService(fitness.NewSQLiteRepository(db)), ownerAuth)
	stardewService := stardew.NewService(stardew.NewSQLiteRepository(db))
	stardewHandler := stardew.NewHandler(stardewService, ownerAuth)
	stardewMCPHandler, err := stardew.NewMCPHandler(stardewService, auth.NewAccessToken(cfg.MCPToken))
	if err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("initialize stardew mcp: %w", err)
	}
	tripsHandler := trips.NewHandler(trips.NewSQLiteRepository(db), ownerAuth)
	authHandler := auth.NewHandler(ownerAuth)
	if cfg.SecureCookies {
		authHandler.RequireSecureCookies()
	}
	apiMux := http.NewServeMux()
	apiMux.Handle("/api/v1/auth/", authHandler)
	apiMux.Handle("/api/v1/llm-api-tester/test-runs", runHandler)
	apiMux.Handle("/api/v1/llm-api-tester/", featureHandler)
	apiMux.Handle("/api/v1/fitness/", fitnessHandler)
	apiMux.Handle("/api/v1/stardew/", stardewHandler)
	apiMux.Handle("/api/v1/stardew/mcp", stardewMCPHandler)
	apiMux.Handle("/api/v1/trips/", tripsHandler)

	if logger == nil {
		logger = slog.Default()
	}
	handler := httpapi.NewServer(apiMux, web.Handler())
	return &App{
		config: cfg,
		db:     db,
		server: &http.Server{Addr: cfg.HTTPListenAddr, Handler: handler, ErrorLog: slog.NewLogLogger(logger.Handler(), slog.LevelError)},
	}, nil
}

// Run serves HTTP until the server returns or the context is cancelled.
func (a *App) Run(ctx context.Context) error {
	serverErr := make(chan error, 1)
	go func() { serverErr <- a.server.ListenAndServe() }()

	select {
	case err := <-serverErr:
		if err == http.ErrServerClosed {
			return nil
		}
		return err
	case <-ctx.Done():
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := a.server.Shutdown(shutdownCtx); err != nil {
			return fmt.Errorf("shutdown http server: %w", err)
		}
		return nil
	}
}

// Close releases application resources. It is safe to call after a failed run.
func (a *App) Close() error {
	if a == nil || a.db == nil {
		return nil
	}
	return a.db.Close()
}
