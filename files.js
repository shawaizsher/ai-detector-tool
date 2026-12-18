async function extractPdf(data) {
  const pdf = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdf.getDocument({ data, isEvalSupported: false });
  try {
    const doc = await task.promise;
    if (doc.numPages > 150) throw new Error("Choose a PDF with at most 150 pages.");
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const { items } = await page.getTextContent();
      const text = items.map(item => item.str + (item.hasEOL ? "\n" : "")).join("").trim();
      pages.push(text);
      page.cleanup();
    }
    return pages.join("\n\n");
  } catch (error) {
    if (error.name === "PasswordException") throw new Error("Choose a PDF without a password.");
    throw error;
  } finally {
    await task.destroy();
  }
}

async function extractWord(data) {
  const { unzipSync, strFromU8 } = await import("fflate");
  const name = "word/document.xml";
  const files = unzipSync(data, {
    filter: entry => entry.name === name && entry.originalSize <= 20_000_000,
  });
  if (!files[name]) throw new Error("Choose a smaller, valid DOCX document.");
  const xml = new DOMParser().parseFromString(strFromU8(files[name]), "application/xml");
  if (xml.querySelector("parsererror")) throw new Error("Unable to read this DOCX.");
  return Array.from(xml.getElementsByTagNameNS("*", "p"), paragraph => {
    const runs = [];
    for (const node of paragraph.getElementsByTagName("*")) {
      if (node.localName === "t") runs.push(node.textContent);
      if (["br", "tab", "cr"].includes(node.localName)) runs.push(" ");
    }
    return runs.join("");
  }).join("\n\n");
}

export async function readDocument(file) {
  if (file.size > 10_000_000) throw new Error("Choose a file up to 10 MB.");
  const type = file.name.split(".").pop().toLowerCase();
  const data = new Uint8Array(await file.arrayBuffer());
  let text;
  if (type === "pdf") text = await extractPdf(data);
  else if (type === "docx") text = await extractWord(data);
  else if (type === "txt") text = new TextDecoder("utf-8", { fatal: true }).decode(data);
  else throw new Error("Choose a PDF, DOCX or TXT file.");
  if (!text.trim()) throw new Error("No text found. Use a document with selectable text.");
  return text.trim();
}
