import path from 'node:path';
import { createRequire } from 'node:module';
import { readFileBytes, requireInput, verifyUpload } from '../../../packages/processing/src/files.mjs';

const require = createRequire(import.meta.url);
const pdfjsRoot = path.dirname(require.resolve('pdfjs-dist/package.json'));
const pdfjs = () => import('pdfjs-dist/legacy/build/pdf.mjs');
const pdfjsAssets = directory => path.join(pdfjsRoot, directory).replaceAll(path.sep, '/') + '/';

export async function inspect(file, task) {
  const engine = await pdfjs();
  await verifyUpload(file, ['pdf']);
  const data = new Uint8Array(await readFileBytes(file));
  const loader = engine.getDocument({
    data,
    cMapUrl: pdfjsAssets('cmaps'), cMapPacked: true,
    standardFontDataUrl: pdfjsAssets('standard_fonts'), wasmUrl: pdfjsAssets('wasm'),
    isEvalSupported: false, maxImageSize: 24_000_000
  });
  try {
    const doc = await loader.promise;
    requireInput(doc.numPages <= 100, 'Conversion supports PDFs with up to 100 pages.', 400, 'CONVERSION_PAGE_LIMIT');
    return await task(doc);
  } finally { await loader.destroy(); }
}

export function clusterTextItems(items) {
  const lines = [];
  for (const item of items) {
    if (!('str' in item) || !item.str.trim()) continue;
    const x = item.transform[4], y = item.transform[5];
    const fontHeight = Math.hypot(item.transform[2], item.transform[3]) || item.height || 10;
    const yTolerance = Math.max(2, fontHeight * 0.35);
    let line = lines.find(row => Math.abs(row.y - y) < yTolerance);
    if (!line) { line = { y, fontHeight, cells: [] }; lines.push(line); }
    const width = item.width > 0 ? item.width : item.str.length * fontHeight * 0.5;
    line.cells.push({ x, end: x + width, fontHeight, text: item.str });
  }
  return lines.sort((a, b) => b.y - a.y).map(row => {
    const cells = [];
    for (const item of row.cells.sort((a, b) => a.x - b.x)) {
      const last = cells.at(-1);
      const columnGap = Math.max(8, Math.min(last?.fontHeight || 10, item.fontHeight) * 1.15);
      if (last && item.x - last.end < columnGap) {
        last.text += (item.x - last.end > Math.max(1.2, item.fontHeight * 0.12) ? ' ' : '') + item.text;
        last.end = Math.max(last.end, item.end);
      } else {
        cells.push({ ...item });
      }
    }
    return cells.map(cell => cell.text);
  });
}

export async function textPages(doc) {
  const results = [];
  for (let page = 1; page <= doc.numPages; page++) {
    const content = await (await doc.getPage(page)).getTextContent();
    results.push(clusterTextItems(content.items));
  }
  return results;
}

export async function render(doc, pageNumber, type) {
  const page = await doc.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(1.8, 2200 / Math.max(base.width, base.height)) });
  const factory = doc.canvasFactory;
  const surface = factory.create(Math.ceil(viewport.width), Math.ceil(viewport.height));
  try {
    await page.render({ canvasContext: surface.context, viewport }).promise;
    return { bytes: surface.canvas.toBuffer(type), width: surface.canvas.width, height: surface.canvas.height };
  } finally { factory.destroy(surface); page.cleanup(); }
}
