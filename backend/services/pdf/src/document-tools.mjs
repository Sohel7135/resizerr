import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { output, readFileBytes, requireInput, verifyUpload } from '../../../packages/processing/src/files.mjs';

export function pages(expression, count) {
  requireInput(typeof expression === 'string' && expression.trim(), 'Enter a page number or range, such as 2,4-7.');
  const selected = new Set();
  for (const segment of expression.split(',')) {
    const range = segment.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    requireInput(range, 'Use comma-separated page numbers or ranges.');
    const first = Number(range[1]), last = Number(range[2] || range[1]);
    requireInput(first >= 1 && last >= first && last <= count, 'A page range falls outside the document.');
    for (let index = first; index <= last; index++) selected.add(index - 1);
  }
  return [...selected];
}

export async function copy(doc, indices) {
  const result = await PDFDocument.create();
  for (const page of await result.copyPages(doc, indices)) result.addPage(page);
  return result;
}

export async function save(doc, name) {
  return output(await doc.save(), name);
}

export function number(value, fallback, min, max) {
  const parsed = value === undefined ? fallback : Number(value);
  requireInput(Number.isFinite(parsed) && parsed >= min && parsed <= max, 'A numeric setting is out of range.');
  return parsed;
}

export async function image(doc, file) {
  await verifyUpload(file, ['jpg','jpeg','png']);
  const bytes = await readFileBytes(file);
  const png = await sharp(bytes, {limitInputPixels: 25_000_000}).rotate().png().toBuffer();
  return doc.embedPng(png);
}
