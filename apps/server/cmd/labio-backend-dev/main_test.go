package main

import (
	"net/http"
	"net/url"
	"testing"
	"time"
)

func TestSignedObjectURL(t *testing.T) {
	key := []byte("test-key")
	exp := time.Now().UTC().Add(time.Minute)
	raw := signedObjectURL(key, http.MethodGet, "job-1", "sample.fastq", exp)
	u, err := url.Parse(raw)
	if err != nil {
		t.Fatal(err)
	}
	q := u.Query()
	if !verifyObjectSignature(key, http.MethodGet, "job-1", "sample.fastq", q.Get("expires"), q.Get("sig")) {
		t.Fatal("valid signed URL did not verify")
	}
	if verifyObjectSignature(key, http.MethodPut, "job-1", "sample.fastq", q.Get("expires"), q.Get("sig")) {
		t.Fatal("signature must be method-bound")
	}
	if verifyObjectSignature(key, http.MethodGet, "job-1", "other.fastq", q.Get("expires"), q.Get("sig")) {
		t.Fatal("signature must be object-bound")
	}
}

func TestExpiredObjectSignature(t *testing.T) {
	key := []byte("test-key")
	exp := time.Now().UTC().Add(-time.Minute)
	raw := signedObjectURL(key, http.MethodGet, "job-1", "sample.fastq", exp)
	u, _ := url.Parse(raw)
	q := u.Query()
	if verifyObjectSignature(key, http.MethodGet, "job-1", "sample.fastq", q.Get("expires"), q.Get("sig")) {
		t.Fatal("expired signed URL verified")
	}
}
