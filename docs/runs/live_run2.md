# Live demo results

- Run at: 2026-12-11T20:52:55+00:00
- Model: `openai/gpt-oss-120b`
- Backend: http://127.0.0.1:8000

## 1. Product lookup: Which NVIDIA Jetson module offers the highest AI performance?

- HTTP 200 in **7.68 s**
- Intent: `rank` | grounding: `verified` (attempts 1) | checks: ['citations_resolve', 'numbers_in_evidence', 'unverified_not_presented_as_match']
- Understanding: `{"intent": "rank", "product_names": [], "requirements": {"category": ["module"], "platform": "Jetson"}, "rank_by": ["ai_tops", "fp4_tflops"], "order": "desc", "limit": 3}`

**Answer (exact):**

```text
**Answer** - The Jetson AGX Thor T5000 offers the highest AI performance with a maximum of 1,035 TOPS [1].

**Key specifications**
- Max AI Performance (TOPS): 1,035 TOPS [1]
- Note: the TOPS figure has no precision/sparsity basis stated in the datasheet (limitation)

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
```

**Citations:**

- [1] NVIDIA_Jetson_AGX_Thor_T5000_datasheet.pdf, page 1 - Max AI Performance (TOPS): 1,035 TOPS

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

- HTTP 429 in **2.93 s**
- FAILURE: `{'code': 'LLM_RATE_LIMITED', 'message': 'Groq rate limit reached (free tier).', 'details': {'retry_after_seconds': 13.0, 'deterministic_endpoints': ['/api/products', '/api/compare', '/api/recommend', '/api/search']}}`

## 3. Technical filtering: Which products operate below -20°C?

- HTTP 200 in **4.56 s**
- Intent: `filter` | grounding: `template_fallback` (attempts 2) | checks: ['claim not supported by its own citation(s): numbers [-25.0] in "**Answer** - The confirmed products that operate below\u202f-20\u202f°C are AIB‑MN33‑S1, Blox\u202f-\u202fMX10"']
- Understanding: `{"intent": "filter", "product_names": [], "requirements": {"min_temp_c_lt": -20}, "rank_by": [], "order": "desc", "limit": 3}`

**Answer (exact):**

```text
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
```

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

- HTTP 200 in **1.6 s**
- Intent: `recommend` | grounding: `verified` (attempts 1) | checks: ['citations_resolve', 'numbers_in_evidence', 'unverified_not_presented_as_match']
- Understanding: `{"intent": "recommend", "product_names": [], "requirements": {"category": ["system"], "min_gmsl_inputs": 4}, "rank_by": [], "order": "desc", "limit": 3}`

**Answer (exact):**

```text
**Answer**
- The EAC-2100 meets the requirement for an industrial edge AI system with four GMSL2 camera inputs.

**Key specifications**
- Manufacturer: Vecow [1]
- GMSL Camera Inputs: 4 [2]

**Explanation**
The catalog confirms that the EAC-2100 is a system‑type product and provides exactly four GMSL camera inputs, satisfying the request. Other listed systems lack verified GMSL input information and are therefore not confirmed matches.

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

- HTTP 200 in **1.39 s**
- Intent: `spec_lookup` | grounding: `verified` (attempts 1) | checks: ['citations_resolve', 'numbers_in_evidence', 'unverified_not_presented_as_match']
- Understanding: `{"intent": "spec_lookup", "product_names": ["Jetson AGX Orin 64GB"], "attribute": "price", "requirements": {}, "rank_by": [], "order": "desc", "limit": 3}`

**Answer (exact):**

```text
**Answer** – The catalog does not provide a price for the Jetson AGX Orin 64GB.

**Key specifications** – Not applicable as no price information is available.

**Explanation** – The catalog lists many technical attributes for this product, but a price entry is missing, so it cannot be reported.

**Limitations**
- The catalog has no 'price' for Jetson AGX Orin 64GB. Attributes available for it: CPU Cores, Compute Module Families, Compute Platforms, Device Type, Form Factor, GPU Architecture, GPU CUDA Cores, Max AI Performance (TOPS), Max FP32 TFLOPS, Memory, Memory Bandwidth (GB/s), Memory Type, Module Max TTP Temperature, NVDLA Engines....
```

**Citations:**

- none

**Limitations:**

- The catalog has no 'price' for Jetson AGX Orin 64GB. Attributes available for it: CPU Cores, Compute Module Families, Compute Platforms, Device Type, Form Factor, GPU Architecture, GPU CUDA Cores, Max AI Performance (TOPS), Max FP32 TFLOPS, Memory, Memory Bandwidth (GB/s), Memory Type, Module Max TTP Temperature, NVDLA Engines....

