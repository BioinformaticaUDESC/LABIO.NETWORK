package adapters

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"syscall"
)

type Artifact struct {
	Name   string `json:"name"`
	Bytes  int64  `json:"bytes"`
	SHA256 string `json:"sha256"`
}

// ValidateResults requires a private directory and a stopped job.
func ValidateResults(
	dir string,
	plan Plan,
	maxBytes int64,
) ([]Artifact, error) {
	if maxBytes <= 0 || len(plan.Outputs) == 0 {
		return nil, fmt.Errorf("invalid output policy")
	}

	seen := make(map[string]bool)
	results := make([]Artifact, 0, len(plan.Outputs))
	var total int64

	for _, name := range plan.Outputs {
		if !validFilename(name) || seen[name] {
			return nil, fmt.Errorf("invalid output name: %q", name)
		}

		seen[name] = true

		filename := filepath.Join(dir, name)

		info, err := os.Lstat(filename)
		if err != nil {
			return nil, err
		}

		if !info.Mode().IsRegular() {
			return nil, fmt.Errorf("nonregular output: %s", name)
		}

		if info.Size() <= 0 || info.Size() > maxBytes-total {
			return nil, fmt.Errorf("output size rejected: %s", name)
		}

		f, err := os.OpenFile(
			filename,
			os.O_RDONLY|syscall.O_NOFOLLOW|syscall.O_NONBLOCK,
			0,
		)
		if err != nil {
			return nil, err
		}

		opened, err := f.Stat()
		if err != nil ||
			!opened.Mode().IsRegular() ||
			!os.SameFile(info, opened) {
			f.Close()
			return nil, fmt.Errorf("output changed: %s", name)
		}

		if st, ok := opened.Sys().(*syscall.Stat_t); !ok || st.Nlink != 1 {
			f.Close()
			return nil, fmt.Errorf("linked output rejected: %s", name)
		}

		hash := sha256.New()

		n, err := io.Copy(
			hash,
			io.LimitReader(f, info.Size()),
		)

		var extra [1]byte
		more, endErr := f.Read(extra[:])
		finalInfo, statErr := f.Stat()
		f.Close()

		if err != nil ||
			n != info.Size() ||
			more != 0 ||
			endErr != io.EOF ||
			statErr != nil ||
			finalInfo.Size() != info.Size() ||
			!finalInfo.ModTime().Equal(info.ModTime()) {
			return nil, fmt.Errorf("output changed during validation")
		}

		total += n

		results = append(results, Artifact{
			Name:   name,
			Bytes:  n,
			SHA256: hex.EncodeToString(hash.Sum(nil)),
		})
	}

	return results, nil
}
