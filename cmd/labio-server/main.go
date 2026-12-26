package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/agent"
	"github.com/BioinformaticaUDESC/labio-server/internal/api"
	"github.com/BioinformaticaUDESC/labio-server/internal/config"
	"github.com/BioinformaticaUDESC/labio-server/internal/hardware"
	"github.com/BioinformaticaUDESC/labio-server/internal/identity"
	"github.com/BioinformaticaUDESC/labio-server/internal/jobengine"
	"github.com/BioinformaticaUDESC/labio-server/internal/remote"
)

var version = "dev"

func main() {
	configPath := flag.String("config", config.Path(), "path to configuration file")
	showVersion := flag.Bool("version", false, "print version and exit")
	flag.Parse()
	if *showVersion {
		fmt.Printf("lAbio Server %s\n", version)
		return
	}
	cfg, err := config.Load(*configPath)
	if err != nil {
		log.Fatalf("load config %s: %v", *configPath, err)
	}
	if _, err := identity.Ensure(cfg.DataDir); err != nil {
		log.Fatalf("device identity: %v", err)
	}
	hw := hardware.Detect()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	engine := jobengine.New(cfg.DataDir, cfg.ToolsManifest)
	if err := engine.Start(ctx); err != nil {
		log.Fatalf("start job engine: %v", err)
	}
	remoteStore, err := remote.Open(cfg.DataDir)
	if err != nil {
		log.Fatalf("open remote job state: %v", err)
	}
	srv := &http.Server{
		Addr:              cfg.ListenAddress,
		Handler:           api.Server{Config: cfg, HW: hw, Version: version, Jobs: engine, Remote: remoteStore}.Handler(),
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 2 * time.Hour, WriteTimeout: 2 * time.Hour, IdleTimeout: 60 * time.Second,
	}
	go agent.Agent{Config: cfg, Version: version}.RunHeartbeat(ctx)
	go remote.Worker{Config: cfg, Version: version, Jobs: engine, Store: remoteStore}.Run(ctx)
	errCh := make(chan error, 1)
	go func() {
		log.Printf("lAbio Server %s listening on %s; backend=%s", version, cfg.ListenAddress, cfg.APIBaseURL)
		errCh <- srv.ListenAndServe()
	}()
	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
	select {
	case sig := <-sigCh:
		log.Printf("received %s, shutting down", sig)
	case err := <-errCh:
		if err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatal(err)
		}
		return
	}
	cancel()
	shutdownCtx, cancelShutdown := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancelShutdown()
	_ = srv.Shutdown(shutdownCtx)
}
