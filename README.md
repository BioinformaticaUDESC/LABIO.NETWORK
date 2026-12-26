<div align="center">

<img src="frontend/assets/images/labio-network-logo.png" alt="LABIO.NETWORK" width="420">

# LABIO.NETWORK

### Distributed Computing and Artificial Intelligence for Open Science

Connecting researchers, universities and computational resources to accelerate scientific discovery.

[![Website](https://img.shields.io/badge/website-labio.network-176BFF)](https://labio.network)
[![Documentation](https://img.shields.io/badge/docs-architecture-12B8A6)](docs/README.md)
![Status](https://img.shields.io/badge/status-active%20R%26D-0B2447)
[![License](https://img.shields.io/badge/project%20license-MIT-6B7280)](LICENSE)

[![Backend CI](https://github.com/BioinformaticaUDESC/LABIO.NETWORK/actions/workflows/backend-ci.yml/badge.svg?branch=recovery/ecosystem-20261225)](https://github.com/BioinformaticaUDESC/LABIO.NETWORK/actions/workflows/backend-ci.yml?query=branch%3Arecovery%2Fecosystem-20261225)
[![Frontend CI](https://github.com/BioinformaticaUDESC/LABIO.NETWORK/actions/workflows/frontend-ci.yml/badge.svg?branch=recovery/ecosystem-20261225)](https://github.com/BioinformaticaUDESC/LABIO.NETWORK/actions/workflows/frontend-ci.yml?query=branch%3Arecovery%2Fecosystem-20261225)
[![Server CI](https://github.com/BioinformaticaUDESC/LABIO.NETWORK/actions/workflows/server-ci.yml/badge.svg?branch=recovery/ecosystem-20261225)](https://github.com/BioinformaticaUDESC/LABIO.NETWORK/actions/workflows/server-ci.yml?query=branch%3Arecovery%2Fecosystem-20261225)
[![Mobile TypeScript CI](https://github.com/BioinformaticaUDESC/LABIO.NETWORK/actions/workflows/mobile-ci.yml/badge.svg?branch=recovery/ecosystem-20261225)](https://github.com/BioinformaticaUDESC/LABIO.NETWORK/actions/workflows/mobile-ci.yml?query=branch%3Arecovery%2Fecosystem-20261225)

[![AI CI](https://github.com/BioinformaticaUDESC/LABIO.NETWORK/actions/workflows/ai-ci.yml/badge.svg?branch=recovery/ecosystem-20261225)](https://github.com/BioinformaticaUDESC/LABIO.NETWORK/actions/workflows/ai-ci.yml?query=branch%3Arecovery%2Fecosystem-20261225)
[![Security CI](https://github.com/BioinformaticaUDESC/LABIO.NETWORK/actions/workflows/security-ci.yml/badge.svg?branch=recovery/ecosystem-20261225)](https://github.com/BioinformaticaUDESC/LABIO.NETWORK/actions/workflows/security-ci.yml?query=branch%3Arecovery%2Fecosystem-20261225)
[![Documentation CI](https://github.com/BioinformaticaUDESC/LABIO.NETWORK/actions/workflows/documentation-ci.yml/badge.svg?branch=recovery/ecosystem-20261225)](https://github.com/BioinformaticaUDESC/LABIO.NETWORK/actions/workflows/documentation-ci.yml?query=branch%3Arecovery%2Fecosystem-20261225)

**Universidade do Estado de Santa Catarina — UDESC · Brazil**

[Platform](#platform) · [Architecture](#architecture) · [Scientific software](#scientific-software) · [Source code](#source-code) · [Getting started](#getting-started) · [Roadmap](#roadmap)

</div>

[Português (Brasil)](README.pt-BR.md)

## Platform

LABIO.NETWORK is an academic research infrastructure designed to federate heterogeneous computing resources for bioinformatics, computational biology and scientific AI. It aims to expand access to scientific computing through shared institutional infrastructure and voluntary resource contributions.

<table>
<tr>
<td align="center" width="20%"><img src="docs/assets/icons/workspace.svg" width="64" alt="Workspace"><br><strong>Workspace</strong><br><sub>Research interface</sub></td>
<td align="center" width="20%"><img src="docs/assets/icons/mobile.svg" width="64" alt="Mobile"><br><strong>Mobile</strong><br><sub>Android ARM64</sub></td>
<td align="center" width="20%"><img src="docs/assets/icons/desktop.svg" width="64" alt="Desktop"><br><strong>Desktop</strong><br><sub>Planned compute client</sub></td>
<td align="center" width="20%"><img src="docs/assets/icons/server.svg" width="64" alt="Server"><br><strong>Server</strong><br><sub>Linux compute agent</sub></td>
<td align="center" width="20%"><img src="docs/assets/icons/ai.svg" width="64" alt="AI"><br><strong>LABIO AI</strong><br><sub>Research assistance</sub></td>
</tr>
</table>

### Current implementation

Source recovery snapshot: **25 December 2026**.

| Component | Version / maturity | Source |
|---|---|---|
| Website and Workspace | V11.4, deployed interface | [frontend](frontend/) |
| Control Plane | Deployed API; operational prototype | [backend](backend/) |
| LABIO Mobile | 1.0.14, closed testing; recovered source | [Android application](apps/mobile/) |
| LABIO Server | 0.5.1, functional prototype | [Go agent](apps/server/) |
| LABIO Mobile Web | MVP | [PWA](apps/mobile-web/) |
| LABIO AI | Experimental local implementation | [AI prototype](ai/local/) |
| LABIO Desktop | Architecture / planning; standalone source not recovered | [Design](docs/products/labio-desktop.md) |

The public website is available at [labio.network](https://labio.network). The recovery snapshot is not a fully reproducible distribution. See [recovery notes](docs/SOURCE_RECOVERY_2026-12-25.md).

## Architecture

**Centralized coordination. Distributed scientific computing.**

The reference architecture separates the control plane from heterogeneous execution resources. The following diagram describes the intended architecture, not a certification of every execution path.

```mermaid
flowchart LR
    W[Workspace] --> C[Control Plane]
    A[LABIO AI] -.-> W
    C --> Q[Queue and scheduler]
    C --> P[(PostgreSQL)]
    C --> K[(Redis)]
    Q --> M[Android ARM64]
    Q --> S[Linux server]
    Q -.-> D[Desktop / HPC]
    M --> R[Results and provenance]
    S --> R
    D -.-> R
    R --> W
```

Institutional nodes, community computers and mobile devices have different capabilities and trust boundaries. Scheduling, validation, workload isolation, resource accounting and data governance are research and engineering priorities.

Read the [reference architecture](docs/architecture/reference-architecture.md), [ecosystem map](docs/architecture/ecosystem.md), [job lifecycle](docs/architecture/job-lifecycle.md) and [original platform design](docs/architecture/original-platform-design.md).

## Scientific software

The recovered Android source contains 22 module directories. These represent integration work, not a guarantee that all tools compile, execute correctly or support distributed jobs in the current snapshot.

| Domain | Modules |
|---|---|
| Structural bioinformatics | AutoDock Vina integration, Open Babel, FreeSASA |
| Molecular dynamics | GROMACS |
| Sequence alignment | MAFFT, MUSCLE, Clustal Omega |
| Phylogenetics | IQ-TREE, HyPhy |
| Genomics | SAMtools, BCFtools, BEDTools, Minimap2 |
| Genome assembly | SPAdes |
| Sequence similarity | BLAST, MMseqs2 |
| Quality control | fastp |
| Transcriptomics | featureCounts |
| Sequence processing | SeqKit |
| Scientific computing | Python, LABIO ML |
| Execution support | LABIO Background |

[Explore module source](apps/mobile/modules/). Native dependencies, upstream patches, licensing and scientific benchmarks require further review.

## Continuous integration

Seven independent GitHub Actions workflows validate the recovered ecosystem. The initial run on 25 December 2026 passed all seven checks at commit `0cd0a1e`.

| Workflow | Validation scope |
|---|---|
| Backend | Python syntax and isolated unit tests; PostgreSQL pairing integration excluded |
| Frontend | External JavaScript syntax, PWA manifest and entry points |
| Server | Go static analysis, tests and executable builds |
| Mobile | Locked npm dependencies, TypeScript and ESLint; no native Android build |
| AI | Python syntax only |
| Security | Gitleaks scan of the current source tree |
| Documentation | Citation CFF validation and required document presence |

These checks do not certify scientific accuracy, complete security, native module reproducibility or production deployment readiness. Workflows do not deploy services. See [workflow definitions](.github/workflows/) and [execution history](https://github.com/BioinformaticaUDESC/LABIO.NETWORK/actions).

## Technology stack

| Layer | Recovered implementation |
|---|---|
| Web | HTML, CSS, JavaScript |
| API | Python, FastAPI, Uvicorn |
| Persistence and cache | PostgreSQL, Redis |
| Android | React Native, Expo, TypeScript, native Android modules |
| Compute agent | Go |
| Mobile web | Progressive Web Application |
| Deployment | Netlify frontend; Railway API; Neon PostgreSQL |

Kubernetes, Kueue, Nextflow, portable runtimes and large-scale accelerator federation remain architecture or roadmap topics unless independently validated.

## Source code

```text
LABIO.NETWORK/
├── .github/workflows/ # Continuous integration
├── backend/          # Control API and database migrations
├── frontend/         # Website, Workspace and educational resources
├── apps/
│   ├── mobile/       # Android application and scientific modules
│   ├── mobile-web/   # Progressive web application
│   └── server/       # Distributed compute agent
├── ai/local/         # Experimental local AI
├── experimental/    # Early application prototypes
├── docs/            # Architecture, products and recovery notes
├── LICENSE
├── SECURITY.md
└── README.md
```

## Getting started

- Browse the [technical documentation](docs/README.md) and [recovery notes](docs/SOURCE_RECOVERY_2026-12-25.md).
- Clone the repository and select the recovery branch to inspect this snapshot:

```bash
git clone https://github.com/BioinformaticaUDESC/LABIO.NETWORK.git
cd LABIO.NETWORK
git switch recovery/ecosystem-20261225
```

- Inspect [backend dependencies](backend/requirements.txt), [mobile package configuration](apps/mobile/package.json) and [server module configuration](apps/server/go.mod).
- Use isolated development environments and separate test databases. Do not point development migrations or test jobs at production infrastructure.

Complete installation guides, environment templates, native dependency reconstruction and clean-checkout build validation are pending. The server download archive is excluded from this snapshot.

## Scientific integrity and security

LABIO.NETWORK aims to support traceable scientific execution through versioned applications, input and artifact hashes, execution parameters and validation records. These are design objectives whose implementation coverage must be assessed per component.

Sensitive clinical, genetic or identifiable human data should not be assigned to arbitrary volunteer devices. The proposed data classification and trust model are described in the [platform design](docs/architecture/original-platform-design.md).

LABIO Credits are intended for internal scientific resource accounting, not cryptocurrency. See the [original design](docs/architecture/original-platform-design.md) for the conceptual accounting and validation models.

See [SECURITY.md](SECURITY.md) for security reporting. The recovered snapshot passed a Gitleaks scan; this does not establish comprehensive security, privacy or licensing compliance.

## Roadmap

- Reconstruct native scientific dependencies and preserve local patches.
- Establish reproducible builds, automated tests and scientific benchmarks.
- Document API contracts, deployment and recovery procedures.
- Validate scheduling, isolation, result verification and provenance.
- Develop institutional federation and accelerator resource pools.
- Prepare versioned releases, citation metadata and a technical whitepaper.

Capacity projections and proposed accelerator acquisitions are not deployed inventory. See [accelerator roadmap](docs/infrastructure/accelerators-roadmap.md) and [capacity scenarios](docs/infrastructure/capacity-scenarios.md).

## Research and collaboration

LABIO.NETWORK welcomes academic collaboration in distributed systems, computational biology, scientific software engineering, heterogeneous computing and reproducibility. Consult the [technical references](docs/references.md) for the scientific and engineering foundations.

See [Authors](AUTHORS.md), [Contributing](CONTRIBUTING.md), [Governance](GOVERNANCE.md), [Roadmap](ROADMAP.md) and [Changelog](CHANGELOG.md). Cite the software using [CITATION.cff](CITATION.cff) and identify the relevant commit.

## License

The project-level license is [MIT](LICENSE). Third-party scientific software retains its respective licenses; the project license does not supersede those terms. See the [preliminary third-party inventory](THIRD_PARTY_NOTICES.md). Comprehensive redistribution review remains pending.

---

<div align="center">

**LABIO.NETWORK · Open Science · Distributed Computing · Scientific AI**

Universidade do Estado de Santa Catarina — UDESC

[labio.network](https://labio.network)

</div>
