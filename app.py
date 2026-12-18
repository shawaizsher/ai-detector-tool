import asyncio
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
import json
import logging

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from langid.langid import LanguageIdentifier, model

from detector import MAX_CHARS, THRESHOLD, WORD, Detector, passages
from humanizer import rewrite


@asynccontextmanager
async def lifespan(app):
    app.state.detector = Detector()
    app.state.language = LanguageIdentifier.from_modelstring(model)
    app.state.writing = asyncio.Lock()
    with ThreadPoolExecutor(max_workers=1) as worker:
        app.state.worker = worker
        yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


async def read_input(request: Request):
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
    return text


def stream_response(events):
    return StreamingResponse(
        events, media_type="application/x-ndjson",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )


@app.post("/api/humanize")
async def humanize(request: Request, alternate: bool = False):
    text = await read_input(request)
    if len(WORD.findall(text)) < 5:
        raise HTTPException(400, "Enter at least five words of English prose.")
    loop = asyncio.get_running_loop()
    language, _ = await loop.run_in_executor(app.state.worker, app.state.language.classify, text)
    if language != "en":
        raise HTTPException(400, "The humanizer supports English prose.")

    async def stream():
        if app.state.writing.locked():
            yield json.dumps({"queued": True}) + "\n"
        async with app.state.writing:
            events = rewrite(text, alternate)
            try:
                while not await request.is_disconnected():
                    event = await loop.run_in_executor(app.state.worker, next, events, None)
                    if event is None:
                        break
                    yield json.dumps(event) + "\n"
            except ValueError as error:
                yield json.dumps({"error": str(error)}) + "\n"
            except Exception:
                logging.exception("Humanizer failed")
                yield json.dumps({"error": "The humanizer is unavailable. Check the model installation."}) + "\n"

    return stream_response(stream())


@app.post("/api/analyze")
async def analyze(request: Request):
    text = await read_input(request)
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

    return stream_response(stream())


app.mount("/", StaticFiles(directory="dist", html=True))
