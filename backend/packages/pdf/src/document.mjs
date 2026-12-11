import { PDFDocument } from 'pdf-lib';
import { readFileBytes, requireInput, verifyUpload } from '../../processing/src/files.mjs';

export async function pdf(file) {
  await verifyUpload(file, ['pdf']);
  const bytes = await readFileBytes(file);
  const doc = await PDFDocument.load(bytes);
  requireInput(doc.getPageCount() > 0 && doc.getPageCount() <= 250, 'Use a PDF with 1 to 250 pages.', 400, 'PAGE_LIMIT_EXCEEDED');
  return doc;
}
