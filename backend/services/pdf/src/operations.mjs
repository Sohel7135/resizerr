import path from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';
import { archive, output, readFileBytes, requireInput } from '../../../packages/processing/src/files.mjs';
import { native, temporary } from '../../../packages/processing/src/native-tools.mjs';
import { pdf } from '../../../packages/pdf/src/document.mjs';
import { copy, image, number, pages, save } from './document-tools.mjs';
import { box, dark, edit, placeSignature, toPdfPoint, visualMetrics } from './annotations.mjs';

export const operations = {
  async merge(files) {
    requireInput(files.length >= 2, 'Add at least two PDF files to merge.');
    const merged = await PDFDocument.create();
    for (const file of files) {
      const source = await pdf(file);
      requireInput(merged.getPageCount() + source.getPageCount() <= 250, 'The merged file must have at most 250 pages.');
      for (const page of await merged.copyPages(source,source.getPageIndices())) merged.addPage(page);
    }
    return save(merged,'merged.pdf');
  },
  async split([file], settings) {
    const doc = await pdf(file);
    const ranges = (settings.ranges || '').trim()
      ? settings.ranges.split(';') : doc.getPageIndices().map(index => String(index + 1));
    requireInput(ranges.length <= 250, 'Enter at most 250 groups.');
    const items = [];
    for (const [index, range] of ranges.entries()) {
      const part = await copy(doc,pages(range,doc.getPageCount()));
      items.push(await save(part,'part-' + String(index + 1).padStart(3,'0') + '.pdf'));
    }
    return archive(items,'split-pages.zip');
  },
  async extract([file], settings) {
    const doc = await pdf(file);
    return save(await copy(doc,pages(settings.pages,doc.getPageCount())),'extracted-pages.pdf');
  },
  async remove([file], settings) {
    const doc = await pdf(file);
    const excluded = new Set(pages(settings.pages,doc.getPageCount()));
    const left = doc.getPageIndices().filter(index => !excluded.has(index));
    requireInput(left.length, 'Keep at least one page.');
    for (const index of [...excluded].sort((a,b) => b-a)) doc.removePage(index);
    return save(doc,'pages-removed.pdf');
  },
  async organize([file], settings) {
    const doc = await pdf(file);
    const list = settings.order;
    requireInput(Array.isArray(list) && list.length === doc.getPageCount(), 'Include every page in the new order.');
    const indices = list.map(item => parseInt(number(item.page,0,1,doc.getPageCount()),10) - 1);
    requireInput(new Set(indices).size === doc.getPageCount(), 'Each page must appear once.');
    const arranged = await copy(doc,indices);
    arranged.getPages().forEach((page, index) => {
      const angle = list[index].rotation || 0;
      requireInput([0,90,180,270].includes(angle), 'Choose a quarter-turn rotation.');
      page.setRotation(degrees((page.getRotation().angle + angle) % 360));
    });
    return save(arranged,'organized.pdf');
  },
  async compress([file], settings) {
    const doc = await pdf(file);
    const level = settings.level || 'medium';
    requireInput(['low','medium','high'].includes(level), 'Choose a compression level.');
    let data;
    try {
      data = await temporary(async dir => {
        const source = file.path || path.join(dir,'source.pdf'), target = path.join(dir,'compressed.pdf');
        if (!file.path) await writeFile(source, await readFileBytes(file));
        const preset = {low:'/prepress',medium:'/ebook',high:'/screen'}[level];
        await native('gs',['-dSAFER','-dNOPAUSE','-dBATCH','-sDEVICE=pdfwrite','-dPDFSETTINGS='+preset,'-sOutputFile='+target,source],dir);
        return readFile(target);
      });
    } catch (error) {
      if (error.status !== 503 || level !== 'low') throw error;
      data = await doc.save({useObjectStreams:true,updateFieldAppearances:false});
    }
    const original = file.size;
    let payload = data;
    if (data.length >= original) payload = await readFileBytes(file);
    return output(payload,'compressed.pdf',{'X-Original-Bytes':String(original),'X-Result-Bytes':String(payload.length)});
  },
  async 'page-numbers'([file], settings) {
    const doc = await pdf(file), font = await doc.embedFont(StandardFonts.Helvetica);
    const start = number(settings.start,1,0,99999), size = number(settings.fontSize,12,6,60);
    for (const [index,page] of doc.getPages().entries()) {
      const label = settings.style === 'total' ? (index + start) + ' / ' + (start + doc.getPageCount() - 1) : String(index + start);
      const metrics = visualMetrics(page), position = settings.position || 'bottom-center';
      const width = font.widthOfTextAtSize(label,size);
      const vx = position.endsWith('left') ? 20 : position.endsWith('right') ? metrics.width-width-20 : (metrics.width-width)/2;
      const vy = position.startsWith('top') ? 20 + size : metrics.height - 20;
      const origin = toPdfPoint(metrics, vx, vy);
      page.drawText(label,{x:origin.x,y:origin.y,size,font,color:dark,rotate:degrees(metrics.rot)});
    }
    return save(doc,'numbered.pdf');
  },
  async watermark([file], settings, asset) {
    const doc = await pdf(file);
    const opacity = number(settings.opacity,35,1,100) / 100;
    const stamp = settings.mode === 'image' ? await image(doc,asset) : null;
    const label = settings.text || 'CONFIDENTIAL';
    requireInput(typeof label === 'string' && label.length <= 100, 'Use a watermark up to 100 characters.');
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    for (const page of doc.getPages()) {
      const metrics = visualMetrics(page), rot = degrees(metrics.rot);
      if (stamp) {
        const scale = Math.min(metrics.width*.55/stamp.width,metrics.height*.55/stamp.height);
        const width = stamp.width*scale, height = stamp.height*scale;
        const origin = toPdfPoint(metrics,(metrics.width-width)/2,(metrics.height+height)/2);
        page.drawImage(stamp,{x:origin.x,y:origin.y,width,height,opacity,rotate:rot});
      } else {
        const size = Math.min(metrics.width*.65 / font.widthOfTextAtSize(label,1),52);
        const textWidth = font.widthOfTextAtSize(label,size);
        const origin = toPdfPoint(metrics,(metrics.width-textWidth)/2,metrics.height*.5+size*.35);
        page.drawText(label,{x:origin.x,y:origin.y,font,size,opacity,color:dark,rotate:rot});
      }
    }
    return save(doc,'watermarked.pdf');
  },
  async crop([file], settings) {
    const doc = await pdf(file);
    const targets = settings.pages ? pages(settings.pages,doc.getPageCount()) : doc.getPageIndices();
    for (const index of targets) {
      const page = doc.getPage(index), { cropRect } = box(page,settings);
      page.setCropBox(cropRect.x, cropRect.y, cropRect.width, cropRect.height);
    }
    return save(doc,'cropped.pdf');
  },
  edit,
  async 'visual-sign'([file], settings, asset) {
    const doc = await pdf(file);
    await placeSignature(doc,settings,asset);
    return save(doc,'signed.pdf');
  },
  async 'images-to-pdf'(files) {
    const doc = await PDFDocument.create();
    for (const file of files) {
      const stamp = await image(doc,file);
      const scale = Math.min(1,1200 / Math.max(stamp.width,stamp.height));
      const width = stamp.width*scale, height = stamp.height*scale;
      doc.addPage([width,height]).drawImage(stamp,{x:0,y:0,width,height});
    }
    return save(doc,'images.pdf');
  }
};
