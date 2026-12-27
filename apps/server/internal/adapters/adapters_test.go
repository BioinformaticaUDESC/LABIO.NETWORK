package adapters

import "testing"

func TestSupportedOperations(t *testing.T) {
	cases := []Request{
		{"seqkit", "stats", "reads.fastq.gz", "", 2},
		{"samtools", "flagstat", "reads.bam", "", 2},
		{"mafft", "align", "sequences.fasta", "", 2},
		{"iqtree", "phylogeny", "alignment.fasta", "", 2},
		{"minimap2", "align-ont", "reads.fastq.gz", "ref.fasta", 2},
	}

	for _, r := range cases {
		t.Run(r.Tool, func(t *testing.T) {
			p, err := Build(r)

			if err != nil {
				t.Fatal(err)
			}

			if p.Executable == "" ||
				len(p.Arguments) == 0 ||
				len(p.Outputs) == 0 {
				t.Fatal("incomplete execution plan")
			}
		})
	}
}

func TestRejectUnsafeInputs(t *testing.T) {
	for _, input := range []string{
		"../secret.fasta",
		"/etc/passwd",
		"--help",
		"reads;command.fasta",
		"reads$(command).fasta",
		"reads\n.fasta",
		"",
	} {
		_, err := Build(Request{
			Tool:      "mafft",
			Operation: "align",
			Input:     input,
			Threads:   2,
		})

		if err == nil {
			t.Fatalf("unsafe input accepted: %q", input)
		}
	}
}

func TestRejectInvalidRequests(t *testing.T) {
	cases := []Request{
		{"unknown", "stats", "reads.fasta", "", 2},
		{"seqkit", "unknown", "reads.fasta", "", 2},
		{"seqkit", "stats", "reads.fasta", "", 0},
		{"seqkit", "stats", "reads.fasta", "", 1025},
		{"mafft", "align", "reads.bam", "", 2},
		{"minimap2", "align-ont", "reads.fastq", "", 2},
		{"minimap2", "align-ont", "reads.fastq", "../ref.fasta", 2},
		{"samtools", "flagstat", "reads.cram", "", 2},
		{"seqkit", "stats", "reads.fasta", "ref.fasta", 2},
	}

	for _, r := range cases {
		if _, err := Build(r); err == nil {
			t.Fatalf("invalid request accepted: %+v", r)
		}
	}
}
