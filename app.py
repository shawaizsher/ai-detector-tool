import asyncio
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
import json

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from langid.langid import LanguageIdentifier, model

from detector import MAX_CHARS, THRESHOLD, Detector, passages


@asynccontextmanager
async def lifespan(app):
    app.state.detector = Detector()
    app.state.language = LanguageIdentifier.from_modelstring(model)
    with ThreadPoolExecutor(max_workers=1) as worker:
        app.state.worker = worker
        yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.post("/api/analyze")
async def analyze(request: Request):
    if request.headers.get("content-type", "").split(";")[0].strip().lower() != "text/plain":
        raise HTTPException(415, "Send plain UTF-8 text.")
    raw = bytearray()
    async for data in request.stream():
        raw.extend(data)
        if len(raw) > MAX_CHARS * 4:
            raise HTTPException(413, "Use up to 30,000 characters per scan.")
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        raise HTTPException(400, "Use plain UTF-8 text.")
    if len(text) > MAX_CHARS:
        raise HTTPException(413, "Use up to 30,000 characters per scan.")
    try:
        sections = list(passages(text))
    except ValueError as error:
        raise HTTPException(400, str(error))

    def classify(part):
        language, _ = app.state.language.classify(part)
        if language != "en":
            raise ValueError("Only English prose is supported. Remove other languages and try again.")
        score = app.state.detector.score(part)
        if score >= THRESHOLD:
            return "flagged"
        if score >= 0.5:
            return "uncertain"
        return "low"

    async def stream():
        loop = asyncio.get_running_loop()
        for part, count in sections:
            if await request.is_disconnected():
                return
            try:
                label = await loop.run_in_executor(app.state.worker, classify, part)
            except ValueError as error:
                yield json.dumps({"error": str(error)}) + "\n"
                return
            yield json.dumps({"text": part, "words": count, "label": label, "total": len(sections)}) + "\n"

    return StreamingResponse(stream(), media_type="application/x-ndjson",
                             headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})


app.mount("/", StaticFiles(directory="dist", html=True))
