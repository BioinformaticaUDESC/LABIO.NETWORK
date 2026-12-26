package state

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"testing"
)

func TestAtomicWrite(t *testing.T) {
	path := filepath.Join(
		t.TempDir(), "state.json",
	)

	expected := []byte(`{"configured":true}`)

	if err := AtomicWrite(
		path, expected, 0640,
	); err != nil {
		t.Fatal(err)
	}

	data, err := os.ReadFile(path)

	if err != nil {
		t.Fatal(err)
	}

	if string(data) != string(expected) {
		t.Fatal("content mismatch")
	}

	info, err := os.Stat(path)

	if err != nil {
		t.Fatal(err)
	}

	if info.Mode().Perm() != 0640 {
		t.Fatal("incorrect permissions")
	}
}

func TestAtomicReplacement(t *testing.T) {
	path := filepath.Join(
		t.TempDir(), "state.json",
	)

	for _, data := range []string{
		`{"version":1}`,
		`{"version":2}`,
	} {
		if err := AtomicWrite(
			path, []byte(data), 0600,
		); err != nil {
			t.Fatal(err)
		}
	}

	data, err := os.ReadFile(path)

	if err != nil {
		t.Fatal(err)
	}

	if string(data) != `{"version":2}` {
		t.Fatal("replacement failed")
	}
}

func TestConcurrentAtomicWrites(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "state.json")

	if err := AtomicWrite(
		path, []byte(`{"writer":-1}`), 0600,
	); err != nil {
		t.Fatal(err)
	}

	var wg sync.WaitGroup

	for i := 0; i < 20; i++ {
		wg.Add(1)

		go func(i int) {
			defer wg.Done()

			data := []byte(fmt.Sprintf(
				`{"writer":%d}`, i,
			))

			if err := AtomicWrite(
				path, data, 0600,
			); err != nil {
				t.Error(err)
			}
		}(i)
	}

	for i := 0; i < 100; i++ {
		data, err := os.ReadFile(path)

		if err != nil {
			t.Error(err)
			break
		}

		if !json.Valid(data) {
			t.Error("partial JSON observed")
			break
		}
	}

	wg.Wait()

	entries, err := os.ReadDir(dir)

	if err != nil {
		t.Fatal(err)
	}

	if len(entries) != 1 {
		t.Fatal("temporary files leaked")
	}
}
