// Local operator-only durable queue. No remote admission or billing.
package main

import (
	"encoding/json"
	"fmt"
	"github.com/BioinformaticaUDESC/labio-server/internal/adapters"
	"github.com/BioinformaticaUDESC/labio-server/internal/state"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"time"
)

type Job struct{ ID, Status, Tool, Operation, Input, Reference, Executable, Error string }

func save(root string, j Job) error {
	b, e := json.MarshalIndent(j, "", "  ")
	if e != nil {
		return e
	}
	return state.AtomicWrite(filepath.Join(root, j.ID, "job.json"), b, 0600)
}
func load(p string) (j Job, e error) {
	b, e := os.ReadFile(p)
	if e == nil {
		e = json.Unmarshal(b, &j)
	}
	return
}
func run() error {
	if len(os.Args) < 3 {
		return fmt.Errorf("usage: labio-queue ROOT submit TOOL OP INPUT REFERENCE_OR_DASH EXECUTABLE | list | run EXECUTOR")
	}
	root := os.Args[1]
	if !filepath.IsAbs(root) {
		return fmt.Errorf("absolute root required")
	}
	if e := os.MkdirAll(root, 0700); e != nil {
		return e
	}
	s, e := os.Lstat(root)
	if e != nil || !s.IsDir() || s.Mode().Perm()&0077 != 0 {
		return fmt.Errorf("private root required")
	}
	lock, e := os.OpenFile(filepath.Join(root, ".lock"), os.O_CREATE|os.O_RDWR, 0600)
	if e != nil {
		return e
	}
	defer lock.Close()
	if e = syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); e != nil {
		return fmt.Errorf("queue busy")
	}
	switch os.Args[2] {
	case "submit":
		if len(os.Args) != 8 {
			return fmt.Errorf("submit requires five arguments")
		}
		a := os.Args
		ref := a[6]
		if ref == "-" {
			ref = ""
		}
		r := adapters.Request{Tool: a[3], Operation: a[4], Input: filepath.Base(a[5]), Threads: 2}
		if ref != "" {
			r.Reference = filepath.Base(ref)
		}
		p, e := adapters.Build(r)
		if e != nil {
			return e
		}
		if !filepath.IsAbs(a[7]) || filepath.Base(a[7]) != p.Executable {
			return fmt.Errorf("invalid executable")
		}
		for _, v := range []string{a[5], ref} {
			if v == "" {
				continue
			}
			if !filepath.IsAbs(v) {
				return fmt.Errorf("absolute input required")
			}
			s, e := os.Stat(v)
			if e != nil || !s.Mode().IsRegular() || s.Size() > 64<<20 || s.Size() == 0 {
				return fmt.Errorf("invalid input")
			}
		}
		d, e := os.MkdirTemp(root, "job-")
		if e != nil {
			return e
		}
		j := Job{ID: filepath.Base(d), Status: "QUEUED", Tool: a[3], Operation: a[4], Input: a[5], Reference: ref, Executable: a[7]}
		if e = save(root, j); e != nil {
			return e
		}
		fmt.Println(j.ID)
		return nil
	case "list", "run":
		paths, e := filepath.Glob(filepath.Join(root, "job-*", "job.json"))
		if e != nil {
			return e
		}
		if os.Args[2] == "run" && (len(os.Args) != 4 || !filepath.IsAbs(os.Args[3])) {
			return fmt.Errorf("absolute executor required")
		}
		for _, p := range paths {
			j, e := load(p)
			if e != nil {
				return e
			}
			if j.ID != filepath.Base(filepath.Dir(p)) {
				return fmt.Errorf("job identity mismatch")
			}
			if os.Args[2] == "list" {
				b, _ := json.Marshal(j)
				fmt.Println(string(b))
				continue
			}
			if j.Status == "RUNNING" {
				j.Status = "INTERRUPTED"
				j.Error = "previous worker interrupted; inspect before resubmission"
				if e = save(root, j); e != nil {
					return e
				}
				continue
			}
			if j.Status != "QUEUED" {
				continue
			}
			j.Status = "RUNNING"
			if e = save(root, j); e != nil {
				return e
			}
			d := filepath.Dir(p)
			f, e := os.OpenFile(filepath.Join(d, "execution.log"), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
			if e != nil {
				return e
			}
			cmd := exec.Command(os.Args[3], "-tool", j.Tool, "-operation", j.Operation, "-input", j.Input, "-reference", j.Reference, "-executable", j.Executable, "-jobs-dir", filepath.Join(d, "results"), "-threads", "2")
			cmd.Stdout = f
			cmd.Stderr = f
			e = cmd.Run()
			f.Close()
			if e != nil {
				j.Status = "FAILED"
				j.Error = e.Error()
			} else {
				j.Status = "COMPLETED"
			}
			if e = save(root, j); e != nil {
				return e
			}
			fmt.Println(j.ID, j.Status, time.Now().Format(time.RFC3339))
			if j.Status == "FAILED" {
				return fmt.Errorf("execution failed; inspect log")
			}
			return nil
		}
		return nil
	default:
		return fmt.Errorf("unsupported command")
	}
}
func main() {
	if e := run(); e != nil {
		fmt.Fprintln(os.Stderr, e)
		os.Exit(1)
	}
}
