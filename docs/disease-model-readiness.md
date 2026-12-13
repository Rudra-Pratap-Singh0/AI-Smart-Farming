# Crop disease image analysis: model readiness gate

This document defines the evidence required before a vision model can be connected to the existing leaf-image intake endpoint. The endpoint currently records an intake request only. Passing this gate is a prerequisite for model integration; it is not evidence that the current application diagnoses disease.

## 1. Dataset admission

Every image must have a stable image ID and documented right to use it. Keep the original image bytes outside the application repository and record a checksum so labels and evaluation results can be traced to an immutable image.

Required annotation fields:

| Field | Requirement |
| --- | --- |
| `image_id` | Stable, non-identifying ID; no farmer name, phone, or account ID |
| `image_sha256` | Checksum of the original image |
| `crop` | Crop and, when known, variety/cultivar |
| `label` | Expert-reviewed condition class, including `healthy` and `uncertain/other` |
| `label_source` | Reviewer role or institution and review date; do not put personal contact details here |
| `region` | Coarse growing region only; avoid exact field coordinates |
| `growth_stage` | Known stage or `unknown` |
| `capture_context` | Device class, lighting, distance, and whether the image is field or controlled |
| `consent_or_license` | Source, permitted uses, and evidence/reference for the right to use the image |
| `group_id` | Non-identifying farm/plant/session group used to keep related images in one data split |
| `split` | `train`, `validation`, or `test`, assigned by group rather than by individual image |

Reject images with unknown usage rights, missing crop/label, untraceable expert review, or a split that puts images from the same plant, farm, or capture session in both training and evaluation data. Keep an audit log for label changes.

## 2. Coverage review

Before training, publish a dataset card with counts by crop, condition, healthy/uncertain class, region, growth stage, capture context, and split. Identify underrepresented groups and known collection bias. Do not claim regional or crop coverage that the dataset card does not support. The independent test set must represent intended field use, including ordinary variation in lighting, backgrounds, devices, and symptom severity.

An agronomy reviewer must approve the class taxonomy and label protocol. Ambiguous images should be marked uncertain or excluded from supervised class labels; they must not be forced into a confident disease class.

## 3. Evaluation report

Freeze the label taxonomy, model version, preprocessing, operating thresholds, and acceptance targets before opening the test results. Keep the test set untouched during model selection.

The report must include:

- Per-class precision, recall, F1, support, and a confusion matrix; include macro averages so common classes do not hide weak rare-class performance.
- Results by crop and available region, growth stage, capture context, and symptom severity, with sample counts and uncertainty intervals.
- Calibration results for any displayed confidence, plus the exact meaning of that confidence. A model score must not be described as the probability that a plant has a disease unless that interpretation is validated.
- An abstention analysis: coverage versus error as the confidence threshold changes, and the share of images routed to a clearer-photo request or expert review.
- A comparison to the agreed baseline and a record of failed cases, including healthy leaves incorrectly flagged as diseased and serious conditions missed.
- Reproducible dataset version/checksum, split manifest, code revision, model artifact checksum, and evaluation environment.

Acceptance targets are intentionally not hard-coded here. An agronomy owner and product owner must set class-specific targets and the permitted error trade-offs before model evaluation; the held-out results must satisfy them in each claimed deployment scope, not only in an overall average.

## 4. Farmer-facing release gate

Until all admission, coverage, and evaluation requirements pass review:

- Keep image intake labeled as pending analysis; do not show disease classes or confidence from a demo rule or unreviewed model.
- Any future low-confidence, out-of-scope, or unsupported-crop input must abstain and ask for a clearer image or local expert review.
- Do not turn an image result into pesticide, fertilizer, or treatment instructions. Show safe scouting guidance and direct farmers to a qualified local advisor and official product labels.
- Show the supported crops/conditions, limits, model version, and review status with the result. Preserve the existing indication that image intake is not a diagnosis.
- Obtain privacy/security review for image retention, access, consent, and deletion before retaining training images or sending images to an external inference service.

## 5. Current blocker and next action

No labeled representative dataset or approved class taxonomy is currently present in this repository. FR-33 model training and inference therefore remain blocked. The next project action is to select an initial crop/region scope, obtain documented image rights, and assemble expert-reviewed labels; implementation must resume only after the dataset card and acceptance targets can be reviewed.
