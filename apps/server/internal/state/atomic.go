package state

import (
	"os"
	"path/filepath"
)

// AtomicWrite writes a complete file before replacing
// the previous version through an atomic rename.
func AtomicWrite(
	path string,
	data []byte,
	mode os.FileMode,
) error {

	dir := filepath.Dir(path)

	if err := os.MkdirAll(dir, 0750); err != nil {
		return err
	}

	f, err := os.CreateTemp(
		dir, ".labio-atomic-*",
	)

	if err != nil {
		return err
	}

	temp := f.Name()

	defer os.Remove(temp)
	defer f.Close()

	if err := f.Chmod(mode); err != nil {
		return err
	}

	if _, err := f.Write(data); err != nil {
		return err
	}

	if err := f.Sync(); err != nil {
		return err
	}

	if err := f.Close(); err != nil {
		return err
	}

	if err := os.Rename(temp, path); err != nil {
		return err
	}

	d, err := os.Open(dir)

	if err != nil {
		return err
	}

	defer d.Close()

	return d.Sync()
}
