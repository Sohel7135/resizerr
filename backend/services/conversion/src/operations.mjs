import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import ExcelJS from 'exceljs';
import pptxgen from 'pptxgenjs';
import sanitize from 'sanitize-html';
import { archive, extension, output, readFileBytes, requireInput, verifyUpload } from '../../../packages/processing/src/files.mjs';
import { native, temporary } from '../../../packages/processing/src/native-tools.mjs';
import { inspect, render, textPages } from './pdf-reader.mjs';

async function office(file) {
  const accepted = ['docx','xlsx','pptx','html','htm'];
  const ext = extension(await verifyUpload(file,accepted));
  return temporary(async dir => {
    const safeHtml = ext === 'html' || ext === 'htm';
    const input = path.join(dir,'document.' + (safeHtml ? 'html' : ext));
    if (safeHtml) {
      const raw = (await readFileBytes(file)).toString('utf8');
      const content = '<!doctype html><meta charset="utf-8">' + sanitize(raw,{
        allowedAttributes:{td:['colspan','rowspan'],th:['colspan','rowspan']}, allowedSchemes:[]
      });
      await writeFile(input,content);
    } else if (file.path) {
      await copyFile(file.path, input);
    } else {
      await writeFile(input, file.buffer);
    }
    const profile = '-env:UserInstallation=' + pathToFileURL(path.join(dir,'profile')).href;
    const args = [profile,'--headless','--nologo','--norestore','--nodefault'];
    await native('soffice',[...args,'--convert-to','pdf','--outdir',dir,input],dir);
    const target = path.join(dir,'document.pdf');
    return output(await readFile(target),'converted.pdf');
  });
}

export const operations = {
  async 'office-to-pdf'([file]) { return office(file); },
  async 'pdf-to-pdfa'([file]) {
    await verifyUpload(file,['pdf']);
    return temporary(async dir => {
      const input = file.path || path.join(dir,'input.pdf'), target = path.join(dir,'archival.pdf');
      if (!file.path) await writeFile(input, await readFileBytes(file));
      await native('ocrmypdf',['--skip-text','--output-type','pdfa-2','--optimize','0',input,target],dir);
      return output(await readFile(target),'archival.pdf');
    });
  },
  async 'pdf-to-word'([file]) {
    return inspect(file,async doc => {
      const content = await textPages(doc);
      requireInput(content.some(page => page.length), 'Run OCR first to convert an image-only PDF to editable Word.');
      const children = content.flatMap((lines,index) => lines.length
        ? lines.map((line,row) => new Paragraph({children:[new TextRun(line.join('  '))],pageBreakBefore:index > 0 && row === 0}))
        : [new Paragraph({text:'',pageBreakBefore:index > 0})]);
      return output(await Packer.toBuffer(new Document({sections:[{children}]})),'converted.docx');
    });
  },
  async 'pdf-to-excel'([file]) {
    return inspect(file,async doc => {
      const content = await textPages(doc), workbook = new ExcelJS.Workbook();
      requireInput(content.some(page => page.length), 'Run OCR first to convert an image-only PDF to Excel.');
      content.forEach((lines,index) => {
        const sheet = workbook.addWorksheet('Page ' + (index + 1));
        const widths = [];
        for (const cells of lines) {
          sheet.addRow(cells);
          cells.forEach((value, col) => { widths[col] = Math.max(widths[col] || 10, String(value).length + 3); });
        }
        sheet.columns.forEach((column, col) => { column.width = Math.min(60, Math.max(12, widths[col] || 14)); });
      });
      return output(await workbook.xlsx.writeBuffer(),'converted.xlsx');
    });
  },
  async 'pdf-to-powerpoint'([file]) {
    return inspect(file,async doc => {
      const deck = new pptxgen();
      deck.layout = 'LAYOUT_WIDE';
      for (let index = 1; index <= doc.numPages; index++) {
        const picture = await render(doc,index,'image/png');
        const data = 'image/png;base64,' + picture.bytes.toString('base64');
        const slideWidth = 40/3, slideHeight = 7.5;
        const fit = Math.min(slideWidth/picture.width,slideHeight/picture.height);
        const w = picture.width*fit, h = picture.height*fit;
        deck.addSlide().addImage({data,x:(slideWidth-w)/2,y:(slideHeight-h)/2,w,h});
      }
      return output(await deck.write({outputType:'nodebuffer'}),'converted.pptx');
    });
  },
  async 'pdf-to-jpg'([file]) {
    return inspect(file,async doc => {
      const images = [];
      for (let index = 1; index <= doc.numPages; index++)
        images.push(output((await render(doc,index,'image/jpeg')).bytes,'page-' + index + '.jpg'));
      return images.length === 1 ? images[0] : archive(images,'pdf-images.zip');
    });
  },
  async ocr([file], settings) {
    await verifyUpload(file,['pdf']);
    const language = settings.language || 'eng';
    requireInput(['eng','spa'].includes(language),'Choose English or Spanish.');
    return temporary(async dir => {
      const input = file.path || path.join(dir,'input.pdf'), target = path.join(dir,'searchable.pdf');
      if (!file.path) await writeFile(input, await readFileBytes(file));
      await native('ocrmypdf',['--skip-text','--output-type','pdf','--optimize','0','--jobs','1','-l',language,input,target],dir);
      if (settings.format === 'text') {
        const text = path.join(dir,'text.txt');
        await native('pdftotext',['-layout',target,text],dir);
        return output(await readFile(text),'recognized-text.txt');
      }
      return output(await readFile(target),'searchable.pdf');
    });
  }
};
