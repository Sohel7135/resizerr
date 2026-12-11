import { getDocument, GlobalWorkerOptions } from '/vendor/pdfjs-dist/build/pdf.mjs';

GlobalWorkerOptions.workerSrc = '/vendor/pdfjs-dist/build/pdf.worker.mjs';
export const openPdf = data => getDocument({
  data, isEvalSupported:false, maxImageSize:24_000_000,
  cMapUrl:'/vendor/pdfjs-dist/cmaps/', cMapPacked:true,
  standardFontDataUrl:'/vendor/pdfjs-dist/standard_fonts/',
  wasmUrl:'/vendor/pdfjs-dist/wasm/'
});
