# 00 Governance (L0 context)

Rules that apply to every agent and every change. Load this folder before acting.

## Files

- [operating-rules.md](operating-rules.md): ownership, evidence labels, ICM loading, change discipline.
- [security-policy.md](security-policy.md): secrets, authentication, authorization, data handling, reporting.
- [documentation-standards.md](documentation-standards.md): naming, structure, link style, line limits, plain English.
- [migration-map.md](migration-map.md): how existing project knowledge maps into this ICM tree.

## Load when

- Starting any task: `operating-rules.md` and the relevant rule in `security-policy.md`.
- Writing or moving docs: `documentation-standards.md`.
- Tracing where old knowledge moved: `migration-map.md`.

## Ownership

| Topic | Owner file |
| --- | --- |
| Rules of engagement | `operating-rules.md` |
| Security non-negotiables | `security-policy.md` |
| File and writing standards | `documentation-standards.md` |
| Source-to-ICM mapping | `migration-map.md` |

## Boundaries

- This folder does not describe features or architecture. Point to `04-project-context` or `05-architecture`.
- Application code is owned outside this directory. Agents edit it only under `06-workflows`.
- The archive baseline for this tree is [11-archive/2026-12-26-icm-adoption-baseline.md](../11-archive/2026-12-26-icm-adoption-baseline.md).
