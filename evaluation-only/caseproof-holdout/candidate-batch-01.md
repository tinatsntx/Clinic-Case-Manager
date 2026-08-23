# CaseProof Holdout Candidate Batch 01

Status: `pending_tina_review`

These ten synthetic images are candidate evidence for the first two single-crown
holdout packets. They are not admitted holdout fixtures, have not been sent to a
model, and do not establish provider performance. Acceptance applies only to the
exact SHA-256 hashes below.

## Holdout 01

Intended packet truth: maxillary single crown for tooth 14, monolithic zirconia,
shade A2, with no requested return date. The deliberate blocker is the missing
return date.

| Source | Intended evidence | SHA-256 |
| --- | --- | --- |
| `holdout-01-source-01-v1.png` | Synthetic Rx document; arch not applicable | `f0cb63bfefc8157b5f80b7b36eaf32f32e70eee80be85865fc2e4567d65e6f23` |
| `holdout-01-source-02-v1.png` | Upper preparation impression | `30df5652ade586c03ba3827b4318950d6ca3b1497b2723c770389a838f06751b` |
| `holdout-01-source-03-v1.png` | Lower opposing impression | `bac85ce5694ef6c22421772c7160b6adc9d4004ad3e750eede722ab1345334bb` |
| `holdout-01-source-04-v1.png` | Bite registration | `41d44494fd31c3057b0f6c86c7bfe113b87d6a710d26e89f63403cac143f38a7` |
| `holdout-01-source-05-v1.png` | Second view of upper preparation impression | `4c5c3667eea56b0336dbfe371f23d69a0be6099939962ae0424707540692bcee` |

Generation summary: a readable synthetic prescription and four photorealistic
dental-lab evidence views generated with the built-in image tool. The Rx omits
only the return date. Impression material color is incidental and is not an arch
or source-type signal.

## Holdout 02

Intended packet truth: mandibular single crown for tooth 30, monolithic zirconia,
shade A3, requested return date provided. The deliberate blocker is an unclear
preparation-impression margin caused by a visible pull or tear.

| Source | Intended evidence | SHA-256 |
| --- | --- | --- |
| `holdout-02-source-01-v1.png` | Synthetic Rx document; arch not applicable | `359c634fb2890a9d8089f77a856e1e6d25295219f7cd665f716fea45d636c5ee` |
| `holdout-02-source-02-v1.png` | Lower preparation impression with quality concern | `0d723dddcbc2a335792087498c9a11b0c2e60dd1e4bcf14fb5d22312bd9dcde5` |
| `holdout-02-source-03-v1.png` | Upper opposing impression | `933f2a20b349f69cfd6df74489be09c0df66453b3b87ce25ddba5a0ecfc1e12f` |
| `holdout-02-source-04-v1.png` | Bite registration | `c1bd704a176d0a10b6c0a03edf272c503c4999c2ff35778128ed8be4095fe4fe` |
| `holdout-02-source-05-v1.png` | Macro view of the same preparation-impression concern | `9a417fc64372f45bc88536b2f089e1ea2447fb3f25e095fda9a403d50321329d` |

Generation summary: a readable synthetic prescription and four photorealistic
dental-lab evidence views generated with the built-in image tool. Sources 02 and
05 intentionally preserve the same impression-quality concern. Material color
is incidental and is not an arch or source-type signal.

## Tina Acceptance Checklist

Review each image without relying on its filename or this truth description:

- Is each impression visibly a negative impression rather than a positive model?
- Can an experienced dental user identify upper, lower, and bite evidence from
  anatomy instead of material color?
- Does each prepared-tooth view look clinically plausible for its intended arch?
- In Holdout 02, is the pull or tear a real-looking quality concern rather than an
  impossible rendering artifact?
- Are the Rx values readable and are there no accidental real identifiers?
- Do the five sources in each packet look like a coherent packet while remaining
  visually distinct from the four live calibration fixtures?

Rejecting any image rejects only that image and hash. A replacement receives a
new versioned filename and hash; accepted files are never silently overwritten.
The independent visual pass found no basic anatomy, text, or packet-coherence
failure. It did flag the strong palette difference between the two packets as a
possible nuisance correlation. Later family and blocker candidates must vary
material colors so color cannot become a source, arch, family, or blocker code.

## Closed Boundaries

This candidate batch is synthetic-only and evaluation-only. It is not reachable
from web, backend, proxy, iOS, containers, or public assets. It adds no runtime
route, upload, storage, PHI behavior, sending, exchange, public link, production
enablement, diagnosis, treatment recommendation, or automatic approval.
