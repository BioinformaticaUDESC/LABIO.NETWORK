package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"github.com/BioinformaticaUDESC/labio-server/internal/storagepilot"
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
	"github.com/BioinformaticaUDESC/labio-server/internal/state"
)

var version = "dev"

func main() {
	configPath := flag.String("config", config.Path(), "path to configuration file")
	storageConfig := flag.String("storage-config", "", "experimental storage configuration")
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
	if cfg.NetworkEnabled {
		if err := state.EnsureAdminSecret(cfg.DataDir); err != nil {
			log.Fatal("cannot initialize local administration credential")
		}
	}
	hw := hardware.Detect()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	var engine *jobengine.Engine
	if cfg.ComputeEnabled() {
		engine = jobengine.New(cfg.DataDir, cfg.ToolsManifest)
		if err := engine.Start(ctx); err != nil {
			log.Fatalf("start job engine: %v", err)
		}
	}
	var storageHandler http.Handler
	if *storageConfig != "" {
		if cfg.Profile != "storage" && cfg.Profile != "full" {
			log.Fatal("storage requires storage or full profile")
		}
		raw, err := os.ReadFile(*storageConfig)
		if err != nil {
			log.Fatal(err)
		}
		var sc storagepilot.Config
		if err = json.Unmarshal(raw, &sc); err != nil {
			log.Fatal(err)
		}
		pilot, err := storagepilot.Open(sc)
		if err != nil {
			log.Fatal(err)
		}
		defer pilot.Close()
		storageHandler = pilot.Handler
		go pilot.Run(ctx)
	}
	srv := &http.Server{
		Addr:              cfg.ListenAddress,
		Handler:           api.Server{Config: cfg, HW: hw, Version: version, Jobs: engine, StorageObjects: storageHandler}.Handler(),
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 2 * time.Hour, WriteTimeout: 2 * time.Hour, IdleTimeout: 60 * time.Second,
	}
	if cfg.NetworkEnabled {
		go (agent.Agent{Config: cfg, Version: version}).RunHeartbeat(ctx)
	}
	log.Printf("profile=%s; network=%t; remote worker disabled",
		cfg.Profile, cfg.NetworkEnabled)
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
