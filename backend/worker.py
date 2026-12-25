import json
import os
import subprocess
import tempfile
from pathlib import Path
import psycopg
import redis
from dotenv import load_dotenv

load_dotenv(Path(__file__).with_name(".env.cloud"))

DB_DSN = os.getenv(
    "DATABASE_URL",
    "",
).strip()
REDIS_URL = os.getenv("REDIS_URL", "redis://127.0.0.1:6379/0").strip()

QUEUE_NAME = "labio:jobs:queued"

r = redis.from_url(
    REDIS_URL,
    socket_timeout=None,
    socket_connect_timeout=5
)

print("======================================")
print(" LABIO Worker Real")
print(" Docker Scientific Runtime")
print("======================================")
print("Aguardando jobs...")


def add_event(job_id, event_type, message, data=None):
    with psycopg.connect(DB_DSN) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO job_events (
                    job_id,
                    event_type,
                    message,
                    data
                )
                VALUES (
                    %s,
                    %s,
                    %s,
                    %s::jsonb
                )
                """,
                (
                    job_id,
                    event_type,
                    message,
                    json.dumps(data or {})
                )
            )
        conn.commit()


def update_job(job_id, status=None, progress=None):
    fields = []
    values = []

    if status is not None:
        fields.append("status = %s")
        values.append(status)

    if progress is not None:
        fields.append("progress = %s")
        values.append(progress)

    if not fields:
        return

    if status == "running":
        fields.append("started_at = COALESCE(started_at, NOW())")

    if status in ("completed", "failed"):
        fields.append("completed_at = NOW()")

    values.append(job_id)

    query = f"""
        UPDATE jobs
        SET {", ".join(fields)}
        WHERE id = %s
    """

    with psycopg.connect(DB_DSN) as conn:
        with conn.cursor() as cur:
            cur.execute(query, values)

            if status in ("completed", "failed"):
                cur.execute(
                    """
                    UPDATE nodes
                    SET current_job_id = NULL
                    WHERE current_job_id = %s
                    """,
                    (job_id,)
                )

        conn.commit()


def load_job(job_id):
    with psycopg.connect(DB_DSN) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT
                    id,
                    tool,
                    tool_version,
                    input_data,
                    parameters,
                    resources
                FROM jobs
                WHERE id = %s
                """,
                (job_id,)
            )

            row = cur.fetchone()

    if row is None:
        return None

    return {
        "id": str(row[0]),
        "tool": row[1],
        "tool_version": row[2],
        "input_data": row[3] or {},
        "parameters": row[4] or {},
        "resources": row[5] or {}
    }


def run_python_job(job):
    source = job["input_data"].get("source", "")

    if not source.strip():
        raise RuntimeError("Job não contém código Python.")

    resources = job.get("resources") or {}

    memory_mb = int(resources.get("memory_mb", 512))
    threads = int(resources.get("threads", 1))

    # Limites do MVP
    memory_mb = max(128, min(memory_mb, 2048))
    threads = max(1, min(threads, 8))

    command = [
        "docker",
        "run",
        "--rm",

        # Isolamento
        "--network", "none",
        "--read-only",
        "--pids-limit", "64",

        # Recursos
        "--memory", f"{memory_mb}m",
        "--cpus", str(threads),

        # Filesystem temporário
        "--tmpfs", "/tmp:rw,noexec,nosuid,size=64m",

        # Não executar como root
        "--user", "65534:65534",

        # Imagem homologada pelo LABIO
        "labio-python-scientific:1.0",

        "python",
        "-c",
        source
    ]

    result = subprocess.run(
        command,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        timeout=30
    )

    return {
        "stdout": result.stdout,
        "stderr": result.stderr,
        "exit_code": result.returncode
    }


def run_r_job(job):
    source = job["input_data"].get("source", "")

    if not source.strip():
        raise RuntimeError("Job não contém código R.")

    resources = job.get("resources") or {}
    memory_mb = max(256, min(int(resources.get("memory_mb", 1024)), 4096))
    threads = max(1, min(int(resources.get("threads", 1)), 8))

    command = [
        "docker", "run", "--rm",
        "--network", "none",
        "--read-only",
        "--pids-limit", "128",
        "--memory", f"{memory_mb}m",
        "--cpus", str(threads),
        "--tmpfs", "/tmp:rw,noexec,nosuid,size=128m",
        "--user", "65534:65534",
        "-e", f"OMP_NUM_THREADS={threads}",
        "-e", f"OPENBLAS_NUM_THREADS={threads}",
        "labio-r-scientific:1.0",
        "Rscript", "-e", source
    ]

    result = subprocess.run(
        command,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        timeout=60
    )

    return {
        "stdout": result.stdout,
        "stderr": result.stderr,
        "exit_code": result.returncode
    }


def run_vina_job(job):
    """
    input_data:
      receptor_pdbqt: string
      ligands:
        [
          {"name": "ligand_1", "pdbqt": "..."},
          {"name": "ligand_2", "pdbqt": "..."}
        ]

    parameters:
      center_x, center_y, center_z
      size_x, size_y, size_z
      exhaustiveness
      num_modes
    """

    input_data = job.get("input_data") or {}
    parameters = job.get("parameters") or {}
    resources = job.get("resources") or {}

    receptor = input_data.get("receptor_pdbqt", "")
    ligands = input_data.get("ligands") or []

    # Catálogo demonstrativo controlado. O cliente envia apenas os nomes
    # homologados; caminhos arbitrários nunca são aceitos pela API.
    if input_data.get("preset") == "hla_1bx2":
        demo_root = Path("/home/juan/Docking_EM_AutoDock")
        demo_ligands = {
            "evobrutinib": demo_root / "ligands_pdbqt/Evobrutinib.pdbqt",
            "fenebrutinib": demo_root / "ligands_pdbqt/Fenebrutinib.pdbqt",
        }
        ligand_key = str(input_data.get("demo_ligand") or "").lower()
        ligand_path = demo_ligands.get(ligand_key)
        if ligand_path is None:
            raise RuntimeError("Ligante demonstrativo não homologado.")
        receptor = (demo_root / "protein/1BX2_nowater.pdbqt").read_text(
            encoding="utf-8"
        )
        ligands = [{
            "name": ligand_key,
            "pdbqt": ligand_path.read_text(encoding="utf-8")
        }]

    if not receptor.strip():
        raise RuntimeError(
            "Docking sem receptor_pdbqt."
        )

    if not isinstance(ligands, list) or not ligands:
        raise RuntimeError(
            "Docking sem ligantes."
        )

    if len(ligands) > 16:
        raise RuntimeError(
            "Máximo de 16 ligantes por Job neste worker."
        )

    required_box = (
        "center_x",
        "center_y",
        "center_z",
        "size_x",
        "size_y",
        "size_z"
    )

    missing = [
        key
        for key in required_box
        if key not in parameters
    ]

    if missing:
        raise RuntimeError(
            "Parâmetros ausentes: " +
            ", ".join(missing)
        )

    cpu = max(
        1,
        min(
            int(resources.get("threads", 1)),
            4
        )
    )

    exhaustiveness = max(
        1,
        min(
            int(parameters.get("exhaustiveness", 8)),
            32
        )
    )

    num_modes = max(
        1,
        min(
            int(parameters.get("num_modes", 9)),
            20
        )
    )

    results = []

    with tempfile.TemporaryDirectory(
        prefix="labio-vina-"
    ) as tmp:
        workdir = Path(tmp)

        receptor_path = (
            workdir / "receptor.pdbqt"
        )

        receptor_path.write_text(
            receptor,
            encoding="utf-8"
        )

        total = len(ligands)

        for index, ligand in enumerate(
            ligands,
            start=1
        ):
            if not isinstance(ligand, dict):
                raise RuntimeError(
                    f"Ligante {index} inválido."
                )

            name = str(
                ligand.get("name")
                or f"ligand_{index}"
            )

            ligand_pdbqt = str(
                ligand.get("pdbqt")
                or ""
            )

            if not ligand_pdbqt.strip():
                raise RuntimeError(
                    f"{name}: PDBQT vazio."
                )

            ligand_path = (
                workdir /
                f"ligand_{index}.pdbqt"
            )

            output_path = (
                workdir /
                f"ligand_{index}_out.pdbqt"
            )

            ligand_path.write_text(
                ligand_pdbqt,
                encoding="utf-8"
            )

            progress = 20 + int(
                ((index - 1) / total) * 60
            )

            update_job(
                job["id"],
                progress=progress
            )

            add_event(
                job["id"],
                "docking_ligand_started",
                f"Docking iniciado: {name}",
                {
                    "ligand": name,
                    "index": index,
                    "total": total
                }
            )

            command = [
                "/usr/bin/vina",

                "--receptor",
                str(receptor_path),

                "--ligand",
                str(ligand_path),

                "--center_x",
                str(float(parameters["center_x"])),

                "--center_y",
                str(float(parameters["center_y"])),

                "--center_z",
                str(float(parameters["center_z"])),

                "--size_x",
                str(float(parameters["size_x"])),

                "--size_y",
                str(float(parameters["size_y"])),

                "--size_z",
                str(float(parameters["size_z"])),

                "--exhaustiveness",
                str(exhaustiveness),

                "--num_modes",
                str(num_modes),

                "--cpu",
                str(cpu),

                "--out",
                str(output_path)
            ]

            run = subprocess.run(
                command,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                timeout=120
            )

            if run.returncode != 0:
                raise RuntimeError(
                    f"{name}: Vina falhou.\n"
                    f"{run.stderr or run.stdout}"
                )

            pose = ""

            if output_path.exists():
                pose = output_path.read_text(
                    encoding="utf-8"
                )

            ligand_result = {
                "name": name,
                "stdout": run.stdout,
                "stderr": run.stderr,
                "pose_pdbqt": pose
            }

            results.append(
                ligand_result
            )

            add_event(
                job["id"],
                "docking_ligand_completed",
                f"Docking concluído: {name}",
                ligand_result
            )

    return {
        "stdout": json.dumps(
            {
                "engine": "AutoDock Vina",
                "ligands": results
            },
            ensure_ascii=False,
            indent=2
        ),
        "stderr": "",
        "exit_code": 0
    }


while True:
    item = r.blpop(QUEUE_NAME, timeout=0)

    if item is None:
        continue

    _, raw_job_id = item
    job_id = raw_job_id.decode()

    print()
    print(f"Job recebido: {job_id}")

    try:
        job = load_job(job_id)

        if job is None:
            print("Job não encontrado no PostgreSQL.")
            continue

        print(f"Tool: {job['tool']}")

        update_job(
            job_id,
            status="running",
            progress=5
        )

        add_event(
            job_id,
            "started",
            f"Execução iniciada: {job['tool']}",
            {
                "runtime": "docker",
                "worker": "LABIO Worker"
            }
        )

        print(f"{job_id}: running")

        # CATÁLOGO HOMOLOGADO DE TOOLS
        if job["tool"] in ("python-scientific", "rdkit"):
            update_job(job_id, progress=25)

            result = run_python_job(job)

        elif job["tool"] == "r-scientific":
            update_job(job_id, progress=25)

            result = run_r_job(job)

        elif job["tool"] == "vina-docking":
            update_job(job_id, progress=15)

            result = run_vina_job(job)

        else:
            raise RuntimeError(
                f"Tool não homologada neste worker: {job['tool']}"
            )

        update_job(job_id, progress=90)

        if result["exit_code"] != 0:
            raise RuntimeError(
                result["stderr"] or
                f"Container terminou com código {result['exit_code']}"
            )

        add_event(
            job_id,
            "result",
            "Resultado da execução",
            {
                "stdout": result["stdout"],
                "stderr": result["stderr"],
                "exit_code": result["exit_code"]
            }
        )

        update_job(
            job_id,
            status="completed",
            progress=100
        )

        add_event(
            job_id,
            "completed",
            "Execução concluída",
            {
                "stdout": result["stdout"],
                "exit_code": result["exit_code"]
            }
        )

        print("--------------------------------------")
        print("STDOUT:")
        print(result["stdout"].rstrip() or "(sem saída)")
        print("--------------------------------------")
        print(f"Job concluído: {job_id}")

    except subprocess.TimeoutExpired:
        message = "Tempo máximo de execução do tool excedido."

        print(f"TIMEOUT: {job_id}")

        update_job(
            job_id,
            status="failed"
        )

        add_event(
            job_id,
            "failed",
            message,
            {"reason": "timeout"}
        )

    except Exception as e:
        message = str(e)

        print(f"Erro no job {job_id}: {message}")

        update_job(
            job_id,
            status="failed"
        )

        add_event(
            job_id,
            "failed",
            message,
            {"error": message}
        )
