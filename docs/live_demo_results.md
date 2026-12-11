# Live demo results

- Run at: 2026-12-11T20:57:25+00:00
- Model: `openai/gpt-oss-120b`
- Backend: http://127.0.0.1:8000

## 1. Product lookup: Which NVIDIA Jetson module offers the highest AI performance?

- HTTP 200 in **2.62 s**
- Intent: `rank` | grounding: `verified` (attempts 2) | checks: ['citations_resolve', 'numbers_in_evidence', 'unverified_not_presented_as_match']
- Understanding: `{"intent": "rank", "product_names": [], "requirements": {"category": ["module"], "platform": "Jetson"}, "rank_by": ["ai_tops", "fp4_tflops"], "order": "desc", "limit": 3}`

**Answer (exact):**

```text
**Answer**
Jetson AGX Thor T5000 offers the highest AI performance, with a maximum AI performance of 1,035 TOPS [1] and the top FP4 AI performance of 2,070 TFLOPS [2].

**Key specifications**
- Max AI Performance (TOPS): 1,035 TOPS [1]
- Max FP4 AI Performance (TFLOPS): 2,070 TFLOPS [2]

**Explanation**
The ranking lists Jetson AGX Thor T5000 as rank 1 for both AI performance (TOPS) and FP4 AI performance (TFLOPS), surpassing the next modules (Jetson T4000 at 600 TOPS [3] and Jetson AGX Orin 64GB at 275 TOPS [4]).

**Limitations**
- Jetson AGX Thor T5000: the Max AI Performance (TOPS) figure has no precision/sparsity basis stated in its datasheet.
- Jetson T4000: the Max AI Performance (TOPS) figure has no precision/sparsity basis stated in its datasheet.
- 2 product(s) in scope list no AI performance (TOPS) figure and are not ranked by it.
- 9 product(s) in scope list no FP4 AI performance (TFLOPS) figure and are not ranked by it.
- Each metric is ranked separately; INT8/other TOPS, FP4 TFLOPS and FP32 TFLOPS are different measures and are never converted or merged into one ranking.
- [Ambiguous] Jetson AGX Thor T5000: 'Max AI Performance (TOPS)' = 1,035 TOPS has no stated precision (INT8/FP4/...) or sparse/dense basis.
- [Ambiguous] Jetson T4000: 'Max AI Performance (TOPS)' = 600 TOPS has no stated precision (INT8/FP4/...) or sparse/dense basis.
- [Ambiguous] Jetson AGX Orin 64GB: Table lists 'Max AI Performance (TOPS)' = 275 TOPS without a precision/sparsity basis; the summary qualifies it as '275 INT8 TOPS (sparse)'. Use the summary wording for precision/sparsity.

**Sources**
[1] NVIDIA_Jetson_AGX_Thor_T5000_datasheet.pdf, page 1 - Max AI Performance (TOPS): 1,035 TOPS
[2] NVIDIA_Jetson_AGX_Thor_T5000_datasheet.pdf, page 1 - Max FP4 AI Performance (TFLOPS): 2,070 TFLOPS
[3] NVIDIA_Jetson_T4000_datasheet.pdf, page 1 - Max AI Performance (TOPS): 600 TOPS
[4] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Max AI Performance (TOPS): 275 TOPS
```

**Citations:**

- [1] NVIDIA_Jetson_AGX_Thor_T5000_datasheet.pdf, page 1 - Max AI Performance (TOPS): 1,035 TOPS
- [2] NVIDIA_Jetson_AGX_Thor_T5000_datasheet.pdf, page 1 - Max FP4 AI Performance (TFLOPS): 2,070 TFLOPS
- [3] NVIDIA_Jetson_T4000_datasheet.pdf, page 1 - Max AI Performance (TOPS): 600 TOPS
- [4] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Max AI Performance (TOPS): 275 TOPS

**Limitations:**

- Jetson AGX Thor T5000: the Max AI Performance (TOPS) figure has no precision/sparsity basis stated in its datasheet.
- Jetson T4000: the Max AI Performance (TOPS) figure has no precision/sparsity basis stated in its datasheet.
- 2 product(s) in scope list no AI performance (TOPS) figure and are not ranked by it.
- 9 product(s) in scope list no FP4 AI performance (TFLOPS) figure and are not ranked by it.
- Each metric is ranked separately; INT8/other TOPS, FP4 TFLOPS and FP32 TFLOPS are different measures and are never converted or merged into one ranking.
- [Ambiguous] Jetson AGX Thor T5000: 'Max AI Performance (TOPS)' = 1,035 TOPS has no stated precision (INT8/FP4/...) or sparse/dense basis.
- [Ambiguous] Jetson T4000: 'Max AI Performance (TOPS)' = 600 TOPS has no stated precision (INT8/FP4/...) or sparse/dense basis.
- [Ambiguous] Jetson AGX Orin 64GB: Table lists 'Max AI Performance (TOPS)' = 275 TOPS without a precision/sparsity basis; the summary qualifies it as '275 INT8 TOPS (sparse)'. Use the summary wording for precision/sparsity.

## 2. Product comparison: Compare Jetson Orin NX 16GB and AGX Orin 64GB

- HTTP 200 in **4.25 s**
- Intent: `compare` | grounding: `verified` (attempts 2) | checks: ['citations_resolve', 'numbers_in_evidence', 'unverified_not_presented_as_match']
- Understanding: `{"intent": "compare", "product_names": ["Jetson Orin NX 16GB", "AGX Orin 64GB"], "requirements": {}, "rank_by": [], "order": "desc", "limit": 3}`

**Answer (exact):**

```text
**Answer**
Jetson Orin NX 16 GB uses a lower power envelope (10–25 W) [1] and provides less AI performance (100 TOPS) [2] than Jetson AGX Orin 64 GB (15–60 W) [3] with 275 TOPS [4].

**Key specifications**
- Power envelope: 10–25 W [1] vs 15–60 W [3]
- Memory: 16 GB [5] vs 64 GB [6]
- Memory bandwidth: 102 GB/s [7] vs 204.8 GB/s [8]
- CPU cores: 8 [9] vs 12 [10]
- Tensor cores: 32 [11] vs 64 [12]
- GPU CUDA cores: 1,024 [13] vs 2,048 [14]
- Max FP32 TFLOPS: 1.88 TFLOPS [15] vs 5.3 TFLOPS [16]
- Form factor: 260‑pin SO‑DIMM (69.6x45mm) [17] vs 699‑pin B2B (100x87mm) [18]

**Explanation**
The Orin NX module is smaller, consumes less power, and has lower compute resources across CPU, GPU, and AI performance metrics, making it suitable for edge devices with tighter power and size constraints. The AGX Orin module offers substantially higher memory, bandwidth, and processing capability for more demanding AI workloads.

**Limitations**
- 'Max AI Performance (TOPS)' is not directly comparable: Precision/sparsity basis differs or is not stated: NVIDIA_Jetson_Orin_NX_16GB: not stated; NVIDIA_Jetson_AGX_Orin_64GB: 275 INT8 TOPS (sparse)
- 4 conflict/ambiguity flag(s) apply to the compared values (listed below the table header).
- [Ambiguous] Jetson Orin NX 16GB: 'Max AI Performance (TOPS)' = 100 TOPS has no stated precision (INT8/FP4/...) or sparse/dense basis.
- [Ambiguous] Jetson Orin NX 16GB: Table lists 'Max AI Performance, Super mode (TOPS)' = 157 TOPS without a precision/sparsity basis; the summary qualifies it as '157 INT8 TOPS (Super mode)'. Use the summary wording for precision/sparsity.
- [Ambiguous] Jetson Orin NX 16GB: Summary power '10–40W' equals the Super-mode envelope (10–40 W); base mode is 10–25 W.
- [Ambiguous] Jetson AGX Orin 64GB: Table lists 'Max AI Performance (TOPS)' = 275 TOPS without a precision/sparsity basis; the summary qualifies it as '275 INT8 TOPS (sparse)'. Use the summary wording for precision/sparsity.

**Sources**
[1] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Power Envelope: 10–25 W
[2] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Max AI Performance (TOPS): 100 TOPS
[3] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Power Envelope: 15–60 W
[4] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Max AI Performance (TOPS): 275 TOPS
[5] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Memory: 16 GB
[6] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Memory: 64 GB
[7] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Memory Bandwidth (GB/s): 102
[8] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Memory Bandwidth (GB/s): 204.8
[9] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - CPU Cores: 8
[10] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - CPU Cores: 12
[11] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Tensor Cores: 32
[12] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Tensor Cores: 64
[13] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - GPU CUDA Cores: 1,024
[14] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - GPU CUDA Cores: 2,048
[15] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Max FP32 TFLOPS: 1.88 TFLOPS
[16] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Max FP32 TFLOPS: 5.3 TFLOPS
[17] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Form Factor: 260-pin SO-DIMM (69.6x45mm)
[18] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Form Factor: 699-pin B2B (100x87mm)
```

**Citations:**

- [1] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Power Envelope: 10–25 W
- [2] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Max AI Performance (TOPS): 100 TOPS
- [3] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Power Envelope: 15–60 W
- [4] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Max AI Performance (TOPS): 275 TOPS
- [5] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Memory: 16 GB
- [6] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Memory: 64 GB
- [7] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Memory Bandwidth (GB/s): 102
- [8] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Memory Bandwidth (GB/s): 204.8
- [9] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - CPU Cores: 8
- [10] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - CPU Cores: 12
- [11] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Tensor Cores: 32
- [12] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Tensor Cores: 64
- [13] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - GPU CUDA Cores: 1,024
- [14] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - GPU CUDA Cores: 2,048
- [15] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Max FP32 TFLOPS: 1.88 TFLOPS
- [16] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Max FP32 TFLOPS: 5.3 TFLOPS
- [17] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Form Factor: 260-pin SO-DIMM (69.6x45mm)
- [18] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Form Factor: 699-pin B2B (100x87mm)

**Limitations:**

- 'Max AI Performance (TOPS)' is not directly comparable: Precision/sparsity basis differs or is not stated: NVIDIA_Jetson_Orin_NX_16GB: not stated; NVIDIA_Jetson_AGX_Orin_64GB: 275 INT8 TOPS (sparse)
- 4 conflict/ambiguity flag(s) apply to the compared values (listed below the table header).
- [Ambiguous] Jetson Orin NX 16GB: 'Max AI Performance (TOPS)' = 100 TOPS has no stated precision (INT8/FP4/...) or sparse/dense basis.
- [Ambiguous] Jetson Orin NX 16GB: Table lists 'Max AI Performance, Super mode (TOPS)' = 157 TOPS without a precision/sparsity basis; the summary qualifies it as '157 INT8 TOPS (Super mode)'. Use the summary wording for precision/sparsity.
- [Ambiguous] Jetson Orin NX 16GB: Summary power '10–40W' equals the Super-mode envelope (10–40 W); base mode is 10–25 W.
- [Ambiguous] Jetson AGX Orin 64GB: Table lists 'Max AI Performance (TOPS)' = 275 TOPS without a precision/sparsity basis; the summary qualifies it as '275 INT8 TOPS (sparse)'. Use the summary wording for precision/sparsity.

## 3. Technical filtering: Which products operate below -20°C?

- HTTP 200 in **1.29 s**
- Intent: `filter` | grounding: `verified` (attempts 1) | checks: ['citations_resolve', 'numbers_in_evidence', 'unverified_not_presented_as_match']
- Understanding: `{"intent": "filter", "product_names": [], "requirements": {"min_temp_c_lt": -20}, "rank_by": [], "order": "desc", "limit": 3}`

**Answer (exact):**

```text
**Answer**
- AIB-MN33-S1 operates down to -25 °C [1].
- Blox - MX1010-1 operates down to -25 °C [2].
- NRU-120S operates down to -25 °C [3].

**Key specifications**
- Min Operating Temp (device): -25 °C for each product (AIB-MN33-S1 [1]; Blox - MX1010-1 [2]; NRU-120S [3]).

**Explanation**
All three confirmed products meet the requirement of operating below -20 °C, though their operating range is conditional on power mode (AIB-MN33‑S1) or power mode and installed peripherals (NRU‑120S).

**Limitations**
- AIB-MN33-S1: Operating range is conditional: Depends on power mode.
- NRU-120S: Operating range is conditional: Depends on power mode, Depends on installed peripherals.
- 14 product(s) could not be verified for: Operates below -20 °C - the catalog has no value to confirm or rule them out (IGX Orin 700, IGX T5000, IGX Thor Developer Kit Mini, Jetson AGX Orin 32GB, Jetson AGX Orin 64GB, Jetson AGX Orin Industrial, Jetson AGX Thor T5000, Jetson AGX Xavier 32GB...). They are not confirmed matches.
- [Ambiguous] AIB-MN33-S1: Operating temperature range is conditional: Depends on power mode
- [Ambiguous] NRU-120S: Operating temperature range is conditional: Depends on power mode, Depends on installed peripherals

**Sources**
[1] Aetina_AIB_MN33_S1_datasheet.pdf, page 1 - Min Operating Temp (device): -25 °C
[2] AI_Blox_Blox_MX1010_1_datasheet.pdf, page 1 - Min Operating Temp (device): -25 °C
[3] Neousys_NRU_120S_datasheet.pdf, page 1 - Min Operating Temp (device): -25 °C
```

**Citations:**

- [1] Aetina_AIB_MN33_S1_datasheet.pdf, page 1 - Min Operating Temp (device): -25 °C
- [2] AI_Blox_Blox_MX1010_1_datasheet.pdf, page 1 - Min Operating Temp (device): -25 °C
- [3] Neousys_NRU_120S_datasheet.pdf, page 1 - Min Operating Temp (device): -25 °C

**Limitations:**

- AIB-MN33-S1: Operating range is conditional: Depends on power mode.
- NRU-120S: Operating range is conditional: Depends on power mode, Depends on installed peripherals.
- 14 product(s) could not be verified for: Operates below -20 °C - the catalog has no value to confirm or rule them out (IGX Orin 700, IGX T5000, IGX Thor Developer Kit Mini, Jetson AGX Orin 32GB, Jetson AGX Orin 64GB, Jetson AGX Orin Industrial, Jetson AGX Thor T5000, Jetson AGX Xavier 32GB...). They are not confirmed matches.
- [Ambiguous] AIB-MN33-S1: Operating temperature range is conditional: Depends on power mode
- [Ambiguous] NRU-120S: Operating temperature range is conditional: Depends on power mode, Depends on installed peripherals

## 4. Product recommendation: Recommend an industrial edge AI system supporting four GMSL2 camera inputs

- HTTP 200 in **0.87 s**
- Intent: `recommend` | grounding: `verified` (attempts 1) | checks: ['citations_resolve', 'numbers_in_evidence', 'unverified_not_presented_as_match']
- Understanding: `{"intent": "recommend", "product_names": [], "requirements": {"category": ["system"], "min_gmsl_inputs": 4}, "rank_by": [], "order": "desc", "limit": 3}`

**Answer (exact):**

```text
**Answer**
The EAC-2100 system meets the requirement for four GMSL2 camera inputs.

**Key specifications**
- Manufacturer: Vecow [1]
- GMSL Camera Inputs: 4 [2]

**Explanation**
EAC-2100 is the only confirmed match; it is listed as a complete system and explicitly provides four GMSL camera inputs, satisfying the request. The other listed systems lack verified GMSL input information and are therefore not confirmed matches.

**Limitations**
- AIB-MN33-S1: could not verify GMSL Camera Inputs >= 4 from the catalog - not a confirmed match.
- Blox - MX1010-1: could not verify GMSL Camera Inputs >= 4 from the catalog - not a confirmed match.

**Sources**
[1] Vecow_EAC_2100_datasheet.pdf, page 1 - Manufacturer: Vecow
[2] Vecow_EAC_2100_datasheet.pdf, page 1 - GMSL Camera Inputs: 4
```

**Citations:**

- [1] Vecow_EAC_2100_datasheet.pdf, page 1 - Manufacturer: Vecow
- [2] Vecow_EAC_2100_datasheet.pdf, page 1 - GMSL Camera Inputs: 4

**Limitations:**

- AIB-MN33-S1: could not verify GMSL Camera Inputs >= 4 from the catalog - not a confirmed match.
- Blox - MX1010-1: could not verify GMSL Camera Inputs >= 4 from the catalog - not a confirmed match.

## 5. Unanswerable query: What is the price of Jetson AGX Orin 64GB?

- HTTP 200 in **0.85 s**
- Intent: `spec_lookup` | grounding: `verified` (attempts 1) | checks: ['citations_resolve', 'numbers_in_evidence', 'unverified_not_presented_as_match']
- Understanding: `{"intent": "spec_lookup", "product_names": ["Jetson AGX Orin 64GB"], "attribute": "price", "requirements": {}, "rank_by": [], "order": "desc", "limit": 3}`

**Answer (exact):**

```text
**Answer** - The catalog does not provide a price for the Jetson AGX Orin 64GB.

**Key specifications** - None available for price.

**Explanation** - The catalog lists many technical attributes for this product but explicitly notes that price information is not included.

**Limitations**
- The catalog has no 'price' for Jetson AGX Orin 64GB. Attributes available for it: CPU Cores, Compute Module Families, Compute Platforms, Device Type, Form Factor, GPU Architecture, GPU CUDA Cores, Max AI Performance (TOPS), Max FP32 TFLOPS, Memory, Memory Bandwidth (GB/s), Memory Type, Module Max TTP Temperature, NVDLA Engines....
```

**Citations:**

- none

**Limitations:**

- The catalog has no 'price' for Jetson AGX Orin 64GB. Attributes available for it: CPU Cores, Compute Module Families, Compute Platforms, Device Type, Form Factor, GPU Architecture, GPU CUDA Cores, Max AI Performance (TOPS), Max FP32 TFLOPS, Memory, Memory Bandwidth (GB/s), Memory Type, Module Max TTP Temperature, NVDLA Engines....

