package adapters

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// ContainerArguments constructs a command without invoking a shell.
// Image authenticity and resource isolation are caller responsibilities.
func ContainerArguments(
	request Request,
	image string,
	workdir string,
) ([]string, Plan, error) {

	plan, err := Build(request)
	if err != nil {
		return nil, Plan{}, err
	}

	for _, name := range []string{image, workdir} {
		if !filepath.IsAbs(name) ||
			strings.ContainsAny(name, ":,\n\r") {
			return nil, Plan{}, fmt.Errorf("invalid runtime path")
		}

		resolved, err := filepath.EvalSymlinks(name)
		if err != nil || resolved != filepath.Clean(name) {
			return nil, Plan{}, fmt.Errorf("unverified runtime path")
		}
	}

	imageInfo, err := os.Lstat(image)
	if err != nil ||
		!imageInfo.Mode().IsRegular() ||
		!strings.HasSuffix(image, ".sif") {
		return nil, Plan{}, fmt.Errorf("invalid container image")
	}

	dirInfo, err := os.Lstat(workdir)
	if err != nil ||
		!dirInfo.IsDir() ||
		dirInfo.Mode().Perm()&0077 != 0 {
		return nil, Plan{}, fmt.Errorf("private work directory required")
	}

	for _, name := range []string{
		request.Input,
		request.Reference,
	} {
		if name == "" {
			continue
		}

		info, err := os.Lstat(filepath.Join(workdir, name))
		if err != nil ||
			!info.Mode().IsRegular() ||
			info.Size() <= 0 {
			return nil, Plan{}, fmt.Errorf("invalid input file")
		}
	}

	for _, name := range plan.Outputs {
		if name == request.Input || name == request.Reference {
			return nil, Plan{}, fmt.Errorf("input-output collision")
		}

		if _, err := os.Lstat(filepath.Join(workdir, name)); !os.IsNotExist(err) {
			return nil, Plan{}, fmt.Errorf("output already exists")
		}
	}

	args := []string{
		"exec",
		"--containall",
		"--cleanenv",
		"--no-eval",
		"--no-home",
		"--bind", workdir + ":/work",
		"--pwd", "/work",
		image,
		plan.Executable,
	}

	args = append(args, plan.Arguments...)

	return args, plan, nil
}
