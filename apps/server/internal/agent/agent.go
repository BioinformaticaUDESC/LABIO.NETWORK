package agent

import (
	"context"
	"errors"
	"log"
	"os"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/backend"
	"github.com/BioinformaticaUDESC/labio-server/internal/config"
	"github.com/BioinformaticaUDESC/labio-server/internal/hardware"
	"github.com/BioinformaticaUDESC/labio-server/internal/identity"
	"github.com/BioinformaticaUDESC/labio-server/internal/resources"
	lruntime "github.com/BioinformaticaUDESC/labio-server/internal/runtime"
	"github.com/BioinformaticaUDESC/labio-server/internal/storage"
	"github.com/BioinformaticaUDESC/labio-server/internal/tools"
)

type Agent struct {
	Config  config.Config
	Version string
}

func (a Agent) RunHeartbeat(ctx context.Context) {
	interval := time.Duration(a.Config.HeartbeatSeconds) * time.Second
	if interval < 10*time.Second {
		interval = 10 * time.Second
	}
	ticker := time.NewTicker(interval)
	defer ticker.Stop()

	a.heartbeatOnce()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			a.heartbeatOnce()
		}
	}
}

func (a Agent) heartbeatOnce() {
	cred, err := identity.LoadCredentials(a.Config.DataDir)
	if errors.Is(err, os.ErrNotExist) {
		return
	}
	if err != nil {
		log.Printf("heartbeat: credentials: %v", err)
		return
	}
	dev, err := identity.Ensure(a.Config.DataDir)
	if err != nil {
		log.Printf("heartbeat: device identity: %v", err)
		return
	}
	pol, err := resources.Load(a.Config.DataDir)
	if err != nil {
		log.Printf("heartbeat: resources: %v", err)
		return
	}
	m, err := tools.Load(a.Config.ToolsManifest)
	if err != nil {
		log.Printf("heartbeat: tool manifest: %v", err)
		return
	}
	sel, err := storage.Load(a.Config.DataDir)
	if err != nil {
		log.Printf("heartbeat: storage selection: %v", err)
		return
	}
	st := storage.Verify(sel)
	if !st.Ready {
		log.Printf("heartbeat: storage not ready; refusing to advertise node: %s", st.Reason)
		return
	}
	hw := hardware.DetectAt(st.Path)

	if err := resources.Validate(pol, hw); err != nil {
		log.Printf("heartbeat: invalid local authorization: %v", err)
		return
	}

	if a.Config.NetworkEnabled {
		pol = resources.Policy{}
	}

	req := backend.HeartbeatRequest{
		ServerID: cred.ServerID, DeviceID: dev.DeviceID, AgentVersion: a.Version,
		Status: "online", Hardware: hw, ResourcePolicy: pol,
		Tools: tools.Detect(m), Runtimes: lruntime.Detect(), Time: time.Now().UTC(),
	}
	resp, err := backend.New(a.Config.APIBaseURL).Heartbeat(cred.AccessToken, req)
	if err != nil {
		log.Printf("heartbeat: backend unavailable: %v", err)
		return
	}
	// Owner authorization is local and must never be
	// overwritten by a heartbeat response.
	if resp.ResourcePolicy != nil {
		log.Printf("heartbeat: central resource policy received; local authorization preserved")
	}
}
