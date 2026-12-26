package objectstore

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"testing"
)

func TestRoundTrip(t *testing.T) {
	for _, size := range []int{
		0,
		1,
		1024,
		ChunkSize - 1,
		ChunkSize,
		ChunkSize + 1,
		2*ChunkSize + 17,
	} {
		t.Run(fmt.Sprint(size), func(t *testing.T) {
			input := make([]byte, size)

			for i := range input {
				input[i] = byte(i % 251)
			}

			var encrypted, recovered bytes.Buffer

			key, enc, err := Encrypt(
				&encrypted,
				bytes.NewReader(input),
				"research-object-001",
			)

			if err != nil {
				t.Fatal(err)
			}

			dec, err := Decrypt(
				&recovered,
				bytes.NewReader(encrypted.Bytes()),
				"research-object-001",
				key,
			)

			if err != nil {
				t.Fatal(err)
			}

			if !bytes.Equal(input, recovered.Bytes()) {
				t.Fatal("plaintext mismatch")
			}

			if enc != dec {
				t.Fatal("metadata mismatch")
			}

			sum := sha256.Sum256(input)

			if dec.SHA256 != hex.EncodeToString(sum[:]) {
				t.Fatal("SHA-256 mismatch")
			}

			if dec.PlaintextBytes != uint64(size) {
				t.Fatal("size mismatch")
			}
		})
	}
}

func encryptedFixture(t *testing.T) (Key, []byte) {
	t.Helper()

	var output bytes.Buffer

	key, _, err := Encrypt(
		&output,
		bytes.NewReader(
			bytes.Repeat([]byte("ACGT"), 4096),
		),
		"object-a",
	)

	if err != nil {
		t.Fatal(err)
	}

	return key, output.Bytes()
}

func TestWrongKeyRejected(t *testing.T) {
	_, encrypted := encryptedFixture(t)

	wrong, err := GenerateKey()

	if err != nil {
		t.Fatal(err)
	}

	if _, err := Decrypt(
		io.Discard,
		bytes.NewReader(encrypted),
		"object-a",
		wrong,
	); err == nil {
		t.Fatal("wrong key accepted")
	}
}

func TestObjectSubstitutionRejected(t *testing.T) {
	key, encrypted := encryptedFixture(t)

	if _, err := Decrypt(
		io.Discard,
		bytes.NewReader(encrypted),
		"object-b",
		key,
	); err == nil {
		t.Fatal("object substitution accepted")
	}
}

func TestTamperingRejected(t *testing.T) {
	key, encrypted := encryptedFixture(t)

	positions := []int{
		0,
		12,
		HeaderSize,
		HeaderSize + 4,
		len(encrypted) - 1,
	}

	for _, pos := range positions {
		modified := append([]byte(nil), encrypted...)

		modified[pos] ^= 0x01

		if _, err := Decrypt(
			io.Discard,
			bytes.NewReader(modified),
			"object-a",
			key,
		); err == nil {
			t.Fatalf("tampering accepted at %d", pos)
		}
	}
}

func TestTruncationRejected(t *testing.T) {
	key, encrypted := encryptedFixture(t)

	for _, length := range []int{
		0,
		1,
		HeaderSize,
		len(encrypted) / 2,
		len(encrypted) - 64,
		len(encrypted) - 1,
	} {
		if _, err := Decrypt(
			io.Discard,
			bytes.NewReader(encrypted[:length]),
			"object-a",
			key,
		); err == nil {
			t.Fatalf("truncation accepted: %d", length)
		}
	}
}

func TestTrailingDataRejected(t *testing.T) {
	key, encrypted := encryptedFixture(t)

	encrypted = append(encrypted, 0x42)

	if _, err := Decrypt(
		io.Discard,
		bytes.NewReader(encrypted),
		"object-a",
		key,
	); err == nil {
		t.Fatal("trailing data accepted")
	}
}

func TestRecordReorderingRejected(t *testing.T) {
	input := make([]byte, 2*ChunkSize)

	for i := ChunkSize; i < len(input); i++ {
		input[i] = 1
	}

	var output bytes.Buffer

	key, _, err := Encrypt(
		&output,
		bytes.NewReader(input),
		"object-a",
	)

	if err != nil {
		t.Fatal(err)
	}

	encrypted := output.Bytes()
	recordSize := 4 + ChunkSize + 16

	modified := append([]byte(nil), encrypted...)

	copy(
		modified[HeaderSize:HeaderSize+recordSize],
		encrypted[HeaderSize+recordSize:HeaderSize+2*recordSize],
	)

	copy(
		modified[HeaderSize+recordSize:HeaderSize+2*recordSize],
		encrypted[HeaderSize:HeaderSize+recordSize],
	)

	if _, err := Decrypt(
		io.Discard,
		bytes.NewReader(modified),
		"object-a",
		key,
	); err == nil {
		t.Fatal("record reordering accepted")
	}
}

func TestIndependentObjectKeys(t *testing.T) {
	key1, encrypted1 := encryptedFixture(t)
	key2, encrypted2 := encryptedFixture(t)

	if key1 == key2 {
		t.Fatal("duplicate object key")
	}

	if bytes.Equal(encrypted1, encrypted2) {
		t.Fatal("identical encrypted objects")
	}
}

func TestInvalidIdentityRejected(t *testing.T) {
	if _, _, err := Encrypt(
		io.Discard,
		bytes.NewReader(nil),
		"",
	); err == nil {
		t.Fatal("empty object identity accepted")
	}
}

type failingWriter struct{}

func (failingWriter) Write([]byte) (int, error) {
	return 0, io.ErrClosedPipe
}

func TestWriterFailure(t *testing.T) {
	key, _, err := Encrypt(
		failingWriter{},
		bytes.NewReader([]byte("test")),
		"object-a",
	)

	if err == nil {
		t.Fatal("writer failure ignored")
	}

	if key != (Key{}) {
		t.Fatal("key returned after failed encryption")
	}

	validKey, encrypted := encryptedFixture(t)

	if _, err := Decrypt(
		failingWriter{},
		bytes.NewReader(encrypted),
		"object-a",
		validKey,
	); err == nil {
		t.Fatal("decryption writer failure ignored")
	}
}
