package objectstore

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
)

const (
	KeySize    = 32
	ChunkSize  = 4 * 1024 * 1024
	HeaderSize = 20
	MaxRecords = uint64(1 << 24)
)

var magic = [8]byte{
	'L', 'A', 'B', 'I', 'O', 'E', '0', '1',
}

type Key [KeySize]byte

type CryptoResult struct {
	PlaintextBytes uint64 `json:"plaintext_bytes"`
	Chunks         uint64 `json:"chunks"`
	SHA256         string `json:"sha256"`
}

func GenerateKey() (Key, error) {
	var key Key
	_, err := io.ReadFull(rand.Reader, key[:])
	return key, err
}

func newAEAD(key Key) (cipher.AEAD, error) {
	block, err := aes.NewCipher(key[:])
	if err != nil {
		return nil, err
	}

	return cipher.NewGCM(block)
}

func validateIdentity(objectID string) error {
	if len(objectID) == 0 || len(objectID) > 1024 {
		return errors.New("invalid object identity")
	}

	return nil
}

func writeAll(w io.Writer, data []byte) error {
	for len(data) > 0 {
		n, err := w.Write(data)

		if n < 0 || n > len(data) {
			return errors.New("invalid writer result")
		}

		if err != nil {
			return err
		}

		if n == 0 {
			return io.ErrShortWrite
		}

		data = data[n:]
	}

	return nil
}

func makeNonce(prefix []byte, index uint64) []byte {
	nonce := make([]byte, 12)

	copy(nonce[:4], prefix)
	binary.BigEndian.PutUint64(nonce[4:], index)

	return nonce
}

func makeAAD(
	header []byte,
	objectID string,
	index uint64,
	length uint32,
) []byte {

	identity := sha256.Sum256([]byte(objectID))

	aad := make([]byte, len(header)+32+12)

	copy(aad, header)
	copy(aad[len(header):], identity[:])

	offset := len(header) + 32

	binary.BigEndian.PutUint64(
		aad[offset:offset+8], index,
	)

	binary.BigEndian.PutUint32(
		aad[offset+8:], length,
	)

	return aad
}

// Encrypt generates a fresh per-object key.
// The key must be securely encapsulated before publication.
// Never persist the returned key as plaintext metadata.
func Encrypt(
	dst io.Writer,
	src io.Reader,
	objectID string,
) (Key, CryptoResult, error) {

	var empty Key
	var result CryptoResult

	if err := validateIdentity(objectID); err != nil {
		return empty, result, err
	}

	key, err := GenerateKey()

	if err != nil {
		return empty, result, err
	}

	aead, err := newAEAD(key)

	if err != nil {
		return empty, result, err
	}

	header := make([]byte, HeaderSize)

	copy(header[:8], magic[:])

	binary.BigEndian.PutUint32(
		header[8:12], uint32(ChunkSize),
	)

	if _, err := io.ReadFull(
		rand.Reader, header[12:16],
	); err != nil {
		return empty, result, err
	}

	// Bytes 16:20 are reserved and authenticated.
	if err := writeAll(dst, header); err != nil {
		return empty, result, err
	}

	buffer := make([]byte, ChunkSize)
	digest := sha256.New()

	var index uint64

	for {
		n, readErr := io.ReadFull(src, buffer)

		if readErr != nil &&
			readErr != io.EOF &&
			readErr != io.ErrUnexpectedEOF {
			return empty, result, readErr
		}

		if n > 0 {
			if index >= MaxRecords {
				return empty, result,
					errors.New("object exceeds record limit")
			}

			plaintext := buffer[:n]
			length := uint32(n)

			ciphertext := aead.Seal(
				nil,
				makeNonce(header[12:16], index),
				plaintext,
				makeAAD(header, objectID, index, length),
			)

			var size [4]byte

			binary.BigEndian.PutUint32(
				size[:], length,
			)

			if err := writeAll(dst, size[:]); err != nil {
				return empty, result, err
			}

			if err := writeAll(dst, ciphertext); err != nil {
				return empty, result, err
			}

			_, _ = digest.Write(plaintext)

			result.PlaintextBytes += uint64(n)
			result.Chunks++

			index++
		}

		if readErr == io.EOF ||
			readErr == io.ErrUnexpectedEOF {
			break
		}
	}

	// Zero-length record identifies the authenticated
	// end of the stream. Its payload includes total
	// bytes, chunk count and SHA-256.
	final := make([]byte, 48)

	binary.BigEndian.PutUint64(
		final[:8], result.PlaintextBytes,
	)

	binary.BigEndian.PutUint64(
		final[8:16], result.Chunks,
	)

	copy(final[16:], digest.Sum(nil))

	sealed := aead.Seal(
		nil,
		makeNonce(header[12:16], index),
		final,
		makeAAD(header, objectID, index, 0),
	)

	if err := writeAll(dst, []byte{0, 0, 0, 0}); err != nil {
		return empty, result, err
	}

	if err := writeAll(dst, sealed); err != nil {
		return empty, result, err
	}

	result.SHA256 = hex.EncodeToString(digest.Sum(nil))

	return key, result, nil
}

// Decrypt authenticates each record before writing it.
//
// IMPORTANT: dst must be a temporary destination.
// The caller must discard it on ANY error and publish
// it only after successful final-record verification.
func Decrypt(
	dst io.Writer,
	src io.Reader,
	objectID string,
	key Key,
) (CryptoResult, error) {

	var result CryptoResult

	if err := validateIdentity(objectID); err != nil {
		return result, err
	}

	aead, err := newAEAD(key)

	if err != nil {
		return result, err
	}

	header := make([]byte, HeaderSize)

	if _, err := io.ReadFull(src, header); err != nil {
		return result, err
	}

	if !bytes.Equal(header[:8], magic[:]) {
		return result, errors.New("invalid object format")
	}

	if binary.BigEndian.Uint32(header[8:12]) != ChunkSize {
		return result, errors.New("unsupported chunk size")
	}

	if !bytes.Equal(header[16:20], []byte{0, 0, 0, 0}) {
		return result, errors.New("unsupported format flags")
	}

	digest := sha256.New()

	var index uint64
	shortRecord := false

	for {
		var size [4]byte

		if _, err := io.ReadFull(src, size[:]); err != nil {
			return result, fmt.Errorf(
				"missing authenticated final record: %w",
				err,
			)
		}

		length := binary.BigEndian.Uint32(size[:])

		if length == 0 {
			sealed := make([]byte, 48+aead.Overhead())

			if _, err := io.ReadFull(src, sealed); err != nil {
				return result, err
			}

			final, err := aead.Open(
				nil,
				makeNonce(header[12:16], index),
				sealed,
				makeAAD(header, objectID, index, 0),
			)

			if err != nil {
				return result, errors.New(
					"final authentication failed",
				)
			}

			if binary.BigEndian.Uint64(final[:8]) !=
				result.PlaintextBytes ||
				binary.BigEndian.Uint64(final[8:16]) !=
					result.Chunks ||
				!bytes.Equal(final[16:], digest.Sum(nil)) {

				return result, errors.New(
					"final integrity verification failed",
				)
			}

			var extra [1]byte

			n, err := io.ReadFull(src, extra[:])

			if n != 0 || err != io.EOF {
				return result, errors.New(
					"unexpected data after final record",
				)
			}

			result.SHA256 = hex.EncodeToString(
				digest.Sum(nil),
			)

			return result, nil
		}

		if length > ChunkSize ||
			index >= MaxRecords ||
			shortRecord {

			return result, errors.New(
				"invalid encrypted record",
			)
		}

		sealed := make([]byte, int(length)+aead.Overhead())

		if _, err := io.ReadFull(src, sealed); err != nil {
			return result, err
		}

		plaintext, err := aead.Open(
			nil,
			makeNonce(header[12:16], index),
			sealed,
			makeAAD(header, objectID, index, length),
		)

		if err != nil {
			return result, errors.New(
				"record authentication failed",
			)
		}

		if err := writeAll(dst, plaintext); err != nil {
			return result, err
		}

		_, _ = digest.Write(plaintext)

		result.PlaintextBytes += uint64(len(plaintext))
		result.Chunks++

		shortRecord = length < ChunkSize

		index++
	}
}
