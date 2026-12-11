# Live demo results

- Run at: 2026-12-11T22:52:04+00:00
- Model: `openai/gpt-oss-120b`
- Backend: http://127.0.0.1:8000

## 1. Product lookup: Which NVIDIA Jetson module offers the highest AI performance?

- HTTP 200 in **2.55 s**
- Intent: `rank` | grounding: `verified` (attempts 2) | checks: ['citations_resolve', 'numbers_in_evidence', 'unverified_not_presented_as_match']
- Understanding: `{"intent": "rank", "product_names": [], "requirements": {"category": ["module"], "platform": "Jetson"}, "rank_by": ["ai_tops", "fp4_tflops"], "order": "desc", "limit": 3}`

**Answer (exact):**

~~~~text
**Answer**
Jetson AGX Thor T5000 provides the highest AI performance, with a maximum AI performance of 1,035 TOPS [1] and the highest FP4 AI performance of 2,070 TFLOPS [2].

**Key specifications**
- Max AI Performance (TOPS): 1,035 TOPS (basis not stated) [1]
- Max FP4 AI Performance (TFLOPS): 2,070 TFLOPS [2]
- Next‑highest TOPS: Jetson T4000 at 600 TOPS [3]
- Next‑highest FP4 TFLOPS: Jetson T4000 at 1,200 TFLOPS [4]

**Explanation**
The ranking lists Jetson AGX Thor T5000 as rank 1 for both TOPS and FP4 TFLOPS, surpassing Jetson T4000 and Jetson AGX Orin 64GB. The TOPS figure lacks a precision/sparsity basis, which is noted as a limitation.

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
[4] NVIDIA_Jetson_T4000_datasheet.pdf, page 1 - Max FP4 AI Performance (TFLOPS): 1,200 TFLOPS
~~~~

**Citations:**

- [1] NVIDIA_Jetson_AGX_Thor_T5000_datasheet.pdf, page 1 - Max AI Performance (TOPS): 1,035 TOPS
- [2] NVIDIA_Jetson_AGX_Thor_T5000_datasheet.pdf, page 1 - Max FP4 AI Performance (TFLOPS): 2,070 TFLOPS
- [3] NVIDIA_Jetson_T4000_datasheet.pdf, page 1 - Max AI Performance (TOPS): 600 TOPS
- [4] NVIDIA_Jetson_T4000_datasheet.pdf, page 1 - Max FP4 AI Performance (TFLOPS): 1,200 TFLOPS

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

- HTTP 200 in **4.38 s**
- Intent: `compare` | grounding: `template_fallback` (attempts 2) | checks: ['claim not supported by its own citation(s): \'87\\u202fmm\' in "However, the AGX module consumes more power (15–60\u202fW\u202f[S0144] vs 10–25\u202fW\u202f[S0226]) and is la"', 'claim not supported by its own citation(s): \'45\\u202fmm\' in "However, the AGX module consumes more power (15–60\u202fW\u202f[S0144] vs 10–25\u202fW\u202f[S0226]) and is la"', 'claim not supported by its own citation(s): \'87\\u202fmm\' in "- Form factor: 699‑pin B2B 100×87\u202fmm\u202f[S0155] vs 260‑pin SO‑DIMM 69.6×45\u202fmm\u202f[S0239]"', 'claim not supported by its own citation(s): \'45\\u202fmm\' in "- Form factor: 699‑pin B2B 100×87\u202fmm\u202f[S0155] vs 260‑pin SO‑DIMM 69.6×45\u202fmm\u202f[S0239]"']
- Understanding: `{"intent": "compare", "product_names": ["Jetson Orin NX 16GB", "AGX Orin 64GB"], "requirements": {}, "rank_by": [], "order": "desc", "limit": 3}`

**Answer (exact):**

~~~~text
**Answer** - Jetson Orin NX 16GB vs Jetson AGX Orin 64GB: 16 attribute(s) differ in the catalog.

**Key specifications**
- Jetson Orin NX 16GB: Power Envelope = 10–25 W [1]
- Jetson AGX Orin 64GB: Power Envelope = 15–60 W [2]
- Jetson Orin NX 16GB: Power Envelope, Super mode = 10–40 W [3]
- Jetson Orin NX 16GB: Memory = 16 GB [4]
- Jetson AGX Orin 64GB: Memory = 64 GB [5]
- Jetson Orin NX 16GB: Memory Bandwidth (GB/s) = 102 [6]
- Jetson AGX Orin 64GB: Memory Bandwidth (GB/s) = 204.8 [7]
- Jetson Orin NX 16GB: Memory Bandwidth, Super mode (GB/s) = 102 [8]
- Jetson Orin NX 16GB: CPU Cores = 8 [9]
- Jetson AGX Orin 64GB: CPU Cores = 12 [10]
- Jetson Orin NX 16GB: Tensor Cores = 32 [11]
- Jetson AGX Orin 64GB: Tensor Cores = 64 [12]
- Jetson Orin NX 16GB: GPU CUDA Cores = 1,024 [13]
- Jetson AGX Orin 64GB: GPU CUDA Cores = 2,048 [14]
- Jetson Orin NX 16GB: Module Max Junction Temperature = 105 °C [15]
- Jetson Orin NX 16GB: Form Factor = 260-pin SO-DIMM (69.6x45mm) [16]
- Jetson AGX Orin 64GB: Form Factor = 699-pin B2B (100x87mm) [17]
- Jetson Orin NX 16GB: Max AI Performance (TOPS) = 100 TOPS [18]
- Jetson AGX Orin 64GB: Max AI Performance (TOPS) = 275 TOPS [19]
- Jetson Orin NX 16GB: Max FP32 TFLOPS = 1.88 TFLOPS [20]
- Jetson AGX Orin 64GB: Max FP32 TFLOPS = 5.3 TFLOPS [21]
- Jetson Orin NX 16GB: Max AI Performance, Super mode (TOPS) = 157 TOPS [22]
- Jetson Orin NX 16GB: Max FP32 TFLOPS, Super mode = 2.4 TFLOPS [23]
- Jetson Orin NX 16GB: Compute Module Families = Jetson Orin NX [24]
- Jetson AGX Orin 64GB: Compute Module Families = Jetson AGX Orin [25]
- Jetson AGX Orin 64GB: Module Max TTP Temperature = 80 °C [26]

**Limitations**
- 'Max AI Performance (TOPS)' is not directly comparable: Precision/sparsity basis differs or is not stated: NVIDIA_Jetson_Orin_NX_16GB: not stated; NVIDIA_Jetson_AGX_Orin_64GB: 275 INT8 TOPS (sparse)
- 4 conflict/ambiguity flag(s) apply to the compared values (listed below the table header).
- [Ambiguous] Jetson Orin NX 16GB: 'Max AI Performance (TOPS)' = 100 TOPS has no stated precision (INT8/FP4/...) or sparse/dense basis.
- [Ambiguous] Jetson Orin NX 16GB: Table lists 'Max AI Performance, Super mode (TOPS)' = 157 TOPS without a precision/sparsity basis; the summary qualifies it as '157 INT8 TOPS (Super mode)'. Use the summary wording for precision/sparsity.
- [Ambiguous] Jetson Orin NX 16GB: Summary power '10–40W' equals the Super-mode envelope (10–40 W); base mode is 10–25 W.
- [Ambiguous] Jetson AGX Orin 64GB: Table lists 'Max AI Performance (TOPS)' = 275 TOPS without a precision/sparsity basis; the summary qualifies it as '275 INT8 TOPS (sparse)'. Use the summary wording for precision/sparsity.

**Sources**
[1] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Power Envelope: 10–25 W
[2] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Power Envelope: 15–60 W
[3] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Power Envelope, Super mode: 10–40 W
[4] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Memory: 16 GB
[5] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Memory: 64 GB
[6] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Memory Bandwidth (GB/s): 102
[7] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Memory Bandwidth (GB/s): 204.8
[8] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Memory Bandwidth, Super mode (GB/s): 102
[9] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - CPU Cores: 8
[10] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - CPU Cores: 12
[11] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Tensor Cores: 32
[12] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Tensor Cores: 64
[13] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - GPU CUDA Cores: 1,024
[14] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - GPU CUDA Cores: 2,048
[15] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Module Max Junction Temperature: 105 °C
[16] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Form Factor: 260-pin SO-DIMM (69.6x45mm)
[17] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Form Factor: 699-pin B2B (100x87mm)
[18] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Max AI Performance (TOPS): 100 TOPS
[19] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Max AI Performance (TOPS): 275 TOPS
[20] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Max FP32 TFLOPS: 1.88 TFLOPS
[21] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Max FP32 TFLOPS: 5.3 TFLOPS
[22] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Max AI Performance, Super mode (TOPS): 157 TOPS
[23] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Max FP32 TFLOPS, Super mode: 2.4 TFLOPS
[24] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Compute Module Families: Jetson Orin NX
[25] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Compute Module Families: Jetson AGX Orin
[26] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Module Max TTP Temperature: 80 °C
~~~~

**Citations:**

- [1] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Power Envelope: 10–25 W
- [2] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Power Envelope: 15–60 W
- [3] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Power Envelope, Super mode: 10–40 W
- [4] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Memory: 16 GB
- [5] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Memory: 64 GB
- [6] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Memory Bandwidth (GB/s): 102
- [7] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Memory Bandwidth (GB/s): 204.8
- [8] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Memory Bandwidth, Super mode (GB/s): 102
- [9] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - CPU Cores: 8
- [10] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - CPU Cores: 12
- [11] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Tensor Cores: 32
- [12] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Tensor Cores: 64
- [13] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - GPU CUDA Cores: 1,024
- [14] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - GPU CUDA Cores: 2,048
- [15] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Module Max Junction Temperature: 105 °C
- [16] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Form Factor: 260-pin SO-DIMM (69.6x45mm)
- [17] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Form Factor: 699-pin B2B (100x87mm)
- [18] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Max AI Performance (TOPS): 100 TOPS
- [19] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Max AI Performance (TOPS): 275 TOPS
- [20] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Max FP32 TFLOPS: 1.88 TFLOPS
- [21] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Max FP32 TFLOPS: 5.3 TFLOPS
- [22] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Max AI Performance, Super mode (TOPS): 157 TOPS
- [23] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Max FP32 TFLOPS, Super mode: 2.4 TFLOPS
- [24] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Compute Module Families: Jetson Orin NX
- [25] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Compute Module Families: Jetson AGX Orin
- [26] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Module Max TTP Temperature: 80 °C

**Limitations:**

- 'Max AI Performance (TOPS)' is not directly comparable: Precision/sparsity basis differs or is not stated: NVIDIA_Jetson_Orin_NX_16GB: not stated; NVIDIA_Jetson_AGX_Orin_64GB: 275 INT8 TOPS (sparse)
- 4 conflict/ambiguity flag(s) apply to the compared values (listed below the table header).
- [Ambiguous] Jetson Orin NX 16GB: 'Max AI Performance (TOPS)' = 100 TOPS has no stated precision (INT8/FP4/...) or sparse/dense basis.
- [Ambiguous] Jetson Orin NX 16GB: Table lists 'Max AI Performance, Super mode (TOPS)' = 157 TOPS without a precision/sparsity basis; the summary qualifies it as '157 INT8 TOPS (Super mode)'. Use the summary wording for precision/sparsity.
- [Ambiguous] Jetson Orin NX 16GB: Summary power '10–40W' equals the Super-mode envelope (10–40 W); base mode is 10–25 W.
- [Ambiguous] Jetson AGX Orin 64GB: Table lists 'Max AI Performance (TOPS)' = 275 TOPS without a precision/sparsity basis; the summary qualifies it as '275 INT8 TOPS (sparse)'. Use the summary wording for precision/sparsity.

## 3. Technical filtering: Which products operate below -20°C?

- HTTP 200 in **2.64 s**
- Intent: `filter` | grounding: `verified` (attempts 2) | checks: ['citations_resolve', 'numbers_in_evidence', 'unverified_not_presented_as_match']
- Understanding: `{"intent": "filter", "product_names": [], "requirements": {"min_temp_c_lt": -20}, "rank_by": [], "order": "desc", "limit": 3}`

**Answer (exact):**

~~~~text
**Answer** - The confirmed products that operate below -20 °C are AIB-MN33-S1 (minimum -25 °C [1]), Blox - MX1010-1 (minimum -25 °C [2]), and NRU-120S (minimum -25 °C [3]).

**Key specifications**
- AIB-MN33-S1: Min Operating Temp -25 °C [1]
- Blox - MX1010-1: Min Operating Temp -25 °C [2]
- NRU-120S: Min Operating Temp -25 °C [3]

**Explanation**
All three products meet the requirement, though their operating range is conditional (depends on power mode for AIB-MN33-S1 and NRU-120S) as noted in the catalog limitations.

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
~~~~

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

- HTTP 200 in **3.33 s**
- Intent: `recommend` | grounding: `verified` (attempts 1) | checks: ['citations_resolve', 'numbers_in_evidence', 'unverified_not_presented_as_match']
- Understanding: `{"intent": "recommend", "product_names": [], "requirements": {"category": ["system"], "min_gmsl_inputs": 4}, "rank_by": [], "order": "desc", "limit": 3}`

**Answer (exact):**

~~~~text
**Answer** - The EAC-2100 system meets the requirement for four GMSL2 camera inputs.

**Key specifications**
- Manufacturer: Vecow [1]
- GMSL Camera Inputs: 4 [2]

**Explanation**
The catalog confirms that the EAC-2100 provides exactly four GMSL camera inputs, satisfying the request, while the other listed systems lack verified camera input information.

**Limitations**
- AIB-MN33-S1: could not verify GMSL Camera Inputs >= 4 from the catalog - not a confirmed match.
- Blox - MX1010-1: could not verify GMSL Camera Inputs >= 4 from the catalog - not a confirmed match.

**Sources**
[1] Vecow_EAC_2100_datasheet.pdf, page 1 - Manufacturer: Vecow
[2] Vecow_EAC_2100_datasheet.pdf, page 1 - GMSL Camera Inputs: 4
~~~~

**Citations:**

- [1] Vecow_EAC_2100_datasheet.pdf, page 1 - Manufacturer: Vecow
- [2] Vecow_EAC_2100_datasheet.pdf, page 1 - GMSL Camera Inputs: 4

**Limitations:**

- AIB-MN33-S1: could not verify GMSL Camera Inputs >= 4 from the catalog - not a confirmed match.
- Blox - MX1010-1: could not verify GMSL Camera Inputs >= 4 from the catalog - not a confirmed match.

## 5. Unanswerable query: What is the price of Jetson AGX Orin 64GB?

- HTTP 200 in **0.65 s**
- Intent: `spec_lookup` | grounding: `verified` (attempts 1) | checks: ['citations_resolve', 'numbers_in_evidence', 'unverified_not_presented_as_match']
- Understanding: `{"intent": "spec_lookup", "product_names": ["Jetson AGX Orin 64GB"], "attribute": "price", "requirements": {}, "rank_by": [], "order": "desc", "limit": 3}`

**Answer (exact):**

~~~~text
**Answer** - The catalog does not provide a price for the Jetson AGX Orin 64GB.

**Key specifications** - None available for price.

**Explanation** - The catalog lists many technical attributes for this product, but a price entry is not included.

**Limitations**
- The catalog has no 'price' for Jetson AGX Orin 64GB. Attributes available for it: CPU Cores, Compute Module Families, Compute Platforms, Device Type, Form Factor, GPU Architecture, GPU CUDA Cores, Max AI Performance (TOPS), Max FP32 TFLOPS, Memory, Memory Bandwidth (GB/s), Memory Type, Module Max TTP Temperature, NVDLA Engines....
~~~~

**Citations:**

- none

**Limitations:**

- The catalog has no 'price' for Jetson AGX Orin 64GB. Attributes available for it: CPU Cores, Compute Module Families, Compute Platforms, Device Type, Form Factor, GPU Architecture, GPU CUDA Cores, Max AI Performance (TOPS), Max FP32 TFLOPS, Memory, Memory Bandwidth (GB/s), Memory Type, Module Max TTP Temperature, NVDLA Engines....

