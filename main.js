import "@fontsource-variable/dm-sans/wght.css";
import "./style.css";
import {
  createIcons, Fingerprint, CircleHelp, ShieldCheck, Moon, Sun, AlignLeft, Upload,
  FlaskConical, Clipboard, CloudUpload, Trash2, ScanLine, PencilLine, ArrowUpRight,
  Copy, RotateCcw, LockKeyhole, X, Feather,
} from "lucide";
import { readDocument } from "./files.js";
import { drawWave } from "./wave.js";

const icons = { Fingerprint, CircleHelp, ShieldCheck, Moon, Sun, AlignLeft, Upload,
  FlaskConical, Clipboard, CloudUpload, Trash2, ScanLine, PencilLine, ArrowUpRight,
  Copy, RotateCcw, LockKeyhole, X, Feather };
const byId = id => document.getElementById(id);
const input = byId("text");
const editor = byId("editor");
const results = byId("results");
const workspace = byId("workspace");
const draft = byId("draft");
let rewriting = false;
let sourceText = "";
let originalScore = null;
const rewriteSample = `In today's fast-paced digital landscape, effective communication plays a pivotal role in the overall success of remote teams. It is important to recognize that employees who work across different time zones may encounter significant challenges when attempting to collaborate with their colleagues. For instance, a team member in London may have to wait until the following day to receive a response from a colleague in Seattle. In order to address this issue, managers can implement a simple practice of documenting key decisions in a shared location. Furthermore, each entry should include the name of the person responsible for the decision, the date it was made, and a brief explanation of the reasoning behind it. This approach enables employees to access the information they need without having to schedule an additional meeting.`;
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

function wordCount(text = input.value) {
  return text.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu)?.length || 0;
}

function update() {
  if (sourceText && input.value !== sourceText) {
    originalScore = null;
    byId("review").textContent = "The original has changed. Humanize again to update this draft.";
    byId("review").hidden = !rewriting;
    scoreDisplay("Previous draft", "Recheck to measure this draft");
  }
  const count = wordCount();
  const chars = Array.from(input.value).length;
  byId("words").textContent = count.toLocaleString() + (count === 1 ? " word" : " words");
  byId("characters").textContent = chars.toLocaleString() + (chars === 1 ? " character" : " characters");
  byId("paste").hidden = Boolean(input.value);
  byId("clear").hidden = !input.value || byId("writing").hidden;
  byId("sample").hidden = Boolean(input.value);
  byId("humanize").querySelector("span").textContent =
    input.value === sourceText && draft.value ? "Try again" : "Humanize";
  message(chars > 30000 ? "Shorten the text to 30,000 characters per scan." : "");
}

function switchTab(file) {
  byId("textTab").setAttribute("aria-pressed", String(!file));
  byId("fileTab").setAttribute("aria-pressed", String(file));
  byId("writing").hidden = file;
  byId("upload").hidden = !file;
  byId("detect").hidden = file || rewriting;
  byId("humanize").hidden = file || !rewriting;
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
byId("sample").onclick = () => fill(rewriting ? rewriteSample : sample);
byId("clear").onclick = () => {
  clearDraft();
  fill("");
};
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
  byId("detect").hidden = rewriting || cancellable || !byId("upload").hidden;
  byId("humanize").hidden = !rewriting || cancellable || !byId("upload").hidden;
  byId("humanizerMode").disabled = Boolean(status);
  byId("detectorMode").disabled = Boolean(status);
  draft.readOnly = Boolean(status) || !draft.value;
  byId("copyText").disabled = Boolean(status) || !draft.value;
  byId("recheck").disabled = Boolean(status);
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

async function* requestEvents(route, text, signal) {
  const response = await fetch(route, {
    method: "POST", body: text, signal,
    headers: { "Content-Type": "text/plain;charset=UTF-8" },
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}));
    throw new Error(problem.detail || "Analysis failed. Try again.");
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    const lines = (buffer + value).split("\n");
    buffer = lines.pop();
    for (const line of lines) {
      const part = JSON.parse(line);
      if (part.error) throw new Error(part.error);
      yield part;
    }
  }
  if (buffer) throw new Error("Incomplete response. Try again.");
}

async function scan(signal, text = input.value, status = "Analyzed") {
  const parts = [];
  for await (const part of requestEvents("/api/analyze", text, signal)) {
    parts.push(part);
    byId("progress").textContent = `${status} ${parts.length} of ${part.total} passages…`;
  }
  if (parts.length !== parts[0]?.total || parts.map(p => p.text).join("") !== text) {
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
  const percentage = formatShare(flaggedShare(parts));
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
      await navigator.clipboard.writeText(`Trace | ${percentage} of words in AI-flagged passages. Estimates can be wrong.\n\n${report}`);
      byId("copy").lastChild.textContent = "Copied";
    } catch {
      message("Clipboard access blocked. Select and copy the results manually.");
    }
  };
  byId("copy").lastChild.textContent = "Copy report";
  workspace.hidden = true;
  results.hidden = false;
  passages.scrollTop = 0;
  results.querySelector("h2").focus({ preventScroll: true });
  results.scrollIntoView({ block: "nearest" });
}

function closeReport(text) {
  results.hidden = true;
  byId("passages").replaceChildren();
  byId("copy").onclick = null;
  workspace.hidden = false;
  fill(text);
}
byId("edit").onclick = () => closeReport(input.value);
byId("restart").onclick = () => {
  clearDraft();
  closeReport("");
};

function setMode(humanizer) {
  if (input.readOnly) return;
  if (!results.hidden) closeReport(input.value);
  rewriting = humanizer;
  workspace.classList.toggle("rewriting", rewriting);
  byId("output").hidden = !rewriting;
  byId("review").hidden = !rewriting || !byId("review").textContent;
  byId("humanizerMode").setAttribute("aria-pressed", String(rewriting));
  byId("detectorMode").setAttribute("aria-pressed", String(!rewriting));
  const title = rewriting ? "AI Humanizer" : "AI Text Detector";
  document.title = "Trace | " + title;
  document.querySelector("h1").textContent = title;
  document.querySelector(".intro p").textContent = rewriting
    ? "Rewrite your text in a natural voice and compare it with the original."
    : "Check for AI-generated writing and see highlighted passages.";
  input.placeholder = rewriting ? "Type or paste your text here…" : "Type or paste at least 80 words here...";
  input.setAttribute("aria-label", rewriting ? "Original English text" : "English text to analyze");
  switchTab(false);
  history.replaceState(null, "", rewriting ? "#humanizer" : "#detector");
}

byId("detectorMode").onclick = () => setMode(false);
byId("humanizerMode").onclick = byId("toHumanizer").onclick = () => setMode(true);
if (location.hash === "#humanizer") setMode(true);

function scoreDisplay(title, subtitle, status = "") {
  byId("coverage").textContent = title;
  byId("coverage").dataset.status = status;
  byId("target").textContent = subtitle;
}

function clearDraft() {
  sourceText = "";
  originalScore = null;
  draft.value = "";
  draft.readOnly = true;
  byId("review").textContent = "";
  byId("review").hidden = true;
  byId("copyText").disabled = true;
  byId("copyText").querySelector("span").textContent = "Copy text";
  byId("recheck").hidden = true;
  scoreDisplay("AI target ≤ 5%", "Measured by Trace after rewriting");
}

function flaggedShare(parts) {
  let flagged = 0;
  let total = 0;
  for (const part of parts) {
    if (part.label === "flagged") flagged += part.words;
    total += part.words;
  }
  return 100 * flagged / total;
}

function formatShare(value) {
  if (value > 5 && value < 5.5) return ">5%";
  return Math.round(value) + "%";
}

function scorable(text) {
  return wordCount(text) >= 80 && Array.from(text).length <= 30000;
}

function displayShare(share) {
  if (share === null) {
    scoreDisplay("Unscored", wordCount(draft.value) < 80
      ? "80 words needed to check the 5% target"
      : "Use up to 30,000 characters to check");
    return;
  }
  const before = originalScore === null ? "" : formatShare(originalScore) + " → ";
  const met = share <= 5;
  scoreDisplay(before + formatShare(share) + " AI flagged",
    met ? "Within the 5% target" : "Above the 5% target",
    met ? "met" : "above");
}

async function generate(signal, alternate = false) {
  const route = alternate ? "/api/humanize?alternate=true" : "/api/humanize";
  const status = alternate ? "Trying a second draft for the 5% target…" : "Rewriting your text…";
  byId("progress").textContent = status;
  let final;
  for await (const event of requestEvents(route, input.value, signal)) {
    if (event.queued) byId("progress").textContent = "Waiting for the previous rewrite…";
    if (event.preview !== undefined) {
      if (!alternate) draft.value = event.preview;
      byId("progress").textContent = status;
    }
    if (event.delta && !alternate) {
      draft.value += event.delta;
      draft.scrollTop = draft.scrollHeight;
    }
    if (event.result !== undefined) final = event;
  }
  if (!final) throw new Error("The rewrite was interrupted. Please try again.");
  return final;
}

function showDraft(final) {
  draft.value = final.result;
  draft.scrollTop = 0;
  byId("copyText").querySelector("span").textContent = "Copy text";
  byId("recheck").hidden = false;
  const review = byId("review");
  review.hidden = false;
  if (sourceText === draft.value) {
    review.textContent = "The original wording was kept. Try again for another version.";
  } else if (final.restored) {
    review.textContent = "Some passages received only light editing or stayed as written to preserve details. Review the draft before using it.";
  } else {
    review.textContent = "Check names, facts and meaning before using the rewrite. You can edit it here and recheck.";
  }
  update();
}

async function measureDraft(signal, text) {
  if (!scorable(text)) return null;
  return flaggedShare(await scan(signal, text, "Checking rewrite"));
}

async function writeDraft(signal) {
  const text = input.value;
  const previous = draft.value;
  const before = scorable(text) ? flaggedShare(await scan(signal, text, "Checking original")) : null;
  let first;
  try {
    first = await generate(signal);
  } catch (error) {
    draft.value = previous;
    throw error;
  }
  sourceText = text;
  originalScore = before;
  showDraft(first);
  scoreDisplay("Checking rewrite…", "AI target ≤ 5%");
  const share = await measureDraft(signal, first.result);
  displayShare(share);
  if (share !== null && share <= 5 && first.result !== text) return;
  if (before === null && first.result !== text) return;

  // Keep the first draft available if a second attempt is cancelled or fails.
  const second = await generate(signal, true);
  const nextShare = await measureDraft(signal, second.result);
  const improves = nextShare !== null && (share === null || nextShare < share);
  const replacesOriginal = first.result === text && (nextShare === null || nextShare === share);
  const moreComplete = first.restored > second.restored && nextShare === share;
  if (second.result !== text && (improves || replacesOriginal || moreComplete)) {
    showDraft(second);
    displayShare(nextShare);
  }
}

async function runHumanizer(recheck) {
  if (!recheck && wordCount() < 5) {
    input.focus();
    message("Enter at least five words of English prose to rewrite.");
    return;
  }
  if (!recheck && Array.from(input.value).length > 30000) return;
  const controller = new AbortController();
  byId("cancel").onclick = () => controller.abort();
  message();
  busy(recheck ? "Checking rewrite…" : "Preparing your rewrite…", true);
  try {
    if (recheck) {
      displayShare(await measureDraft(controller.signal, draft.value));
    } else {
      await writeDraft(controller.signal);
    }
  } catch (error) {
    if (byId("coverage").textContent === "Checking rewrite…") {
      scoreDisplay("Unscored", "Recheck to measure the 5% target");
    }
    if (!controller.signal.aborted) message(error.message || "Please try again.");
  } finally {
    busy("");
  }
}

byId("humanize").onclick = () => runHumanizer(false);
byId("recheck").onclick = () => runHumanizer(true);
draft.oninput = () => {
  byId("copyText").disabled = !draft.value.trim();
  byId("copyText").querySelector("span").textContent = "Copy text";
  byId("recheck").disabled = !draft.value.trim();
  scoreDisplay("Draft edited", "Recheck to measure the 5% target");
};
byId("copyText").onclick = async () => {
  try {
    await navigator.clipboard.writeText(draft.value);
    byId("copyText").querySelector("span").textContent = "Copied";
  } catch {
    draft.select();
    message("Text selected. Use your device’s Copy command.");
  }
};
