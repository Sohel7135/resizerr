import { mkdir, writeFile } from 'node:fs/promises';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import sharp from 'sharp';

const dir = new URL('../examples/demo/',import.meta.url);
await mkdir(dir,{recursive:true});
for (const [name, labels] of [['project-notes',['Project notes','Timeline','Review checklist']],['supporting-notes',['Supporting notes','Appendix']]]) {
  const doc = await PDFDocument.create();
  const title = await doc.embedFont(StandardFonts.HelveticaBold);
  const text = await doc.embedFont(StandardFonts.Helvetica);
  for (const [index,label] of labels.entries()) {
    const page = doc.addPage([612,792]);
    page.drawRectangle({x:0,y:650,width:612,height:142,color:rgb(.32,.26,.87)});
    page.drawText('RESIZERR DEMO', {font:title,size:11,x:55,y:740,color:rgb(1,1,1)});
    page.drawText(label,{font:title,size:32,x:55,y:687,color:rgb(1,1,1)});
    page.drawText('Use this page to preview and test the document toolkit.',{font:text,size:14,x:55,y:600});
    page.drawText('Sample item', {font:title,size:12,x:55,y:480});
    page.drawText('Amount', {font:title,size:12,x:300,y:480});
    page.drawText('Review', {font:text,size:12,x:55,y:454});
    page.drawText(String((index+1)*25), {font:text,size:12,x:300,y:454});
  }
  await writeFile(new URL(name+'.pdf',dir),await doc.save());
}
await writeFile(new URL('sample-image.png',dir),
  await sharp({create:{width:480,height:280,channels:3,background:'#5143e7'}}).png().toBuffer());
console.log('Created three sample files in examples/demo/.');
