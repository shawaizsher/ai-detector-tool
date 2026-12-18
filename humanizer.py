"""Local English prose rewriting with Open Humanizer 4B."""
from collections import Counter
from functools import lru_cache
import re

from detector import WORD
from fetch_model import MODEL_DIR

SYSTEM = (
    "Rewrite the passage in your own words, as if talking to a colleague over lunch. Use everyday English. "
    "Open with a specific example from the passage when possible. Use direct verbs, contractions, "
    "varied sentence lengths and concrete language. Keep roughly the same word count and every "
    "supporting detail. Keep all names, places, amounts, dates, quotes and links exactly. "
    "Preserve the point of view and level of certainty. Avoid stock introductions and generic "
    "conclusions. Avoid em dashes. Never add claims or examples. Return just the edited passage."
)
PROTECTED = re.compile(r'https?://[^\s]+|[\w.+-]+@[\w.-]+|“[^”]+”|"[^"\n]+"|[-+]?\d+(?:[.,:/-]\d+)*%?')


@lru_cache(maxsize=1)
def writer():
    from llama_cpp import Llama

    return Llama(
        model_path=str(MODEL_DIR / "humanizer.gguf"),
        n_ctx=2048, n_threads=2, n_threads_batch=2, verbose=False,
    )


def sections(text):
    """Keep paragraph separators and break long paragraphs at sentence boundaries."""
    for line in text.splitlines(keepends=True):
        while len(line) > 1400 and line.strip():
            breaks = list(re.finditer(r"(?<=[.!?])\s+", line[:1400]))
            end = breaks[-1].end() if breaks else line.rfind(" ", 0, 1400) + 1
            if not end:
                raise ValueError("A word is too long. Use plain English prose.")
            yield line[:end]
            line = line[end:]
        if line:
            yield line


def safe_edit(source, draft):
    if not 0.45 * len(source) <= len(draft) <= 1.6 * len(source):
        return False
    if Counter(PROTECTED.findall(source)) != Counter(PROTECTED.findall(draft)):
        return False
    # Preserve capitalized names inside sentences and all-caps abbreviations.
    for match in re.finditer(r"\b[A-Z][a-zA-Z]+\b", source):
        preceding = source[:match.start()].rstrip()
        name = match.group()
        if name.isupper() or (preceding and preceding[-1] not in ".!?"):
            if not re.search(rf"\b{name}\b", draft):
                return False
    words = WORD.findall(draft.lower())
    phrases = Counter(zip(words, words[1:], words[2:], words[3:]))
    return max(phrases.values(), default=0) < 4


# Conservative edits for sections where generation loses a protected detail.
PLAIN_WORDING = {
    "in order to": "to",
    "due to the fact that": "because",
    "in the event that": "if",
    "at this point in time": "now",
    "in the near future": "soon",
    "on a daily basis": "every day",
    "a large number of": "many",
    "a wide variety of": "many different",
    "a significant number of": "many",
    "the majority of": "most of",
    "has the ability to": "can",
    "have the ability to": "can",
    "in the process of": "in the middle of",
    "prior to": "before",
    "subsequent to": "after",
    "with regard to": "about",
    "in addition to": "as well as",
    "utilize": "use",
    "utilizing": "using",
    "utilized": "used",
    "is able to": "can",
    "are able to": "can",
    "provides an opportunity to": "offers a chance to",
}
WORDING = re.compile(r"\b(?:" + "|".join(PLAIN_WORDING) + r")\b", re.I)
FILLER = re.compile(
    r"(^|[.!?]\s+)(?:Furthermore, |Moreover, |Additionally, |In conclusion, |"
    r"It is (?:important|essential) to (?:note|recognize|understand) that |"
    r"It is worth noting that )([a-zA-Z])"
)


def light_edit(source):
    def replace(match):
        phrase = match.group()
        plain = PLAIN_WORDING[phrase.lower()]
        return plain.capitalize() if phrase[0].isupper() else plain

    draft = FILLER.sub(lambda match: match[1] + match[2].upper(), source)
    draft = WORDING.sub(replace, draft)
    return draft if safe_edit(source, draft) else source


def remove_em_dashes(text):
    text = re.sub(r"(?m)^[ \t]*\u2014+[ \t]*", "", text)
    text = re.sub(r"[ \t]*\u2014+[ \t]*(?=[.,!?;:]|$)", "", text, flags=re.MULTILINE)
    text = re.sub(r"(?<=[.,!?;:])[ \t]*\u2014+[ \t]*", " ", text)
    return re.sub(r"[ \t]*\u2014+[ \t]*", ", ", text)


def rewrite(text, alternate=False):
    model = writer()
    prefix = f"<|im_start|>system\n{SYSTEM}<|im_end|>\n<|im_start|>user\n"
    if alternate:
        prefix += (
            "Rewrite the passage as if explaining it to a colleague. Preserve all details and named "
            "people and places. Use a similar length and return only the edited passage.\n\n"
        )
    suffix = "<|im_end|>\n<|im_start|>assistant\n"
    start = model.tokenize(prefix.encode(), add_bos=False, special=True)
    end = model.tokenize(suffix.encode(), add_bos=False, special=True)
    output = ""
    restored = 0
    for part in sections(text):
        source = part.strip()
        if len(WORD.findall(source)) < 5:
            output += remove_em_dashes(part)
            continue
        # Treat user text as ordinary tokens, even if it contains chat delimiters.
        tokens = model.tokenize(source.encode(), add_bos=False, special=False)
        if len(tokens) > 800:
            raise ValueError("Too many symbols in one paragraph. Try plain English prose.")
        lead = part[:len(part) - len(part.lstrip())]
        tail = part[len(part.rstrip()):]
        stream = model.create_completion(
            prompt=start + tokens + end, stream=True, max_tokens=len(tokens) * 2 + 48,
            temperature=0.65, top_p=0.9, repeat_penalty=1.05, stop=["<|im_end|>"],
        )
        yield {"preview": output + lead}
        draft = ""
        completed = False
        for event in stream:
            choice = event["choices"][0]
            completed = choice["finish_reason"] == "stop"
            draft += choice["text"]
            if choice["text"]:
                yield {"delta": choice["text"].replace("\u2014", ", ")}
        draft = draft.strip()
        if not completed or draft == source or not safe_edit(source, draft):
            draft = light_edit(source)
            restored += 1
        output += lead + remove_em_dashes(draft) + tail
        yield {"preview": output}
    yield {"result": output, "restored": restored}
