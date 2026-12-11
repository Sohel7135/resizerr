import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile, writeFile } from 'node:fs/promises';
import { createCanvas } from '@napi-rs/canvas';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import { readFileBytes, requireInput } from '../../../packages/processing/src/files.mjs';
import { native, temporary } from '../../../packages/processing/src/native-tools.mjs';
import { pdf } from '../../../packages/pdf/src/document.mjs';
import { image, number, save } from './document-tools.mjs';

export const dark = rgb(.10, .13, .19);
const color = rgb(.33, .21, .95);
const yellow = rgb(1, .82, .2);

export function visualMetrics(page) {
  const crop = page.getCropBox();
  const raw = Math.round(page.getRotation().angle || 0);
  const rot = ((raw % 360) + 360) % 360;
  const swapped = rot === 90 || rot === 270;
  return {
    crop,
    rot,
    width: swapped ? crop.height : crop.width,
    height: swapped ? crop.width : crop.height
  };
}

export function toPdfPoint(metrics, vx, vy) {
  const { crop, rot } = metrics;
  if (rot === 90) return { x: crop.x + vy, y: crop.y + vx };
  if (rot === 180) return { x: crop.x + crop.width - vx, y: crop.y + vy };
  if (rot === 270) return { x: crop.x + crop.width - vy, y: crop.y + crop.height - vx };
  return { x: crop.x + vx, y: crop.y + crop.height - vy };
}

export function box(page, settings) {
  const metrics = visualMetrics(page);
  const width = number(settings.width, 25, .1, 100) / 100 * metrics.width;
  const height = number(settings.height, 8, .1, 100) / 100 * metrics.height;
  const vx = number(settings.x, 10, 0, 100) / 100 * metrics.width;
  const vy = number(settings.y, 10, 0, 100) / 100 * metrics.height;
  requireInput(
    vx + width <= metrics.width + .01 && vy + height <= metrics.height + .01,
    'The selection must fit within the page.',
    400,
    'SELECTION_OUT_OF_BOUNDS'
  );
  const anchor = toPdfPoint(metrics, vx, vy + height);
  const topLeft = toPdfPoint(metrics, vx, vy);
  const bottomRight = toPdfPoint(metrics, vx + width, vy + height);
  return {
    metrics,
    vx,
    vy,
    width,
    height,
    x: anchor.x,
    y: anchor.y,
    rotate: degrees(metrics.rot),
    fitzRect: [vx, vy, vx + width, vy + height],
    cropRect: {
      x: Math.min(topLeft.x, bottomRight.x),
      y: Math.min(topLeft.y, bottomRight.y),
      width: Math.abs(bottomRight.x - topLeft.x),
      height: Math.abs(bottomRight.y - topLeft.y)
    }
  };
}

function wrapLines(ctx, text, maxWidth) {
  const lines = [];
  for (const paragraph of text.split(/\r?\n/)) {
    if (!paragraph) { lines.push(''); continue; }
    let current = '';
    for (const token of paragraph.split(/(\s+)/)) {
      const candidate = current + token;
      if (current && ctx.measureText(candidate).width > maxWidth) {
        lines.push(current.trimEnd());
        current = token.trimStart();
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

async function drawTextInBox(doc, page, selection, text, size) {
  const { metrics, vx, vy, width, height, rotate } = selection;
  const font = await doc.embedFont(StandardFonts.Helvetica);
  try {
    font.encodeText(text);
    const baselineOffset = Math.min(height, size * 0.9);
    const origin = toPdfPoint(metrics, vx, vy + baselineOffset);
    page.drawText(text, {
      x: origin.x,
      y: origin.y,
      size,
      lineHeight: size * 1.2,
      font,
      color: dark,
      maxWidth: width,
      rotate
    });
    return;
  } catch {
    // Fallback to rasterized transparent PNG when text uses characters outside WinAnsi.
  }
  const scale = 3;
  const canvasW = Math.max(1, Math.ceil(width * scale));
  const canvasH = Math.max(1, Math.ceil(height * scale));
  const canvas = createCanvas(canvasW, canvasH);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1a2130';
  ctx.font = `${size * scale}px "DejaVu Sans", "Liberation Sans", "Segoe UI", sans-serif`;
  ctx.textBaseline = 'top';
  const lines = wrapLines(ctx, text, Math.max(10, width * scale));
  const lineH = size * 1.2 * scale;
  lines.forEach((line, index) => {
    const lineY = index * lineH;
    if (lineY + size * scale * 0.5 <= canvasH) ctx.fillText(line, 0, lineY);
  });
  const embedded = await doc.embedPng(canvas.toBuffer('image/png'));
  page.drawImage(embedded, {
    x: selection.x,
    y: selection.y,
    width,
    height,
    rotate
  });
}

export async function placeSignature(doc, settings, asset) {
  const page = doc.getPage(number(settings.page, 1, 1, doc.getPageCount()) - 1);
  const selection = box(page, settings);
  const signature = await image(doc, asset);
  const scale = Math.min(selection.width / signature.width, selection.height / signature.height);
  page.drawImage(signature, {
    x: selection.x,
    y: selection.y,
    width: signature.width * scale,
    height: signature.height * scale,
    rotate: selection.rotate
  });
}

export async function edit(files, settings) {
  let doc = await pdf(files[0]);
  const pageIndex = number(settings.page, 1, 1, doc.getPageCount()) - 1;
  let page = doc.getPage(pageIndex);
  const selection = box(page, settings);
  const mode = settings.mode || 'text';
  requireInput(['text', 'replace', 'highlight', 'draw'].includes(mode), 'Choose an editing mode.', 400, 'INVALID_EDIT_MODE');
  if (mode === 'replace') {
    const bytes = await temporary(async dir => {
      const input = files[0].path || path.join(dir, 'input.pdf'), result = path.join(dir, 'redacted.pdf');
      if (!files[0].path) await writeFile(input, await readFileBytes(files[0]));
      await native('python', [fileURLToPath(new URL('../native/redact.py', import.meta.url)), input, result,
        JSON.stringify({ page: pageIndex, rectangle: selection.fitzRect })], dir);
      return readFile(result);
    });
    doc = await PDFDocument.load(bytes);
    page = doc.getPage(pageIndex);
  }
  if (mode === 'highlight') {
    page.drawRectangle({
      x: selection.x,
      y: selection.y,
      width: selection.width,
      height: selection.height,
      rotate: selection.rotate,
      color: yellow,
      opacity: .38
    });
  }
  if (mode === 'draw') {
    const strokes = settings.strokes;
    requireInput(
      Array.isArray(strokes) && strokes.flat().length <= 3500 && strokes.some(stroke => stroke.length > 1),
      'Draw on the canvas before running the tool.',
      400,
      'EMPTY_DRAWING'
    );
    for (const stroke of strokes) {
      const points = stroke.map(([nx, ny]) => toPdfPoint(
        selection.metrics,
        selection.vx + number(nx, 0, 0, 1) * selection.width,
        selection.vy + number(ny, 0, 0, 1) * selection.height
      ));
      for (let index = 1; index < points.length; index++)
        page.drawLine({ start: points[index - 1], end: points[index], thickness: 2, color });
    }
  }
  if (mode === 'text' || mode === 'replace') {
    requireInput(
      typeof settings.text === 'string' && settings.text.trim() && settings.text.length <= 500,
      'Enter up to 500 characters.',
      400,
      'INVALID_TEXT'
    );
    const size = number(settings.fontSize, 14, 6, 96);
    await drawTextInBox(doc, page, selection, settings.text, size);
  }
  return save(doc, 'edited.pdf');
}
