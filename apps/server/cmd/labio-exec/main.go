// labio-exec runs explicitly authorized local CPU jobs, not remote jobs.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"github.com/BioinformaticaUDESC/labio-server/internal/adapters"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

func run() error {
	tool := flag.String("tool", "", "tool ID")
	op := flag.String("operation", "", "operation")
	input := flag.String("input", "", "input file")
	ref := flag.String("reference", "", "reference file")
	exe := flag.String("executable", "", "trusted absolute executable path")
	root := flag.String("jobs-dir", "", "private local jobs directory")
	threads := flag.Int("threads", 2, "CPU threads (1-2)")
	flag.Parse()
	if *threads < 1 || *threads > 2 || !filepath.IsAbs(*exe) || !filepath.IsAbs(*root) {
		return fmt.Errorf("absolute executable/jobs-dir and 1-2 threads required")
	}
	r := adapters.Request{Tool: *tool, Operation: *op, Input: filepath.Base(*input), Threads: *threads}
	if *ref != "" {
		r.Reference = filepath.Base(*ref)
	}
	p, e := adapters.Build(r)
	if e != nil {
		return e
	}
	if filepath.Base(*exe) != p.Executable {
		return fmt.Errorf("executable name mismatch")
	}
	if e = os.MkdirAll(*root, 0700); e != nil {
		return e
	}
	st, e := os.Lstat(*root)
	if e != nil || !st.IsDir() || st.Mode().Perm()&0077 != 0 {
		return fmt.Errorf("private jobs directory required")
	}
	dir, e := os.MkdirTemp(*root, "job-")
	if e != nil {
		return e
	}
	fmt.Fprintln(os.Stderr, "JOB_DIR="+dir)
	for _, src := range []string{*input, *ref} {
		if src == "" {
			continue
		}
		f, e := os.Open(src)
		if e != nil {
			return e
		}
		info, e := f.Stat()
		if e != nil || !info.Mode().IsRegular() || info.Size() <= 0 || info.Size() > 64<<20 {
			f.Close()
			return fmt.Errorf("input must be regular and <=64 MiB")
		}
		dst, e := os.OpenFile(filepath.Join(dir, filepath.Base(src)), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if e != nil {
			f.Close()
			return e
		}
		n, e := io.Copy(dst, io.LimitReader(f, 64<<20+1))
		f.Close()
		ce := dst.Close()
		if e != nil || ce != nil || n != info.Size() {
			return fmt.Errorf("input copy failed")
		}
	}
	for i, a := range p.Arguments {
		if strings.HasPrefix(a, "/work/") {
			p.Arguments[i] = filepath.Join(dir, strings.TrimPrefix(a, "/work/"))
		}
	}
	stdout := "stdout.log"
	if p.StdoutFile != "" {
		stdout = p.StdoutFile
	}
	for _, n := range append(p.Outputs, "stderr.log", stdout) {
		if _, e := os.Lstat(filepath.Join(dir, n)); !os.IsNotExist(e) {
			return fmt.Errorf("output collision")
		}
	}
	args := []string{"--user", "--wait", "--collect", "--quiet", "--property=CPUQuota=" + fmt.Sprint(*threads*100) + "%", "--property=MemoryMax=1G", "--property=MemorySwapMax=0", "--property=TasksMax=64", "--property=RuntimeMaxSec=120", "--property=KillMode=control-group", "--property=NoNewPrivileges=yes", "--property=LimitFSIZE=134217728", "--property=WorkingDirectory=" + dir, "--property=StandardOutput=file:" + filepath.Join(dir, stdout), "--property=StandardError=file:" + filepath.Join(dir, "stderr.log"), "--setenv=CUDA_VISIBLE_DEVICES=", "--setenv=ROCR_VISIBLE_DEVICES=", "--setenv=OMP_NUM_THREADS=" + fmt.Sprint(*threads), "--", *exe}
	args = append(args, p.Arguments...)
	cmd := exec.Command("systemd-run", args...)
	cmd.Stdout = os.Stderr
	cmd.Stderr = os.Stderr
	if e = cmd.Run(); e != nil {
		return e
	}
	artifacts, e := adapters.ValidateResults(dir, p, 128<<20)
	if e != nil {
		return e
	}
	b, e := json.MarshalIndent(artifacts, "", "  ")
	if e != nil {
		return e
	}
	if e = os.WriteFile(filepath.Join(dir, "manifest.json"), b, 0600); e != nil {
		return e
	}
	fmt.Println(string(b))
	return nil
}
func main() {
	if e := run(); e != nil {
		fmt.Fprintln(os.Stderr, e)
		os.Exit(1)
	}
}
