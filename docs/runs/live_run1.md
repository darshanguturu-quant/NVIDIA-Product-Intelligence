# Live demo results

- Run at: 2026-12-11T20:51:48+00:00
- Model: `openai/gpt-oss-120b`
- Backend: http://127.0.0.1:8000

## 1. Product lookup: Which NVIDIA Jetson module offers the highest AI performance?

- HTTP 200 in **2.36 s**
- Intent: `rank` | grounding: `verified` (attempts 2) | checks: ['citations_resolve', 'numbers_in_evidence', 'unverified_not_presented_as_match']
- Understanding: `{"intent": "rank", "product_names": [], "requirements": {"category": ["module"], "platform": "Jetson"}, "rank_by": ["ai_tops", "fp4_tflops"], "order": "desc", "limit": 3}`

**Answer (exact):**

```text
**Answer** – The Jetson AGX Thor T5000 provides the highest AI performance, with a maximum of 1,035 TOPS [1] and 2,070 TFLOPS FP4 performance [2].
**Key specifications**
- Max AI Performance (TOPS): 1,035 TOPS (basis not stated) [1]
- Max FP4 AI Performance (TFLOPS): 2,070 TFLOPS [2]
**Explanation** – In the TOPS ranking, the AGX Thor T5000 is ranked #1, ahead of the Jetson T4000 (600 TOPS) [3] and Jetson AGX Orin 64GB (275 TOPS) [4]; it also leads the FP4 TFLOPS ranking, surpassing the Jetson T4000 (1,200 TFLOPS) [5].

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
```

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

- HTTP 429 in **4.76 s**
- FAILURE: `{'code': 'LLM_RATE_LIMITED', 'message': 'Groq rate limit reached (free tier).', 'details': {'retry_after_seconds': 23.0, 'deterministic_endpoints': ['/api/products', '/api/compare', '/api/recommend', '/api/search']}}`

## 3. Technical filtering: Which products operate below -20°C?

- HTTP 429 in **1.17 s**
- FAILURE: `{'code': 'LLM_RATE_LIMITED', 'message': 'Groq rate limit reached (free tier).', 'details': {'retry_after_seconds': 11.0, 'deterministic_endpoints': ['/api/products', '/api/compare', '/api/recommend', '/api/search']}}`

## 4. Product recommendation: Recommend an industrial edge AI system supporting four GMSL2 camera inputs

- HTTP 429 in **1.96 s**
- FAILURE: `{'code': 'LLM_RATE_LIMITED', 'message': 'Groq rate limit reached (free tier).', 'details': {'retry_after_seconds': 12.0, 'deterministic_endpoints': ['/api/products', '/api/compare', '/api/recommend', '/api/search']}}`

## 5. Unanswerable query: What is the price of Jetson AGX Orin 64GB?

- HTTP 200 in **11.89 s**
- Intent: `spec_lookup` | grounding: `verified` (attempts 1) | checks: ['citations_resolve', 'numbers_in_evidence', 'unverified_not_presented_as_match']
- Understanding: `{"intent": "spec_lookup", "product_names": ["Jetson AGX Orin 64GB"], "attribute": "price", "requirements": {}, "rank_by": [], "order": "desc", "limit": 3}`

**Answer (exact):**

```text
**Answer** - The catalog does not provide a price for the Jetson AGX Orin 64GB.

**Key specifications** - None available for price.

**Explanation** - The requested price attribute is not listed in the catalog for this product.

**Limitations**
- The catalog has no 'price' for Jetson AGX Orin 64GB. Attributes available for it: CPU Cores, Compute Module Families, Compute Platforms, Device Type, Form Factor, GPU Architecture, GPU CUDA Cores, Max AI Performance (TOPS), Max FP32 TFLOPS, Memory, Memory Bandwidth (GB/s), Memory Type, Module Max TTP Temperature, NVDLA Engines....
```

**Citations:**

- none

**Limitations:**

- The catalog has no 'price' for Jetson AGX Orin 64GB. Attributes available for it: CPU Cores, Compute Module Families, Compute Platforms, Device Type, Form Factor, GPU Architecture, GPU CUDA Cores, Max AI Performance (TOPS), Max FP32 TFLOPS, Memory, Memory Bandwidth (GB/s), Memory Type, Module Max TTP Temperature, NVDLA Engines....

