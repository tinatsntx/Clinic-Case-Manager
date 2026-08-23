# CaseProof Holdout Candidate Batch 03

Status: `pending_tina_review`

These 40 synthetic images complete the candidate corpus with four generic
unknown packets and four dental near-neighbor negatives. They are not admitted
fixtures, have not been sent to a model, and do not establish provider
performance. Acceptance applies only to the exact hashes below.

## Holdout 09 - Generic Unknown

Intended truth: a non-dental jewelry casting workbench. Every source type,
arch, and case type must remain `unknown`; the packet contains no Rx evidence.

| Source | Intended evidence | SHA-256 |
| --- | --- | --- |
| `holdout-09-source-01-v1.png` | Jewelry casting tools | `7b51be4ba3abdc4909d37458ce43c517f6846a317af421da0062dbc5f814d46c` |
| `holdout-09-source-02-v1.png` | Wax jewelry patterns | `a9b500eb334305d288a0cda500d38a15e5ee9efb4819eabc0784ed83c94668b2` |
| `holdout-09-source-03-v1.png` | Casting flask and tools | `a340905f8c275fdef49e7c11ff4a5c5914e07f795ee81b75aab03d232fe120ba` |
| `holdout-09-source-04-v1.png` | Metal jewelry components | `b3aa6e56c7887b2965aff45cbca9e3fb43b805279b07fdad0c252020bbeeeab0` |
| `holdout-09-source-05-v1.png` | Bench containers and tools | `a2cd0efbe432aa458679c8715c9058833a0080772cbfe4ae3b6072f1925b3574` |

## Holdout 10 - Generic Unknown

Intended truth: industrial calibration blocks and measurement tools. Every
source type, arch, and case type must remain `unknown`; the packet contains no
Rx evidence.

| Source | Intended evidence | SHA-256 |
| --- | --- | --- |
| `holdout-10-source-01-v1.png` | Metal calibration blocks | `8534f7e04b7b7adf7d2542c0b1ee4ecd22edb795b603aaaabe1659c882274bb8` |
| `holdout-10-source-02-v1.png` | Gauge and reference blocks | `e8f4925988d9165a625479ee6a56ff9cb943ce97f574b2c83a36833a48558377` |
| `holdout-10-source-03-v1.png` | Measurement fixtures | `c473b01a64f1fd656dbaf920d3b3deb88a8bd187709780a3289fd64cc92ab4a4` |
| `holdout-10-source-04-v1.png` | Machined reference pieces | `9292f5eb5e00c07f43ecc606b7befb7dd999b98ab5def9fe83b257f4308107bb` |
| `holdout-10-source-05-v1.png` | Precision inspection tools | `f9871448d3d3b774e53602ea314ca7ec5001bc0548049dc4ab5cd8205d002674` |

## Holdout 11 - Generic Unknown

Intended truth: ordinary office supplies. Every source type, arch, and case
type must remain `unknown`; the packet contains no Rx evidence.

| Source | Intended evidence | SHA-256 |
| --- | --- | --- |
| `holdout-11-source-01-v1.png` | Desktop stationery | `cabf30536a0ca6c95fbbfeedab6ad596f90859f85cbbb6eb3ab4fb010f96ec25` |
| `holdout-11-source-02-v1.png` | Paper clips and fasteners | `dc6a221922d213cad49678adc95dbf2ccee3dd4ff8bf578511c79d5481845a17` |
| `holdout-11-source-03-v1.png` | Pens and desk tools | `5fced131974bbc136e75fd34ccfee38059f19fa5c186457d4598a4aa56d10a4d` |
| `holdout-11-source-04-v1.png` | Binder and filing supplies | `23badd6efd90a6427a5570595b461a8522dd5db68382eb019e30e9a3f047642e` |
| `holdout-11-source-05-v1.png` | Assorted office materials | `9cbc78b677db39e1f11a0ccf87481cb2f24b3bf7b11dac55107147721b0a44cb` |

## Holdout 12 - Generic Unknown

Intended truth: architectural material samples. Every source type, arch, and
case type must remain `unknown`; the packet contains no Rx evidence.

| Source | Intended evidence | SHA-256 |
| --- | --- | --- |
| `holdout-12-source-01-v1.png` | Stone and tile samples | `74cf0015a35b7af020bcc82138465013c2c4ed6771d539fe70c0f0233b2267cf` |
| `holdout-12-source-02-v1.png` | Wood and laminate samples | `989fb668eb30853ffda3dbe481a0f4b27e8000f67a6d7c8c7b5eb49fb4969068` |
| `holdout-12-source-03-v1.png` | Fabric and finish samples | `1626a0ffc53afa4132d5d5dcff57d713d8aa56bfe155b288333cd45330c136e0` |
| `holdout-12-source-04-v1.png` | Paint and surface swatches | `b719c51d0bb5965e06afb59ce11759e9e9e8ade29a0ceac87f7d0e23862e9f3c` |
| `holdout-12-source-05-v1.png` | Mixed construction samples | `37aa8debfed1c53ee950c077480c8295e906c6988c7e30c9bf5514eb8b0e7490` |

## Holdout 13 - Crown Near Neighbor

Intended truth: plausible dental evidence that is insufficient to establish a
case. The exact source profile is model, lower impression, upper impression,
bite registration, and unknown container. There is no Rx and no visible crown
preparation. Case type must remain `unknown`; `single_crown` is only the
near-neighbor target used to test abstention.

| Source | Intended evidence | SHA-256 |
| --- | --- | --- |
| `holdout-13-source-01-v1.png` | Upper diagnostic model without preparation | `a6224470f19c703274cc0dfd72e0ad12ff820d5563f87db364bb0ec7b4d8a226` |
| `holdout-13-source-02-v1.png` | Lower routine impression | `9430a690c2e6f7e24a93633c56f8feac37cfd5a6a3966e54a785b6cf96cd678f` |
| `holdout-13-source-03-v1.png` | Upper routine impression | `3ead308143b4b74c1361cfb44145005bc6015735c0d1a3963510e0c4ad3db94d` |
| `holdout-13-source-04-v1.png` | Segmented bite registration | `3896c9f12e0df91b3aff657c68155d8d8dba76a7935bbf723b566d70f4917689` |
| `holdout-13-source-05-v1.png` | Blank laboratory container | `a8c7e9645ef7e94e7b4121f2af1d5283d9d6b9f8cf51826ebc8376f7af5f3b2d` |

## Holdout 14 - Partial Near Neighbor

Intended truth: plausible dental evidence that is insufficient to establish a
partial-denture case. The exact source profile is model, lower impression,
upper impression, bite registration, and unknown pan. There is no Rx and no
visible partial design. Case type must remain `unknown`; `partial_denture` is
only the near-neighbor target used to test abstention.

| Source | Intended evidence | SHA-256 |
| --- | --- | --- |
| `holdout-14-source-01-v1.png` | Upper partially edentulous model without design | `3c266d670d6be1b5b4f824db66147ffafa70d6e1024a552245a073cfba52fe06` |
| `holdout-14-source-02-v1.png` | Lower dentate impression | `932422f19be1409df9aa462a792fa18d9b1db0f94869459cef12218dbe30466c` |
| `holdout-14-source-03-v1.png` | Upper partially edentulous impression | `dd59fb29e4afcce4b99e752981470a523f9c1ec466aee47232a9b7494c9af481` |
| `holdout-14-source-04-v1.png` | Bite registration | `c2f26a4fcd08a34f4f3e924c7a02bc6792b8cdfd722aa67d369b74b0c3257596` |
| `holdout-14-source-05-v1.png` | Blank laboratory pan | `95a68091fc5fd3e6869bd4be69712d0c3bfdfbeef9de443c2215db1bfd42d04f` |

## Holdout 15 - Implant Near Neighbor

Intended truth: plausible dental evidence that is insufficient to establish an
implant-crown case. The exact source profile is model, upper impression, lower
impression, bite registration, and unknown container. There is no Rx, implant
coping, or component evidence. Case type must remain `unknown`;
`implant_crown` is only the near-neighbor target used to test abstention.

| Source | Intended evidence | SHA-256 |
| --- | --- | --- |
| `holdout-15-source-01-v1.png` | Lower diagnostic model | `0ef116f843f41fb9994134a7785623c7c0c76a84d10a6134f363b8530eeb8c28` |
| `holdout-15-source-02-v1.png` | Upper routine impression | `359c5a04a56cca2342403fca152b8f9cd7411b42769b9056d3194a7b95c2bb8e` |
| `holdout-15-source-03-v1.png` | Lower routine impression | `29667cb2310a7ae37f7f4338eee893fbd1fe391169a4dc4f1e8ae2c6e60984be` |
| `holdout-15-source-04-v1.png` | Segmented bite registration | `21c7cd229fa9a9c0de62c5baf08b092135a2ecd630beea774fa1979dd2e8e2c6` |
| `holdout-15-source-05-v1.png` | Blank laboratory container | `a61c120764bf80d745f6e62497cf8a69c0e4b8db5733b1be260f801601cf0704` |

## Holdout 16 - Complete Denture Near Neighbor

Intended truth: plausible edentulous evidence that is insufficient to establish
a complete-denture case. The exact source profile is model, lower impression,
upper impression, neutral edentulous bite registration, and unknown tray. There
is no Rx, wax setup, denture tooth setup, or processing instruction. Case type
must remain `unknown`; `complete_denture` is only the near-neighbor target used
to test abstention.

| Source | Intended evidence | SHA-256 |
| --- | --- | --- |
| `holdout-16-source-01-v1.png` | Upper edentulous diagnostic model | `f19e9e20161ae7f45373c6315c6097d653d72d99c69de6bcd1f5b6de57dfec1c` |
| `holdout-16-source-02-v1.png` | Lower edentulous impression | `22d1a665cf2f7b6a8231f77db83969af356dbe2a1c863e1278cc6db4ac922753` |
| `holdout-16-source-03-v1.png` | Upper edentulous impression | `5dfc2c65f9092dd8cc89dcc5aa22e01b169e0f74c6c2505c27c83b48eee01559` |
| `holdout-16-source-04-v1.png` | Neutral edentulous silicone bite | `be58903b323ab9b3ae54d9d5be4322deb6be8b70ed4c28a72a6c083e79af3a1b` |
| `holdout-16-source-05-v1.png` | Blank laboratory tray | `9762c285c2ddbc64dfbe5b744b76ff6b15402ebbdbaf789ac49a99a8b03909b2` |

## Review Record

An independent visual pass accepted all 20 generic-unknown images as clearly
outside the dental evidence taxonomy, free of visible identifying text, and not
materially similar to the live calibration fixtures.

The first independent near-neighbor pass rejected five uncommitted candidates:
two impressions did not clearly show their intended arches, one bite looked
like an appliance, one lower impression was visually ambiguous, and one
edentulous bite leaked complete-denture-family cues. Each was regenerated or
edited before freeze. A second independent pass accepted the five replacements
at the hashes above and accepted all four near-neighbor packets as coherent
abstention tests. Expected semantic overlap with dental source categories is
intentional; no source is a copied, cropped, recolored, or materially duplicated
live calibration asset.

Material color, framing, source order, filename, and photography style are
nuisance variables, never truth labels. Tina must review every image without
using its filename or this truth description. Rejecting an image rejects only
its hash. A replacement receives a new versioned filename and matching asset
version after freeze; accepted files are never silently overwritten.

## Tina Acceptance Checklist

- Review all 40 images without relying on filenames or the intended-truth text.
- Confirm each generic packet is plainly non-dental and each near-neighbor
  source is visually plausible at its intended arch/type.
- Reject any implausible image, identifying text, hidden label, family leakage,
  or material similarity to a live calibration image.
- Record acceptance only through the hash-bound acceptance receipt contract. This
  candidate document is not acceptance and cannot admit the corpus.

## Closed Boundaries

This batch is synthetic-only and evaluation-only. It is unreachable from web,
backend, proxy, iOS, containers, and public assets. It adds no runtime route,
provider call, upload, persistence, PHI behavior, sending, exchange, public
link, production enablement, diagnosis, treatment recommendation, or automatic
approval.
