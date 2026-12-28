package state

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
	"strings"
)

func NewSecret() (string, error) {
	var b [32]byte
	if _, e := rand.Read(b[:]); e != nil {
		return "", e
	}
	return hex.EncodeToString(b[:]), nil
}
func ReadSecret(dir, name string) (string, error) {
	p := filepath.Join(dir, name)
	info, e := os.Lstat(p)
	if e != nil {
		return "", e
	}
	if !info.Mode().IsRegular() || info.Mode().Perm() != 0600 {
		return "", errors.New("secret must be a private regular file")
	}
	b, e := os.ReadFile(p)
	if e != nil {
		return "", e
	}
	s := strings.TrimSpace(string(b))
	d, e := hex.DecodeString(s)
	if e != nil || len(d) != 32 {
		return "", errors.New("invalid secret")
	}
	return s, nil
}
func EnsureAdminSecret(dir string) error {
	_, e := ReadSecret(dir, "admin.secret")
	if e == nil {
		return nil
	}
	if !os.IsNotExist(e) {
		return e
	}
	s, e := NewSecret()
	if e != nil {
		return e
	}
	return AtomicWrite(filepath.Join(dir, "admin.secret"), []byte(s+"\n"), 0600)
}
