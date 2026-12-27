# LABIO Server v0.6.0 — Dev.26

Status: experimental financial subsystem.

## Implemented

- Exact decimal pricing.
- Differentiated GPU, CPU and NPU reward weights.
- Compute availability and execution pricing.
- Storage availability and usage pricing.
- Transactional wallet reservations.
- Verified execution settlement.
- Full and partial refunds.
- Fractional credit accumulation.
- Idempotent financial operations.
- PostgreSQL exclusion constraints for overlapping metering intervals.

## Validation

- Python pricing regression: PASS.
- Wallet tests: 14 PASS.
- Settlement tests: 16 PASS.
- Fractional accrual tests: 12 PASS.
- Concurrent reservations: 16 requests, 10 accepted.
- Concurrent refunds: 16 requests, one actual refund.
- Credit conservation: PASS in tested execution scenarios.

## Outstanding requirements

- Independent result and resource metering verification.
- Historical beneficiary binding.
- Concurrent settlement and accrual testing.
- Explicit issuance budgets and storage funding.
- Cross-category double-reward prevention.
- Legacy scheduler billing exclusion.
- Production database migration validation.
- End-to-end integration.

Pricing coefficients are experimental and require calibration.

No production migration, real credit issuance or remote
execution activation has been performed.
