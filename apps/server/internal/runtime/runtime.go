package runtime

import "os/exec"

type Runtime struct {
	Name string `json:"name"`
	Path string `json:"path,omitempty"`
}

func Detect() []Runtime {
	var out []Runtime
	for _, name := range []string{"apptainer", "singularity", "podman", "docker"} {
		if p, err := exec.LookPath(name); err == nil {
			out = append(out, Runtime{Name: name, Path: p})
		}
	}
	return out
}
