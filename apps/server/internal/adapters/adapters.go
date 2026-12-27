package adapters

import (
	"fmt"
	"path"
	"regexp"
	"strconv"
	"strings"
)

type Request struct {
	Tool      string
	Operation string
	Input     string
	Reference string
	Threads   int
}

type Plan struct {
	Tool       string
	Executable string
	Arguments  []string
	StdoutFile string
	Outputs    []string
}

var filenamePattern = regexp.MustCompile(
	`^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$`,
)

func validFilename(name string) bool {
	return filenamePattern.MatchString(name) &&
		!strings.Contains(name, "..")
}

func hasExtension(name string, extensions ...string) bool {
	name = strings.ToLower(name)

	for _, ext := range extensions {
		if strings.HasSuffix(name, ext) {
			return true
		}
	}

	return false
}

func Build(r Request) (Plan, error) {
	if r.Threads < 1 || r.Threads > 1024 {
		return Plan{}, fmt.Errorf("invalid thread count")
	}

	if !validFilename(r.Input) {
		return Plan{}, fmt.Errorf("invalid input filename")
	}

	if r.Reference != "" && !validFilename(r.Reference) {
		return Plan{}, fmt.Errorf("invalid reference filename")
	}

	if r.Tool != "minimap2" && r.Reference != "" {
		return Plan{}, fmt.Errorf("unexpected reference")
	}

	input := path.Join("/work", r.Input)
	threads := strconv.Itoa(r.Threads)

	switch r.Tool {

	case "seqkit":
		if r.Operation != "stats" {
			return Plan{}, fmt.Errorf("unsupported operation")
		}

		if !hasExtension(r.Input,
			".fa", ".fasta", ".fq", ".fastq",
			".fa.gz", ".fasta.gz", ".fq.gz", ".fastq.gz",
		) {
			return Plan{}, fmt.Errorf("unsupported sequence format")
		}

		return Plan{
			Tool:       "seqkit",
			Executable: "seqkit",
			Arguments: []string{
				"stats", "-T", "-j", threads, input,
			},
			StdoutFile: "statistics.tsv",
			Outputs:    []string{"statistics.tsv"},
		}, nil

	case "samtools":
		if r.Operation != "flagstat" {
			return Plan{}, fmt.Errorf("unsupported operation")
		}

		if !hasExtension(r.Input, ".bam", ".sam") {
			return Plan{}, fmt.Errorf("unsupported alignment format")
		}

		return Plan{
			Tool:       "samtools",
			Executable: "samtools",
			Arguments: []string{
				"flagstat", "-@", strconv.Itoa(r.Threads - 1),
				input,
			},
			StdoutFile: "flagstat.txt",
			Outputs:    []string{"flagstat.txt"},
		}, nil

	case "mafft":
		if r.Operation != "align" {
			return Plan{}, fmt.Errorf("unsupported operation")
		}

		if !hasExtension(r.Input, ".fa", ".fasta", ".fas") {
			return Plan{}, fmt.Errorf("FASTA input required")
		}

		return Plan{
			Tool:       "mafft",
			Executable: "mafft",
			Arguments: []string{
				"--auto", "--thread", threads, input,
			},
			StdoutFile: "alignment.fasta",
			Outputs:    []string{"alignment.fasta"},
		}, nil

	case "iqtree":
		if r.Operation != "phylogeny" {
			return Plan{}, fmt.Errorf("unsupported operation")
		}

		if !hasExtension(r.Input,
			".fa", ".fasta", ".fas", ".phy",
		) {
			return Plan{}, fmt.Errorf("alignment required")
		}

		return Plan{
			Tool:       "iqtree",
			Executable: "iqtree2",
			Arguments: []string{
				"-s", input,
				"-m", "MFP",
				"-T", threads,
				"--prefix", "/work/phylogeny",
			},
			Outputs: []string{
				"phylogeny.treefile",
				"phylogeny.iqtree",
				"phylogeny.log",
			},
		}, nil

	case "minimap2":
		if r.Operation != "align-ont" {
			return Plan{}, fmt.Errorf("unsupported operation")
		}

		if !validFilename(r.Reference) ||
			!hasExtension(r.Reference, ".fa", ".fasta", ".mmi") {
			return Plan{}, fmt.Errorf("valid reference required")
		}

		if !hasExtension(r.Input,
			".fa", ".fasta", ".fq", ".fastq",
			".fa.gz", ".fasta.gz", ".fq.gz", ".fastq.gz",
		) {
			return Plan{}, fmt.Errorf("unsupported read format")
		}

		return Plan{
			Tool:       "minimap2",
			Executable: "minimap2",
			Arguments: []string{
				"-ax", "map-ont",
				"-t", threads,
				path.Join("/work", r.Reference),
				input,
			},
			StdoutFile: "alignment.sam",
			Outputs:    []string{"alignment.sam"},
		}, nil
	}

	return Plan{}, fmt.Errorf("unsupported tool: %s", r.Tool)
}
