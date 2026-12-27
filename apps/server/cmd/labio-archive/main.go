// Operator-only bridge to the local experimental storage service.
package main

import (
	"bytes"
	"crypto/ed25519"
	"crypto/sha256"
	"crypto/x509"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"flag"
	"fmt"
	"github.com/BioinformaticaUDESC/labio-server/internal/adapters"
	"github.com/BioinformaticaUDESC/labio-server/internal/operationintent"
	"github.com/BioinformaticaUDESC/labio-server/internal/state"
	"github.com/BioinformaticaUDESC/labio-server/internal/storageauth"
	"github.com/BioinformaticaUDESC/labio-server/internal/storagepilot"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"time"
)

func key(p string) (ed25519.PrivateKey, error) {
	i, e := os.Lstat(p)
	if e != nil {
		return nil, e
	}
	if !i.Mode().IsRegular() || i.Mode().Perm()&0077 != 0 {
		return nil, fmt.Errorf("private key permissions")
	}
	b, e := os.ReadFile(p)
	if e != nil {
		return nil, e
	}
	v, _ := pem.Decode(b)
	if v == nil {
		return nil, fmt.Errorf("invalid PEM")
	}
	k, e := x509.ParsePKCS8PrivateKey(v.Bytes)
	if e != nil {
		return nil, e
	}
	r, ok := k.(ed25519.PrivateKey)
	if !ok {
		return nil, fmt.Errorf("invalid key type")
	}
	return r, nil
}
func run() error {
	root := flag.String("queue", "", "queue root")
	install := flag.String("install", "", "pilot installation")
	endpoint := flag.String("url", "http://127.0.0.1:18792", "local endpoint")
	owner := flag.String("owner", "local-operator", "owner")
	project := flag.String("project", "scientific-pilot", "project")
	days := flag.Int("days", 30, "retention days")
	flag.Parse()
	u, e := url.Parse(*endpoint)
	if e != nil || u.Scheme != "http" || u.Hostname() != "127.0.0.1" || u.User != nil || u.Path != "" || u.RawQuery != "" || u.Fragment != "" || *days < 1 || *days > 3650 || !filepath.IsAbs(*root) || !filepath.IsAbs(*install) {
		return fmt.Errorf("invalid local configuration")
	}
	valid := regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$`)
	if !valid.MatchString(*owner) || !valid.MatchString(*project) {
		return fmt.Errorf("invalid scope")
	}
	b, e := os.ReadFile(filepath.Join(*install, "config/storage.json"))
	if e != nil {
		return e
	}
	var c storagepilot.Config
	if e = json.Unmarshal(b, &c); e != nil {
		return e
	}
	a, e := key(filepath.Join(*install, "keys/access.pem"))
	if e != nil {
		return e
	}
	k, e := key(filepath.Join(*install, "keys/intent.pem"))
	if e != nil {
		return e
	}
	if hex.EncodeToString(a.Public().(ed25519.PublicKey)) != c.AccessPublicKey || hex.EncodeToString(k.Public().(ed25519.PublicKey)) != c.IntentPublicKey {
		return fmt.Errorf("key mismatch")
	}
	client := &http.Client{Timeout: 5 * time.Minute, Transport: &http.Transport{Proxy: nil}, CheckRedirect: func(*http.Request, []*http.Request) error { return fmt.Errorf("redirect forbidden") }}
	paths, e := filepath.Glob(filepath.Join(*root, "job-*", "job.json"))
	if e != nil {
		return e
	}
	count := 0
	for _, p := range paths {
		var j struct{ ID, Status string }
		b, e = os.ReadFile(p)
		if e != nil {
			return e
		}
		if e = json.Unmarshal(b, &j); e != nil {
			return e
		}
		if j.Status != "COMPLETED" {
			continue
		}
		if j.ID != filepath.Base(filepath.Dir(p)) {
			return fmt.Errorf("job identity mismatch")
		}
		ms, e := filepath.Glob(filepath.Join(filepath.Dir(p), "results", "job-*", "manifest.json"))
		if e != nil || len(ms) != 1 {
			return fmt.Errorf("expected one manifest for %s", j.ID)
		}
		var items []adapters.Artifact
		b, e = os.ReadFile(ms[0])
		if e != nil {
			return e
		}
		if e = json.Unmarshal(b, &items); e != nil {
			return e
		}
		if len(items) == 0 {
			return fmt.Errorf("empty manifest")
		}
		receipt := map[string]string{}
		for _, item := range items {
			if !valid.MatchString(item.Name) || item.Bytes <= 0 || item.Bytes > 128<<20 {
				return fmt.Errorf("invalid artifact")
			}
			f := filepath.Join(filepath.Dir(ms[0]), item.Name)
			i, e := os.Lstat(f)
			if e != nil || !i.Mode().IsRegular() || i.Size() != item.Bytes {
				return fmt.Errorf("invalid file")
			}
			data, e := os.ReadFile(f)
			if e != nil {
				return e
			}
			sum := sha256.Sum256(data)
			if hex.EncodeToString(sum[:]) != item.SHA256 || int64(len(data)) != item.Bytes {
				return fmt.Errorf("manifest mismatch")
			}
			identity := sha256.Sum256([]byte(c.Audience + "\x00" + *owner + "\x00" + *project + "\x00" + *root + "\x00" + j.ID + "\x00" + item.Name))
			obj := hex.EncodeToString(identity[:])
			op := hex.EncodeToString(identity[:16])
			res := hex.EncodeToString(identity[16:])
			now := time.Now().Unix()
			token := func(permission storageauth.Permission) (string, error) {
				id, e := storageauth.NewTokenID()
				if e != nil {
					return "", e
				}
				return storageauth.Sign(a, storageauth.Claims{Version: 1, Issuer: storageauth.Issuer, Audience: c.Audience, Subject: *owner, OwnerID: *owner, ProjectID: *project, ObjectID: obj, Permission: permission, IssuedAt: now, NotBefore: now, ExpiresAt: now + 300, TokenID: id})
			}
			t, e := token(storageauth.Write)
			if e != nil {
				return e
			}
			intent, e := operationintent.Sign(k, operationintent.Intent{Version: 1, Issuer: operationintent.Issuer, OperationID: op, ReservationID: res, Subject: *owner, OwnerID: *owner, ProjectID: *project, ObjectID: obj, NodeID: c.Audience, Action: operationintent.Upload, ExpectedSHA256: item.SHA256, ExpectedBytes: uint64(item.Bytes), MaxBytes: uint64(item.Bytes), RetentionSeconds: int64(*days) * 86400, PricingVersion: "local-pilot-v1", IssuedAt: now, ExpiresAt: now + 3600})
			if e != nil {
				return e
			}
			dest := *endpoint + "/v1/storage/objects/" + *owner + "/" + *project + "/" + obj
			req, e := http.NewRequest("PUT", dest, bytes.NewReader(data))
			if e != nil {
				return e
			}
			req.Header.Set("Authorization", "Bearer "+t)
			req.Header.Set("Content-Type", "application/octet-stream")
			req.Header.Set("X-Labio-Operation-Intent", intent)
			r, e := client.Do(req)
			if e != nil {
				return e
			}
			io.Copy(io.Discard, io.LimitReader(r.Body, 65536))
			r.Body.Close()
			if r.StatusCode != 201 {
				return fmt.Errorf("upload %s: HTTP %d; inspect pending operation, do not change identity", item.Name, r.StatusCode)
			}
			t, e = token(storageauth.Read)
			if e != nil {
				return e
			}
			req, e = http.NewRequest("GET", dest+"/download", nil)
			if e != nil {
				return e
			}
			req.Header.Set("Authorization", "Bearer "+t)
			r, e = client.Do(req)
			if e != nil {
				return e
			}
			h := sha256.New()
			n, e := io.Copy(h, io.LimitReader(r.Body, item.Bytes+1))
			r.Body.Close()
			if e != nil || r.StatusCode != 200 || n != item.Bytes || hex.EncodeToString(h.Sum(nil)) != item.SHA256 {
				return fmt.Errorf("recovery verification failed")
			}
			receipt[item.Name] = obj
			count++
			fmt.Println("VERIFIED", j.ID, item.Name, obj)
		}
		b, e = json.MarshalIndent(struct {
			Owner, Project string
			Days           int
			Objects        map[string]string
		}{*owner, *project, *days, receipt}, "", "  ")
		if e != nil {
			return e
		}
		if e = state.AtomicWrite(filepath.Join(filepath.Dir(p), "storage-receipt.json"), b, 0600); e != nil {
			return e
		}
	}
	if count == 0 {
		return fmt.Errorf("no completed artifacts")
	}
	fmt.Printf("ARCHIVED_AND_VERIFIED=%d\n", count)
	return nil
}
func main() {
	if e := run(); e != nil {
		fmt.Fprintln(os.Stderr, e)
		os.Exit(1)
	}
}
