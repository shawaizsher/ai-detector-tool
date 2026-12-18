# Trace · AI text detector

Trace scans English prose for patterns associated with AI writing. Paste text or select a TXT, DOCX or text-based PDF up to 10 MB. The browser extracts the document text for review. Only the text is sent to the FastAPI server when you select **Detect AI**. The app keeps no scan history and uses no third-party inference service.

## Run locally

Use Python 3.12 and Node 22.12+ on Linux. The CPU setup uses about 1.75 GB of model files. Run these commands from the repository root.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install torch==2.8.0 --index-url https://download.pytorch.org/whl/cpu
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python fetch_model.py
npm ci
npm run build
.venv/bin/python -m uvicorn app:app --port 3000
```

Open [Trace](http://localhost:3000) and select **Try sample** to scan a passage from Lewis Carroll’s *Alice’s Adventures in Wonderland* followed by AI-generated commentary. Run `npm run build` after frontend edits. The model downloader verifies SHA-256 checksums. The server loads the model once and queues inference on a single worker.

## Read a scan

Each scan accepts 80 words to 30,000 characters. The app splits the text into non-overlapping passages of 80–180 words, preferring paragraph breaks, then sentence boundaries. Each passage is scored by Tropa Mini, a DeBERTa model. It sums the model’s AI, AI-edited and humanized classes by subtracting the human class from one. [Model card and license](https://huggingface.co/wasitaigeneratedcom/tropa-mini-ai-text-detector)

| Model score | Display | Included in flagged percentage |
| --- | --- | --- |
| 0.976 and above | Coral | Yes |
| 0.5 to below 0.976 | Amber | No |
| Below 0.5 | Unmarked | No |

Trace divides the number of words in coral passages by all words in the input. A single passage therefore produces either 0% or 100% flagged coverage. The model cannot identify individual AI-written words. Mixed authorship, paraphrasing, newer models and formulaic or learner writing can cause mistakes. Check the source material and revision history before making decisions about authorship.

Document extraction reads text from the main DOCX body and selectable PDF text. Complex layouts may affect reading order. Image-only scans require OCR first.

## Local validation

These checks used 120 whitespace-delimited words from the start of each eligible English example. The 0.976 threshold came from the model publisher. An uncertain result counts as unflagged. Each source was shuffled with Python random seed 42 before taking the first eligible examples per class.

| Source | AI examples flagged | Human examples flagged |
| --- | ---: | ---: |
| HC3 finance | 25/25 | 1/25 |
| HC3 medicine | 24/25 | 0/25 |
| HC3 Reddit ELI5 | 25/25 | 0/25 |
| HC3 computer science | 25/25 | 2/25 |
| DetectionAI (20 Claude Opus 4, 20 GPT-4.1 and 20 original passages) | 40/40 | 1/20 |

HC3 used the first answer for each class in each record. DetectionAI used the generated texts from the two model files and the original text field in the Claude file. The HC3 check ran the model directly. The DetectionAI check ran through the HTTP endpoint. [HC3 dataset](https://huggingface.co/datasets/Hello-SimpleAI/HC3) · [DetectionAI dataset](https://github.com/brianjabarian/DetectionAI)

This small check measures single-passage flags. Model training overlap is unknown. It does not establish accuracy on new models, English learners, edited writing, or the location of boundaries in mixed documents. The model publisher reports substantially lower detection rates for paraphrased and newer AI writing.
