package capacity

import (
	"math"
	"syscall"
)

type Filesystem struct {
	TotalBytes uint64 `json:"total_bytes"`

	AvailableBytes uint64 `json:"available_bytes"`

	BlockBytes uint64 `json:"block_bytes"`
}

func InspectFilesystem(
	path string,
) (Filesystem, error) {

	var stat syscall.Statfs_t

	if err := syscall.Statfs(
		path, &stat,
	); err != nil {
		return Filesystem{}, err
	}

	if stat.Bsize <= 0 {
		return Filesystem{}, ErrInvalid
	}

	block := uint64(stat.Bsize)

	if stat.Blocks > math.MaxUint64/block ||
		stat.Bavail > math.MaxUint64/block {

		return Filesystem{}, ErrOverflow
	}

	result := Filesystem{
		TotalBytes:     stat.Blocks * block,
		AvailableBytes: stat.Bavail * block,
		BlockBytes:     block,
	}

	if result.AvailableBytes >
		result.TotalBytes {

		return Filesystem{}, ErrInvalid
	}

	return result, nil
}
