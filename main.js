import "@fontsource-variable/dm-sans/wght.css";
import "./style.css";
import {
  createIcons, Fingerprint, CircleHelp, ShieldCheck, Moon, Sun, AlignLeft, Upload,
  FlaskConical, Clipboard, CloudUpload, Trash2, ScanLine, PencilLine, ArrowUpRight,
  Copy, RotateCcw, LockKeyhole, X,
} from "lucide";
import { readDocument } from "./files.js";
import { drawWave } from "./wave.js";

const icons = { Fingerprint, CircleHelp, ShieldCheck, Moon, Sun, AlignLeft, Upload,
  FlaskConical, Clipboard, CloudUpload, Trash2, ScanLine, PencilLine, ArrowUpRight,
  Copy, RotateCcw, LockKeyhole, X };
const byId = id => document.getElementById(id);
const input = byId("text");
const editor = byId("editor");
const results = byId("results");
const labels = { flagged: "AI flagged", uncertain: "Uncertain", low: "Low AI signal" };
const sample = `Alice was beginning to get very tired of sitting by her sister on the bank, and of having nothing to do: once or twice she had peeped into the book her sister was reading, but it had no pictures or conversations in it, “and what is the use of a book,” thought Alice “without pictures or conversations?”

So she was considering in her own mind (as well as she could, for the hot day made her feel very sleepy and stupid), whether the pleasure of making a daisy-chain would be worth the trouble of getting up and picking the daisies, when suddenly a White Rabbit with pink eyes ran close by her.

The opening of Alice’s Adventures in Wonderland serves as a compelling introduction to the novel’s central themes of curiosity, imagination, and the exploration of the unknown. By juxtaposing the mundane reality of a quiet afternoon with the unexpected appearance of a talking rabbit, Lewis Carroll effectively captures the reader’s attention and sets the stage for an extraordinary adventure. Furthermore, Alice’s dissatisfaction with conventional forms of entertainment highlights the importance of creativity and independent thinking. Ultimately, this memorable scene invites readers of all ages to embrace their sense of wonder and embark on a journey that challenges traditional perceptions of reality.`;

function setTheme(dark) {
  document.documentElement.classList.toggle("dark", dark);
  const button = byId("theme");
  button.innerHTML = dark ? '<i data-lucide="sun"></i>' : '<i data-lucide="moon"></i>';
  button.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
  createIcons({ icons });
}
setTheme(localStorage.getItem("theme") === "dark");
const icon = document.createElement("link");
icon.rel = "icon";
const logo = document.querySelector(".brand svg").cloneNode(true);
logo.setAttribute("stroke", "#f34d38");
icon.href = "data:image/svg+xml," + encodeURIComponent(new XMLSerializer().serializeToString(logo));
document.head.append(icon);
byId("theme").onclick = () => {
  const dark = !document.documentElement.classList.contains("dark");
  setTheme(dark);
  localStorage.setItem("theme", dark ? "dark" : "light");
};
new ResizeObserver(() => drawWave(byId("wave"))).observe(byId("wave"));

for (const button of document.querySelectorAll("[data-info]")) {
  button.onclick = () => {
    const method = button.dataset.info === "method";
    byId("dialogTitle").textContent = method ? "How it works" : "Privacy";
    byId("details").replaceChildren(byId(button.dataset.info).content.cloneNode(true));
    byId("info").showModal();
  };
}

function message(text = "") {
  byId("error").textContent = text;
  byId("error").hidden = !text;
}

function wordCount() {
  return input.value.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu)?.length || 0;
}

function update() {
  const count = wordCount();
  const chars = Array.from(input.value).length;
  byId("words").textContent = count.toLocaleString() + (count === 1 ? " word" : " words");
  byId("characters").textContent = chars.toLocaleString() + (chars === 1 ? " character" : " characters");
  byId("paste").hidden = Boolean(input.value);
  byId("clear").hidden = !input.value || byId("writing").hidden;
  byId("sample").hidden = Boolean(input.value);
  message(chars > 30000 ? "Shorten the text to 30,000 characters per scan." : "");
}

function switchTab(file) {
  byId("textTab").setAttribute("aria-pressed", String(!file));
  byId("fileTab").setAttribute("aria-pressed", String(file));
  byId("writing").hidden = file;
  byId("upload").hidden = !file;
  byId("detect").hidden = file;
  editor.querySelector(".actions").hidden = file;
  update();
}

function fill(text) {
  input.value = text;
  switchTab(false);
  input.focus();
  input.scrollTop = 0;
}

input.oninput = update;
byId("textTab").onclick = () => switchTab(false);
byId("fileTab").onclick = () => switchTab(true);
byId("sample").onclick = () => fill(sample);
byId("clear").onclick = () => fill("");
byId("paste").onclick = async () => {
  try {
    const value = await navigator.clipboard.readText();
    if (value) fill(value);
    else message("Copy some text to your clipboard first.");
  } catch {
    input.focus();
    message("Use Ctrl+V, ⌘V or your device’s Paste command to insert text.");
  }
};
update();

function busy(status, cancellable = false) {
  for (const button of editor.querySelectorAll("button:not(#cancel)")) button.disabled = Boolean(status);
  input.readOnly = Boolean(status);
  byId("file").disabled = Boolean(status);
  byId("cancel").hidden = !cancellable;
  byId("detect").hidden = cancellable || !byId("upload").hidden;
  byId("progress").textContent = status;
  byId("progress").hidden = !status;
}

async function load(file) {
  if (!file || input.readOnly) return;
  if (input.value && !confirm("Replace the current text with this document?")) return;
  message();
  busy("Reading document…");
  try {
    fill(await readDocument(file));
  } catch (error) {
    message(/^(Choose|Unable|No text)/.test(error.message) ? error.message : "Couldn’t read this file. Try another document or paste the text.");
  } finally {
    busy("");
  }
}
byId("file").onchange = event => {
  load(event.target.files[0]);
  event.target.value = "";
};
editor.ondragover = event => {
  if (!event.dataTransfer.types.includes("Files")) return;
  event.preventDefault();
  if (!input.readOnly && byId("upload").hidden) switchTab(true);
  byId("drop").classList.add("hover");
};
editor.ondragleave = () => byId("drop").classList.remove("hover");
editor.ondrop = event => {
  if (!event.dataTransfer.types.includes("Files")) return;
  event.preventDefault();
  byId("drop").classList.remove("hover");
  load(event.dataTransfer.files[0]);
};

async function scan(signal) {
  const response = await fetch("/api/analyze", {
    method: "POST", body: input.value, signal,
    headers: { "Content-Type": "text/plain;charset=UTF-8" },
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}));
    throw new Error(problem.detail || "Analysis failed. Try again.");
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  const parts = [];
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    const lines = (buffer + value).split("\n");
    buffer = lines.pop();
    for (const line of lines) {
      const part = JSON.parse(line);
      if (part.error) throw new Error(part.error);
      parts.push(part);
      byId("progress").textContent = `Analyzed ${parts.length} of ${part.total} passages…`;
    }
  }
  if (parts.length !== parts[0]?.total || parts.map(p => p.text).join("") !== input.value) {
    throw new Error("Incomplete scan. Please try again.");
  }
  return parts;
}

byId("detect").onclick = async () => {
  if (wordCount() < 80) {
    input.focus();
    message("Enter at least 80 words of English prose to scan.");
    return;
  }
  if (Array.from(input.value).length > 30000) return;
  const controller = new AbortController();
  byId("cancel").onclick = () => controller.abort();
  message();
  busy("Analyzing your text…", true);
  try {
    showReport(await scan(controller.signal));
  } catch (error) {
    if (!controller.signal.aborted) message(error.message || "Scan interrupted. Try again.");
  } finally {
    busy("");
  }
};

function showReport(parts) {
  const counts = { flagged: 0, uncertain: 0, low: 0 };
  let total = 0;
  const passages = byId("passages");
  const bar = results.querySelector(".bar");
  passages.replaceChildren();
  bar.replaceChildren();
  byId("legend").replaceChildren();
  for (const { text, words, label } of parts) {
    counts[label] += words;
    total += words;
    const span = document.createElement(label === "low" ? "span" : "mark");
    if (label !== "low") span.className = label;
    span.textContent = text;
    span.title = labels[label];
    passages.append(span);
  }
  const percentage = Math.round(counts.flagged / total * 100) + "%";
  byId("percent").textContent = percentage;
  for (const [label, title] of Object.entries(labels)) {
    const segment = document.createElement("div");
    segment.className = label;
    segment.style.width = counts[label] / total * 100 + "%";
    bar.append(segment);
    const row = document.createElement("div");
    row.innerHTML = `<i class="${label}"></i>${title}<span>${counts[label].toLocaleString()} words</span>`;
    byId("legend").append(row);
  }
  byId("copy").onclick = async () => {
    const report = parts.map(p => `[${labels[p.label]}] ${p.text.trim()}`).join("\n\n");
    try {
      await navigator.clipboard.writeText(`Trace — ${percentage} of words in AI-flagged passages. Estimates can be wrong.\n\n${report}`);
      byId("copy").lastChild.textContent = "Copied";
    } catch {
      message("Clipboard access blocked. Select and copy the results manually.");
    }
  };
  byId("copy").lastChild.textContent = "Copy report";
  editor.hidden = true;
  results.hidden = false;
  passages.scrollTop = 0;
  results.querySelector("h2").focus({ preventScroll: true });
  results.scrollIntoView({ block: "nearest" });
}

function closeReport(text) {
  results.hidden = true;
  byId("passages").replaceChildren();
  byId("copy").onclick = null;
  editor.hidden = false;
  fill(text);
}
byId("edit").onclick = () => closeReport(input.value);
byId("restart").onclick = () => closeReport("");
