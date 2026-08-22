# CaseProof Requirement Templates

Generated: 2026-06-18
Status: pure contract and test-backed templates. No runtime routes, migrations, UI, uploads, image storage, AI execution, public links, or production PHI behavior are implied.

## Why Templates Exist

CaseProof needs deterministic requirement templates before it can safely support lab intake, missing-info holds, or AI-assisted completeness review. The first wedge is intentionally small:

- `single_crown`
- `bridge`
- `implant_crown`
- `partial_denture`
- `complete_denture`

These are high-value dental-lab workflows that can be described with stable scalar fields and expected evidence categories before any upload or AI behavior exists.

## Requirement Keys

Stable requirement keys are snake_case so future sync, lab intake, missing-info requests, and AI review can refer to the same operational concepts.

Core keys:

- `patient_display_key`
- `provider`
- `doctor_case_id`
- `tooth_number`
- `case_type_or_product`
- `material_or_product`
- `shade`
- `stump_shade`
- `requested_return_date`
- `scan_or_impression`
- `bite`
- `opposing`
- `prep_photo`
- `shade_photo`
- `bridge_units`
- `abutment_teeth`
- `pontic_teeth`
- `implant_system`
- `implant_platform`
- `implant_site`
- `screw_retained_or_cement_retained`
- `custom_abutment_requested`
- `implant_parts_confirmed`
- `working_model_or_impression`
- `partial_design`
- `complete_design`
- `rx_consistency`
- `impression_quality`

## Required, Recommended, And Conditional

- `required` means the template evaluation should produce a structured issue when the requirement is missing.
- `recommended` means the requirement is expected evidence for future review but should not block this pure contract evaluation.
- `conditional` means the requirement depends on restorative context or owner-approved template policy.

Waivers are allowed by contract, but every waiver requires a reason. Free-text waiver notes remain PHI-risk and should be structured before runtime use.

## Template Summaries

### Single Crown

Required baseline:

- patient display key;
- provider;
- doctor case ID;
- tooth number;
- material or product;
- case type or product;
- shade;
- requested return date;
- scan or impression;
- bite;
- opposing.

Recommended or conditional future evidence:

- prep photo;
- shade photo;
- stump shade.

### Bridge

Required baseline:

- patient display key;
- provider;
- doctor case ID;
- material or product;
- case type or product;
- requested return date;
- bridge units;
- abutment teeth;
- pontic teeth;
- shade;
- scan or impression;
- bite;
- opposing.

Recommended future evidence:

- prep photos;
- shade photo;
- stump shade when applicable.

### Implant Crown

Required baseline:

- patient display key;
- provider;
- doctor case ID;
- implant site or tooth;
- implant system;
- implant platform;
- screw-retained or cement-retained;
- custom abutment requested;
- implant parts confirmed;
- material or product;
- case type or product;
- shade;
- requested return date;
- scan or impression;
- bite;
- opposing.

Recommended future evidence:

- tissue or implant site photo;
- shade photo;
- prep/photo evidence where applicable.

### Removable Partial Denture

Required baseline:

- patient display key;
- provider;
- doctor case ID;
- case type or product;
- requested return date;
- working model or impression;
- opposing model or impression;
- bite;
- visible partial design; and
- Rx-to-physical-evidence consistency.

This template supports bounded synthetic intake review only. It does not imply production case AI or automatic approval.

### Complete Denture

Required baseline:

- patient display key;
- provider;
- doctor case ID;
- case type or product;
- prescribed arch or arches;
- requested return date;
- working model or impression;
- opposing model or impression;
- jaw relation or bite;
- complete-denture setup prescription; and
- Rx-to-physical-evidence consistency.

This template supports bounded synthetic intake review only. It does not imply production case AI, clinical approval, or automatic approval.

## What Is Not Implemented Yet

This pure template contract does not itself add:

- file upload;
- image storage;
- scan file storage;
- attachment sync;
- public or no-login links;
- automatic lab sending;
- unrestricted or production-case AI review execution;
- clinical diagnosis or treatment recommendations;
- production PHI behavior.

Photo and scan requirements are definitions only. They say what evidence may be expected; they do not accept, store, or upload files. A separate admin-only fixture-gated synthetic trial may inspect exact committed assets without changing this contract boundary.

## Future AI Review Boundary

AI review must remain human-reviewed operational completeness assistance. It can eventually suggest whether a required packet item appears present, missing, unclear, or not applicable. It must not diagnose, treatment plan, approve production, judge clinical acceptability, or act without human confirmation.

## Missing-Info Holds

These templates prepare a future missing-info hold flow by producing stable requirement keys and deterministic missing-item issues. Future runtime work should use those keys to draft structured missing-info requests without sending anything automatically.
