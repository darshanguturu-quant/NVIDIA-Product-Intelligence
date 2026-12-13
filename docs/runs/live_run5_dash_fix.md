# Live demo results

- Run at: 2026-12-13T19:07:17+00:00
- Model: `openai/gpt-oss-120b`
- Backend: http://127.0.0.1:8000

## 1. Product lookup: Which NVIDIA Jetson module offers the highest AI performance?

- HTTP 200 in **2.76 s**
- Intent: `rank` | grounding: `verified` (attempts 2) | checks: ['citations_resolve', 'numbers_in_evidence', 'unverified_not_presented_as_match']
- Understanding: `{"intent": "rank", "product_names": [], "requirements": {"category": ["module"], "platform": "Jetson"}, "rank_by": ["ai_tops", "fp4_tflops"], "order": "desc", "limit": 3}`

**Answer (exact):**

~~~~text
**Answer**
Jetson AGX Thor T5000 offers the highest AI performance with 1,035 TOPS [1].

**Key specifications**
- Max AI Performance (TOPS): 1,035 TOPS [1]
- Max FP4 AI Performance (TFLOPS): 2,070 TFLOPS [2]

**Explanation**
The ranking shows Jetson AGX Thor T5000 ranked first for both TOPS and FP4 TFLOPS, surpassing Jetson T4000 (600 TOPS, 1,200 TFLOPS) and Jetson AGX Orin 64GB (275 TOPS) [1][3][4][2][5].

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
[5] NVIDIA_Jetson_T4000_datasheet.pdf, page 1 - Max FP4 AI Performance (TFLOPS): 1,200 TFLOPS
~~~~

**Citations:**

- [1] NVIDIA_Jetson_AGX_Thor_T5000_datasheet.pdf, page 1 - Max AI Performance (TOPS): 1,035 TOPS
- [2] NVIDIA_Jetson_AGX_Thor_T5000_datasheet.pdf, page 1 - Max FP4 AI Performance (TFLOPS): 2,070 TFLOPS
- [3] NVIDIA_Jetson_T4000_datasheet.pdf, page 1 - Max AI Performance (TOPS): 600 TOPS
- [4] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Max AI Performance (TOPS): 275 TOPS
- [5] NVIDIA_Jetson_T4000_datasheet.pdf, page 1 - Max FP4 AI Performance (TFLOPS): 1,200 TFLOPS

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

- HTTP 200 in **5.11 s**
- Intent: `compare` | grounding: `verified` (attempts 2) | checks: ['citations_resolve', 'numbers_in_evidence', 'unverified_not_presented_as_match']
- Understanding: `{"intent": "compare", "product_names": ["Jetson Orin NX 16GB", "AGX Orin 64GB"], "requirements": {}, "rank_by": [], "order": "desc", "limit": 3}`

**Answer (exact):**

~~~~text
**Answer** - The Jetson AGX Orin 64GB provides a larger memory capacity (64 GB [1]) versus 16 GB [2], higher memory bandwidth (204.8 GB/s [3] vs 102 GB/s [4]), a wider power envelope (15–60 W [5] vs 10–25 W [6]), more CPU cores (12 [7] vs 8 [8]), twice the GPU CUDA cores (2,048 [9] vs 1,024 [10]), double the tensor cores (64 [11] vs 32 [12]), and greater max AI performance (275 TOPS [13] vs 100 TOPS [14]), though the TOPS figures have different precision/sparsity bases.

**Key specifications**
- Power envelope: 15–60 W [5] (AGX) vs 10–25 W [6] (NX)
- Memory: 64 GB [1] vs 16 GB [2]
- Memory bandwidth: 204.8 GB/s [3] vs 102 GB/s [4]
- CPU cores: 12 [7] vs 8 [8]
- Tensor cores: 64 [11] vs 32 [12]
- GPU CUDA cores: 2,048 [9] vs 1,024 [10]
- Max AI performance (TOPS): 275 TOPS [13] vs 100 TOPS [14] (different precision bases)

**Limitations**
- 'Max AI Performance (TOPS)' is not directly comparable: Precision/sparsity basis differs or is not stated: NVIDIA_Jetson_Orin_NX_16GB: not stated; NVIDIA_Jetson_AGX_Orin_64GB: 275 INT8 TOPS (sparse)
- 4 conflict/ambiguity flag(s) apply to the compared values (listed below the table header).
- [Ambiguous] Jetson Orin NX 16GB: 'Max AI Performance (TOPS)' = 100 TOPS has no stated precision (INT8/FP4/...) or sparse/dense basis.
- [Ambiguous] Jetson Orin NX 16GB: Table lists 'Max AI Performance, Super mode (TOPS)' = 157 TOPS without a precision/sparsity basis; the summary qualifies it as '157 INT8 TOPS (Super mode)'. Use the summary wording for precision/sparsity.
- [Ambiguous] Jetson Orin NX 16GB: Summary power '10–40W' equals the Super-mode envelope (10–40 W); base mode is 10–25 W.
- [Ambiguous] Jetson AGX Orin 64GB: Table lists 'Max AI Performance (TOPS)' = 275 TOPS without a precision/sparsity basis; the summary qualifies it as '275 INT8 TOPS (sparse)'. Use the summary wording for precision/sparsity.

**Sources**
[1] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Memory: 64 GB
[2] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Memory: 16 GB
[3] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Memory Bandwidth (GB/s): 204.8
[4] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Memory Bandwidth (GB/s): 102
[5] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Power Envelope: 15–60 W
[6] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Power Envelope: 10–25 W
[7] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - CPU Cores: 12
[8] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - CPU Cores: 8
[9] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - GPU CUDA Cores: 2,048
[10] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - GPU CUDA Cores: 1,024
[11] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Tensor Cores: 64
[12] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Tensor Cores: 32
[13] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Max AI Performance (TOPS): 275 TOPS
[14] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Max AI Performance (TOPS): 100 TOPS
~~~~

**Citations:**

- [1] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Memory: 64 GB
- [2] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Memory: 16 GB
- [3] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Memory Bandwidth (GB/s): 204.8
- [4] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Memory Bandwidth (GB/s): 102
- [5] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Power Envelope: 15–60 W
- [6] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Power Envelope: 10–25 W
- [7] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - CPU Cores: 12
- [8] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - CPU Cores: 8
- [9] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - GPU CUDA Cores: 2,048
- [10] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - GPU CUDA Cores: 1,024
- [11] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Tensor Cores: 64
- [12] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Tensor Cores: 32
- [13] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf, page 1 - Max AI Performance (TOPS): 275 TOPS
- [14] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf, page 1 - Max AI Performance (TOPS): 100 TOPS

**Limitations:**

- 'Max AI Performance (TOPS)' is not directly comparable: Precision/sparsity basis differs or is not stated: NVIDIA_Jetson_Orin_NX_16GB: not stated; NVIDIA_Jetson_AGX_Orin_64GB: 275 INT8 TOPS (sparse)
- 4 conflict/ambiguity flag(s) apply to the compared values (listed below the table header).
- [Ambiguous] Jetson Orin NX 16GB: 'Max AI Performance (TOPS)' = 100 TOPS has no stated precision (INT8/FP4/...) or sparse/dense basis.
- [Ambiguous] Jetson Orin NX 16GB: Table lists 'Max AI Performance, Super mode (TOPS)' = 157 TOPS without a precision/sparsity basis; the summary qualifies it as '157 INT8 TOPS (Super mode)'. Use the summary wording for precision/sparsity.
- [Ambiguous] Jetson Orin NX 16GB: Summary power '10–40W' equals the Super-mode envelope (10–40 W); base mode is 10–25 W.
- [Ambiguous] Jetson AGX Orin 64GB: Table lists 'Max AI Performance (TOPS)' = 275 TOPS without a precision/sparsity basis; the summary qualifies it as '275 INT8 TOPS (sparse)'. Use the summary wording for precision/sparsity.

## 3. Technical filtering: Which products operate below -20°C?

- HTTP 200 in **3.08 s**
- Intent: `filter` | grounding: `template_fallback` (attempts 2) | checks: ['claim not supported by its own citation(s): \'-25\\u202f°C\' in "AIB-MN33-S1, Blox\u202f-\u202fMX1010-1 and NRU-120S all have a minimum operating temperature of -25\u202f" (uncited)', 'claim not supported by its own citation(s): \'-25\\u202f°C\' in "All three confirmed products meet the “operates below -20\u202f°C” requirement because their li" (uncited)']
- Understanding: `{"intent": "filter", "product_names": [], "requirements": {"min_temp_c_lt": -20}, "rank_by": [], "order": "desc", "limit": 3}`

**Answer (exact):**

~~~~text
**Answer** - 3 product(s) confirmed by the catalog: AIB-MN33-S1, Blox - MX1010-1, NRU-120S.

**Key specifications**
- AIB-MN33-S1: Min Operating Temp (device) = -25 °C [1]
- AIB-MN33-S1: Operating Temp Condition = Depends on power mode [2]
- Blox - MX1010-1: Min Operating Temp (device) = -25 °C [3]
- NRU-120S: Min Operating Temp (device) = -25 °C [4]
- NRU-120S: Operating Temp Condition = Depends on power mode, Depends on installed peripherals [5]

**Limitations**
- AIB-MN33-S1: Operating range is conditional: Depends on power mode.
- NRU-120S: Operating range is conditional: Depends on power mode, Depends on installed peripherals.
- 14 product(s) could not be verified for: Operates below -20 °C - the catalog has no value to confirm or rule them out (IGX Orin 700, IGX T5000, IGX Thor Developer Kit Mini, Jetson AGX Orin 32GB, Jetson AGX Orin 64GB, Jetson AGX Orin Industrial, Jetson AGX Thor T5000, Jetson AGX Xavier 32GB...). They are not confirmed matches.
- [Ambiguous] AIB-MN33-S1: Operating temperature range is conditional: Depends on power mode
- [Ambiguous] NRU-120S: Operating temperature range is conditional: Depends on power mode, Depends on installed peripherals

**Sources**
[1] Aetina_AIB_MN33_S1_datasheet.pdf, page 1 - Min Operating Temp (device): -25 °C
[2] Aetina_AIB_MN33_S1_datasheet.pdf, page 1 - Operating Temp Condition: Depends on power mode
[3] AI_Blox_Blox_MX1010_1_datasheet.pdf, page 1 - Min Operating Temp (device): -25 °C
[4] Neousys_NRU_120S_datasheet.pdf, page 1 - Min Operating Temp (device): -25 °C
[5] Neousys_NRU_120S_datasheet.pdf, page 1 - Operating Temp Condition: Depends on power mode, Depends on installed peripherals
~~~~

**Citations:**

- [1] Aetina_AIB_MN33_S1_datasheet.pdf, page 1 - Min Operating Temp (device): -25 °C
- [2] Aetina_AIB_MN33_S1_datasheet.pdf, page 1 - Operating Temp Condition: Depends on power mode
- [3] AI_Blox_Blox_MX1010_1_datasheet.pdf, page 1 - Min Operating Temp (device): -25 °C
- [4] Neousys_NRU_120S_datasheet.pdf, page 1 - Min Operating Temp (device): -25 °C
- [5] Neousys_NRU_120S_datasheet.pdf, page 1 - Operating Temp Condition: Depends on power mode, Depends on installed peripherals

**Limitations:**

- AIB-MN33-S1: Operating range is conditional: Depends on power mode.
- NRU-120S: Operating range is conditional: Depends on power mode, Depends on installed peripherals.
- 14 product(s) could not be verified for: Operates below -20 °C - the catalog has no value to confirm or rule them out (IGX Orin 700, IGX T5000, IGX Thor Developer Kit Mini, Jetson AGX Orin 32GB, Jetson AGX Orin 64GB, Jetson AGX Orin Industrial, Jetson AGX Thor T5000, Jetson AGX Xavier 32GB...). They are not confirmed matches.
- [Ambiguous] AIB-MN33-S1: Operating temperature range is conditional: Depends on power mode
- [Ambiguous] NRU-120S: Operating temperature range is conditional: Depends on power mode, Depends on installed peripherals

## 4. Product recommendation: Recommend an industrial edge AI system supporting four GMSL2 camera inputs

- HTTP 200 in **1.98 s**
- Intent: `recommend` | grounding: `verified` (attempts 1) | checks: ['citations_resolve', 'numbers_in_evidence', 'unverified_not_presented_as_match']
- Understanding: `{"intent": "recommend", "product_names": [], "requirements": {"category": ["system"], "min_gmsl_inputs": 4}, "rank_by": [], "order": "desc", "limit": 3}`

**Answer (exact):**

~~~~text
**Answer**
EAC-2100 is the only confirmed industrial edge AI system that supports four GMSL2 camera inputs.

**Key specifications**
- Manufacturer: Vecow [1]
- GMSL Camera Inputs: 4 [2]

**Explanation**
The catalog confirms that EAC-2100 meets both the system category requirement and the minimum of four GMSL2 camera inputs, making it the suitable recommendation. The other listed systems lack verified GMSL input information and are therefore not confirmed matches.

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

- HTTP 200 in **1.35 s**
- Intent: `spec_lookup` | grounding: `verified` (attempts 1) | checks: ['citations_resolve', 'numbers_in_evidence', 'unverified_not_presented_as_match']
- Understanding: `{"intent": "spec_lookup", "product_names": ["Jetson AGX Orin 64GB"], "attribute": "price", "requirements": {}, "rank_by": [], "order": "desc", "limit": 3}`

**Answer (exact):**

~~~~text
**Answer** – The catalog does not provide a price for the Jetson AGX Orin 64GB.

**Explanation** – The catalog lists many technical attributes for this product, but the price field is missing, so no price information can be given.

**Limitations**
- The catalog has no 'price' for Jetson AGX Orin 64GB. Attributes available for it: CPU Cores, Compute Module Families, Compute Platforms, Device Type, Form Factor, GPU Architecture, GPU CUDA Cores, Max AI Performance (TOPS), Max FP32 TFLOPS, Memory, Memory Bandwidth (GB/s), Memory Type, Module Max TTP Temperature, NVDLA Engines....
~~~~

**Citations:**

- none

**Limitations:**

- The catalog has no 'price' for Jetson AGX Orin 64GB. Attributes available for it: CPU Cores, Compute Module Families, Compute Platforms, Device Type, Form Factor, GPU Architecture, GPU CUDA Cores, Max AI Performance (TOPS), Max FP32 TFLOPS, Memory, Memory Bandwidth (GB/s), Memory Type, Module Max TTP Temperature, NVDLA Engines....

