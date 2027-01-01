# Local classification

Open the Ollama app. Run `ollama list` and check that `qwen3:4b` is installed. If missing, `ollama pull qwen3:4b` is a separate optional model download that requires internet access. TrackMyExpense never pulls a model. Settings lists locally installed models and defaults to `qwen3:4b`. Click the connection badge to refresh. The default Ollama port is 11434 on IPv4 loopback. The lightweight [status page](http://localhost:3000/status) always checks the original default model.

## Workflow

- **Classify after imports** schedules new unclassified products following a batch that wrote orders. **Classify missing** queues products without a job or current assignment. **Retry failed** retries failed work. **Reclassify eligible** bypasses the AI cache for products without manual overrides. Use **Reclassify with AI** on an individual eligible product in Categories or Products.
- The backend runs one job at a time. Settings reports queued, running, completed and failed counts. A failed classification leaves financial records usable. Restarting the server returns interrupted jobs to the queue. The queue persists across launches. **Unload after classification** requests `keep_alive: 0` after processing the batch. This can unload that model from a shared Ollama instance. It does not quit Ollama.
- In **Categories → Unclassified products**, select the product, correct the category, family and brand, and save. Consistent family names in a category group variants across brands. Manual assignments survive imports and AI runs even with **Remember corrections** disabled. Remembering also caches the decision for a matching product identity. Classification history remains immutable.

## Data handling

For classification, the app replaces a vertical bar surrounded by spaces with a single space before screening the product name. The original name stays in the catalogue and on the order. Use **Retry failed** for previously blocked labels.

`backend/src/services/classify.ts` calls local tags and generate endpoints, rejects redirects and skips tags marked remote or cloud. It sends a screened product label and the active category choices. It excludes order, payment and customer fields, images, receipts, URLs, quantities for accounting and transaction identifiers. Product labels are untrusted. The service rejects suspicious text and common contact or identifier patterns. Use only genuine catalogue names and category labels. Free text cannot be guaranteed anonymous. Disable automatic classification when reviewing an unfamiliar export.

The model receives a JSON schema, an instruction to ignore product text as commands, a temperature of 0.1 and `think: false`. Zod validates the exact response and the category must be active. Outputs include brand, category, family, variant, product type and promotional status. The model and allowed category list participate in the cache key. Financial calculations, actual delivery, free items, flyers, conversion and aggregation use deterministic TypeScript evidence independently of these predictions.
