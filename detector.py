import re

import torch
from safetensors.torch import load_file
from tokenizers import Tokenizer
from transformers import DebertaV2Config, DebertaV2Model

from fetch_model import MODEL_DIR

MIN_WORDS = 80
MAX_CHARS = 30000
THRESHOLD = 0.976  # Operating point recommended by the Tropa Mini authors.
WORD = re.compile(r"[^\W_]+(?:['’\-][^\W_]+)*")


def passages(text):
    """Partition at nearby paragraph or sentence boundaries, preserving every character."""
    words = list(WORD.finditer(text))
    if len(words) < MIN_WORDS:
        raise ValueError(f"Enter at least {MIN_WORDS} words of English prose.")
    start = first = 0
    while len(words) - first >= 2 * MIN_WORDS:
        last = min(first + 180, len(words) - MIN_WORDS)
        choices = range(first + MIN_WORDS, last + 1)

        def priority(index):
            gap = text[words[index - 1].end():words[index].start()]
            boundary = 0 if "\n" in gap else 1 if re.search(r"[.!?]", gap) else 2
            return boundary, abs(index - first - 125)

        end = min(choices, key=priority)
        stop = words[end].start()
        yield text[start:stop], end - first
        start, first = stop, end
    yield text[start:], len(words) - first


class Detector(torch.nn.Module):
    def __init__(self):
        super().__init__()
        torch.set_num_threads(2)
        self.tokenizer = Tokenizer.from_file(str(MODEL_DIR / "tokenizer.json"))
        config = DebertaV2Config.from_json_file(str(MODEL_DIR / "config.json"))
        with torch.device("meta"):
            self.model = DebertaV2Model(config)
            self.classifier = torch.nn.Linear(config.hidden_size, config.detector_num_labels)
        self.load_state_dict(load_file(MODEL_DIR / "model.safetensors"), assign=True)
        self.eval()

    @torch.inference_mode()
    def score(self, text):
        ids = self.tokenizer.encode(" ".join(text.split())).ids
        if len(ids) > 768:
            raise ValueError("This passage contains too many symbols. Try plain English prose.")
        tokens = torch.tensor([ids])
        hidden = self.model(tokens, attention_mask=torch.ones_like(tokens)).last_hidden_state
        logits = self.classifier(hidden.mean(dim=1))
        return 1 - logits.softmax(dim=-1)[0, 0].item()
