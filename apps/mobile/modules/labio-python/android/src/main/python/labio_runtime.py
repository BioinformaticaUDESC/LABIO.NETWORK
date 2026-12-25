import contextlib
import io
import json
import os
import runpy
import sys


def biopython_task(operation, sequence_text):
    from Bio.Seq import Seq

    operation = (operation or "summary").strip().lower().replace("-", "_")
    text = sequence_text or ""
    ids = []
    sequences = []
    if text.lstrip().startswith(">"):
        current = []
        for line in text.splitlines():
            if line.startswith(">"):
                if current:
                    sequences.append("".join(current))
                    current = []
                ids.append(line[1:].strip().split()[0] if line[1:].strip() else "sequence")
            else:
                current.append(line.strip())
        if current:
            sequences.append("".join(current))
    else:
        sequences = [text.strip()]
    sequences = [sequence for sequence in sequences if sequence]
    if not sequences:
        raise ValueError("Biopython requires sequence_content")

    if operation == "reverse_complement":
        output = "\n".join(str(Seq(sequence).reverse_complement()) for sequence in sequences)
    elif operation == "translate":
        output = "\n".join(str(Seq(sequence).translate(to_stop=False)) for sequence in sequences)
    elif operation in ("gc", "gc_content"):
        values = []
        for sequence in sequences:
            upper = sequence.upper()
            gc = upper.count("G") + upper.count("C")
            values.append(round((gc * 100.0 / len(upper)) if upper else 0.0, 4))
        output = json.dumps(values if len(values) > 1 else values[0])
    elif operation == "summary":
        output = json.dumps({
            "records": len(sequences),
            "total_bases": sum(map(len, sequences)),
            "lengths": list(map(len, sequences)),
            "ids": ids,
        }, ensure_ascii=False)
    else:
        raise ValueError("Unsupported Biopython operation: %s" % operation)

    return json.dumps({"operation": operation, "output": output}, ensure_ascii=False)


def spades_task(root_dir, work_dir, reads1, reads2, threads, mode, memory_gb):
    bin_dir = os.path.join(root_dir, "bin")
    share_dir = os.path.join(root_dir, "share", "spades")
    for path in (bin_dir, share_dir):
        if path not in sys.path:
            sys.path.insert(0, path)

    # Chaquopy keeps one Python interpreter alive for the application. SPAdes
    # stores the output directory in module-level state, so reusing its modules
    # makes a second job point at the first job's deleted cache directory.
    # Reload only modules which came from this embedded SPAdes installation.
    normalized_root_dir = os.path.realpath(root_dir) + os.sep
    for module_name, module in list(sys.modules.items()):
        module_file = getattr(module, "__file__", None)
        if module_file and os.path.realpath(module_file).startswith(normalized_root_dir):
            sys.modules.pop(module_name, None)

    args = [
        os.path.join(bin_dir, "spades.py"),
        "-1", reads1,
        "-2", reads2,
        "-o", os.path.join(work_dir, "output"),
        "-t", str(max(1, int(threads))),
        "-m", str(max(1, int(memory_gb))),
    ]
    # The bundled 1K dataset is a health check, not a production assembly.
    # A single K keeps that check short while real user FASTQ jobs retain the
    # complete automatic K series selected by SPAdes.
    if os.path.basename(os.path.dirname(reads1)) == "test_dataset":
        args.extend(["-k", "21"])
    normalized_mode = (mode or "isolate").strip().lower()
    if normalized_mode == "meta":
        args.append("--meta")
    elif normalized_mode == "isolate":
        args.append("--isolate")
    elif normalized_mode == "plasmid":
        args.append("--plasmid")
    elif normalized_mode == "careful":
        args.append("--careful")

    old_argv = sys.argv
    stdout = io.StringIO()
    stderr = io.StringIO()
    exit_code = 0
    try:
        sys.argv = args
        with contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
            runpy.run_path(args[0], run_name="__main__")
    except SystemExit as exc:
        exit_code = int(exc.code or 0)
    finally:
        sys.argv = old_argv

    output_dir = os.path.join(work_dir, "output")
    contigs_path = os.path.join(output_dir, "contigs.fasta")
    scaffolds_path = os.path.join(output_dir, "scaffolds.fasta")
    log_path = os.path.join(output_dir, "spades.log")
    def read(path):
        if not os.path.isfile(path):
            return ""
        with open(path, "r", errors="replace") as handle:
            return handle.read()
    return json.dumps({
        "ok": exit_code == 0 and os.path.isfile(contigs_path),
        "exitCode": exit_code,
        "stdout": stdout.getvalue(),
        "stderr": stderr.getvalue(),
        "log": read(log_path),
        "contigs": read(contigs_path),
        "scaffolds": read(scaffolds_path),
        "threads": int(threads),
        "mode": normalized_mode,
    }, ensure_ascii=False)
