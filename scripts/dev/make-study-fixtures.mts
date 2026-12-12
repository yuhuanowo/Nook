/**
 * Builds the study-material fixtures in tests/fixtures/study (run once; the outputs are committed):
 *   text-notes.pdf      a PDF with a real text layer (the cheap path)
 *   scanned-page.pdf    a photographed lecture page, image only: heading, list, a formula, a table
 *   handwritten.jpg     handwritten notes on lined paper, slightly rotated
 *   slides.pptx         two slides with titles, bullets and speaker notes
 *   notes.docx          a short Word document
 * Fonts come from macOS (Kai, Hanzipen, PingFang via Hiragino); run on a Mac.
 *   pnpm tsx scripts/dev/make-study-fixtures.mts
 */
import { GlobalFonts, createCanvas } from "@napi-rs/canvas";
import fontkit from "@pdf-lib/fontkit";
import JSZip from "jszip";
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { PDFDocument, rgb } from "pdf-lib";

const OUT = "tests/fixtures/study";
mkdirSync(OUT, { recursive: true });
const ASSETS = "/System/Library/AssetsV2/com_apple_MobileAsset_Font8";
const find = (name: string) => {
  return execSync(`find ${ASSETS} -name '${name}' | head -1`).toString().trim();
};
const KAI = `${process.env.HOME}/Library/Fonts/kaiu.ttf`;
const PEN = find("Hanzipen.ttc");
GlobalFonts.registerFromPath("/System/Library/Fonts/Hiragino Sans GB.ttc", "Print");
GlobalFonts.registerFromPath(PEN, "Pen");

/* ---------- text-notes.pdf: real text layer ---------- */
{
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(readFileSync(KAI), { subset: true });
  const pages = [
    ["第一章 極限", "極限描述函數在某一點附近的趨勢。", "定義：當 x 趨近 a 時，f(x) 趨近 L，記作 lim f(x) = L。", "夾擠定理：若 g ≤ f ≤ h 且 g、h 的極限都是 L，則 f 的極限也是 L。"],
    ["第二章 導數", "導數是瞬間變化率，也是切線斜率。", "乘法規則：(fg)' = f'g + fg'。", "連鎖律：(f(g(x)))' = f'(g(x)) g'(x)。"],
  ];
  for (const lines of pages) {
    const p = doc.addPage([595, 842]);
    lines.forEach((t, i) => p.drawText(t, { x: 60, y: 760 - i * 40, size: i ? 14 : 22, font, color: rgb(0.1, 0.1, 0.1) }));
  }
  writeFileSync(`${OUT}/text-notes.pdf`, await doc.save());
}

/* ---------- scanned-page.pdf: an image of a page, no text layer ---------- */
{
  const W = 1240,
    H = 1754; // A4 at 150 dpi
  const c = createCanvas(W, H);
  const x = c.getContext("2d");
  x.fillStyle = "#f4f1ea";
  x.fillRect(0, 0, W, H);
  x.translate(W / 2, H / 2);
  x.rotate(-0.012); // a page that wasn't laid perfectly flat
  x.translate(-W / 2, -H / 2);
  x.fillStyle = "#1d1d1d";
  x.font = "bold 54px Print";
  x.fillText("第三章　導數的應用", 110, 170);
  x.font = "34px Print";
  x.fillText("3.1 極值與單調性", 110, 260);
  const items = ["• 若 f'(x) > 0，則 f 在該區間遞增", "• 若 f'(x) < 0，則 f 在該區間遞減", "• f'(c) = 0 的點稱為臨界點"];
  items.forEach((t, i) => x.fillText(t, 140, 340 + i * 60));
  x.font = "italic 40px Print";
  x.fillText("f'(x) = lim  (f(x+h) − f(x)) / h", 200, 600);
  x.font = "24px Print";
  x.fillText("h→0", 362, 630);
  // a table
  x.font = "30px Print";
  const rows = [
    ["函數", "導數"],
    ["xⁿ", "n·xⁿ⁻¹"],
    ["sin x", "cos x"],
    ["eˣ", "eˣ"],
  ];
  const tx = 160,
    ty = 720,
    cw = 380,
    rh = 70;
  x.strokeStyle = "#333";
  x.lineWidth = 2;
  rows.forEach((r, i) => {
    r.forEach((cell, j) => x.fillText(cell, tx + j * cw + 24, ty + i * rh + 46));
    x.beginPath();
    x.moveTo(tx, ty + i * rh);
    x.lineTo(tx + cw * 2, ty + i * rh);
    x.stroke();
  });
  x.beginPath();
  x.moveTo(tx, ty + rows.length * rh);
  x.lineTo(tx + cw * 2, ty + rows.length * rh);
  for (const k of [0, 1, 2]) {
    x.moveTo(tx + k * cw, ty);
    x.lineTo(tx + k * cw, ty + rows.length * rh);
  }
  x.stroke();
  x.font = "30px Print";
  x.fillText("例題：求 f(x) = x³ − 3x 的極值。", 110, 1100);
  // scanner grain
  const img = x.getImageData(0, 0, W, H);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 26;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  x.putImageData(img, 0, 0);
  const doc = await PDFDocument.create();
  const png = await doc.embedJpg(c.toBuffer("image/jpeg", 80));
  const p = doc.addPage([595, 842]);
  p.drawImage(png, { x: 0, y: 0, width: 595, height: 842 });
  writeFileSync(`${OUT}/scanned-page.pdf`, await doc.save());
}

/* ---------- handwritten.jpg: notes on lined paper ---------- */
{
  const W = 1200,
    H = 1500;
  const c = createCanvas(W, H);
  const x = c.getContext("2d");
  x.fillStyle = "#fbf7ec";
  x.fillRect(0, 0, W, H);
  x.strokeStyle = "#b9d0e8";
  x.lineWidth = 2;
  for (let y = 160; y < H; y += 72) {
    x.beginPath();
    x.moveTo(0, y);
    x.lineTo(W, y);
    x.stroke();
  }
  x.strokeStyle = "#e6a3a3";
  x.beginPath();
  x.moveTo(110, 0);
  x.lineTo(110, H);
  x.stroke();
  x.translate(W / 2, H / 2);
  x.rotate(0.03);
  x.translate(-W / 2, -H / 2);
  x.fillStyle = "#1b2a6b";
  const lines = ["微積分 筆記 12/3", "牛頓法：x₁ = x₀ − f(x₀)/f'(x₀)", "重複直到收斂", "要記得：f'(x₀) 不能是 0", "期中考範圍：第一到第三章", "老師說第二章連鎖律一定會考！"];
  lines.forEach((t, i) => {
    x.font = `${i ? 50 : 60}px Pen`;
    x.fillText(t, 140 + (i % 2) * 8, 210 + i * 144);
  });
  writeFileSync(`${OUT}/handwritten.jpg`, c.toBuffer("image/jpeg", 85));
}

/* ---------- slides.pptx ---------- */
{
  const z = new JSZip();
  const slide = (title: string, bullets: string[]) =>
    `<?xml version="1.0" encoding="UTF-8"?><p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>${title}</a:t></a:r></a:p></p:txBody></p:sp><p:sp><p:txBody>${bullets.map((b) => `<a:p><a:r><a:t>${b}</a:t></a:r></a:p>`).join("")}</p:txBody></p:sp></p:spTree></p:cSld></p:sld>`;
  const notes = (t: string) =>
    `<?xml version="1.0" encoding="UTF-8"?><p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>${t}</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:notes>`;
  z.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/></Types>`,
  );
  z.file("ppt/presentation.xml", `<?xml version="1.0" encoding="UTF-8"?><p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>`);
  z.file("ppt/slides/slide1.xml", slide("細胞的構造", ["細胞膜：控制物質進出", "細胞核：存放遺傳物質 DNA", "粒線體：產生能量 ATP"]));
  z.file("ppt/slides/slide2.xml", slide("光合作用", ["6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂", "發生在葉綠體"]));
  z.file("ppt/notesSlides/notesSlide2.xml", notes("提醒學生：光反應與暗反應的差別是考試重點。"));
  z.file(
    "ppt/slides/_rels/slide2.xml.rels",
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide2.xml"/></Relationships>`,
  );
  writeFileSync(`${OUT}/slides.pptx`, await z.generateAsync({ type: "nodebuffer" }));
}

/* ---------- notes.docx ---------- */
{
  const z = new JSZip();
  const p = (t: string, h = false) => `<w:p>${h ? '<w:pPr><w:pStyle w:val="Heading1"/></w:pPr>' : ""}<w:r><w:t>${t}</w:t></w:r></w:p>`;
  z.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
  );
  z.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  z.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${p("英文作文常用轉折詞", true)}${p("However：然而，用來表示對比。")}${p("Therefore：因此，用來表示結果。")}${p("Moreover：此外，用來補充論點。")}</w:body></w:document>`,
  );
  writeFileSync(`${OUT}/notes.docx`, await z.generateAsync({ type: "nodebuffer" }));
}

console.log("fixtures written to", OUT);
