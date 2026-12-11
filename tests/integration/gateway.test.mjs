import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';
import sharp from 'sharp';
import JSZip from 'jszip';
import forge from 'node-forge';

let server, fixtures, base;
let logs = '';
const native = process.env.RESIZERR_TEST_NATIVE === '1';

before(async () => {
  base = process.env.RESIZERR_TEST_URL;
  if (!process.env.RESIZERR_TEST_URL) {
    const listeners = await Promise.all(Array.from({length:4},() => new Promise((resolve,reject) => {
      const listener = net.createServer().once('error',reject);
      listener.listen(0,'127.0.0.1',() => resolve(listener));
    })));
    const [PORT,PDF_PORT,CONVERSION_PORT,SECURITY_PORT] = listeners.map(listener => String(listener.address().port));
    await Promise.all(listeners.map(listener => new Promise(resolve => listener.close(resolve))));
    base = 'http://127.0.0.1:'+PORT;
    server = spawn(process.execPath,['scripts/start.mjs'],{env:{...process.env,PORT,PDF_PORT,CONVERSION_PORT,SECURITY_PORT}});
    for (const stream of [server.stdout,server.stderr]) stream.on('data',data => logs += data);
  }
  let ready = false;
  for (let attempt = 0; attempt < 70; attempt++) {
    if (server?.exitCode !== null && server?.exitCode !== undefined) break;
    try {
      if ((await fetch(base+'/api/health',{signal:AbortSignal.timeout(750)})).ok &&
        (!server || ['pdf','conversion','security'].every(name => logs.includes(name+' listening')))) { ready = true; break; }
    } catch {}
    await new Promise(resolve => setTimeout(resolve,120));
  }
  assert.ok(ready,logs);
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let index = 0; index < 3; index++) {
    const page = doc.addPage([300+index*20,450]);
    page.drawText('resizerr sample page '+(index+1),{x:22,y:385,font,size:16});
    page.drawText('Quantity',{x:30,y:340,font,size:12});
    page.drawText('25',{x:185,y:340,font,size:12});
  }
  const pdf = await doc.save();
  const png = await sharp({create:{width:30,height:20,channels:3,background:'#503fe2'}}).png().toBuffer();
  fixtures = {pdf:new File([pdf],'sample.pdf'), png:new File([png],'sample.png')};
});

after(async () => {
  if (!server || server.exitCode !== null) return;
  if (process.platform === 'win32') {
    const cleanup = spawn('taskkill',['/PID',String(server.pid),'/T','/F'],{windowsHide:true});
    await once(cleanup,'exit');
  } else {
    server.kill();
    await once(server,'exit');
  }
});

async function request(tool,files,settings = {},asset) {
  const data = new FormData();
  for (const file of files) data.append('files',file);
  data.set('settings',JSON.stringify(settings));
  if (asset) data.set('asset',asset);
  return fetch(base+'/api/tools/'+tool,{method:'POST',body:data});
}

async function result(tool,files,settings,asset) {
  const response = await request(tool,files,settings,asset);
  assert.equal(response.status,200,response.ok ? undefined : tool + ': ' + await response.text() + '\n' + logs);
  return {response,data:new Uint8Array(await response.arrayBuffer())};
}

test('serves workspace routes and bundled modules',async () => {
  for (const url of [
    '/','/views/tool.html','/assets/styles.css','/src/main.mjs','/src/controllers/tool.mjs',
    '/src/lib/pdf-preview.mjs','/src/lib/client-sign.mjs','/src/directives/selection-box.mjs',
    '/vendor/angular/angular.min.js','/vendor/pdfjs-dist/build/pdf.worker.mjs',
    '/vendor/pdf-lib/dist/pdf-lib.esm.min.js','/vendor/node-forge/dist/forge.min.js'
  ]) {
    const response = await fetch(base+url);
    assert.equal(response.status,200,url);
    await response.arrayBuffer();
  }
});

test('merge, split, extract, remove and rotate preserve page order',async () => {
  const file = fixtures.pdf;
  const open = async (tool,files,settings) => PDFDocument.load((await result(tool,files,settings)).data);
  assert.equal((await open('merge',[file,file])).getPageCount(),6);
  const parts = await JSZip.loadAsync((await result('split',[file],{ranges:'1; 2-3'})).data);
  assert.equal((await PDFDocument.load(await parts.file('part-002.pdf').async('uint8array'))).getPageCount(),2);
  assert.deepEqual((await open('extract',[file],{pages:'3,1'})).getPages().map(page => page.getWidth()),[340,300]);
  assert.deepEqual((await open('remove',[file],{pages:'2'})).getPages().map(page => page.getWidth()),[300,340]);
  const arranged = await open('organize',[file],{order:[{page:3,rotation:90},{page:1},{page:2}]});
  assert.deepEqual(arranged.getPages().map(page => page.getWidth()),[340,300,320]);
  assert.equal(arranged.getPage(0).getRotation().angle,90);
});

test('annotation, cropping, images and compression return valid PDFs',async () => {
  const file = fixtures.pdf;
  for (const [name,settings,asset] of [
    ['page-numbers',{style:'total'}],['edit',{text:'Hello'}],['edit',{mode:'highlight'}],
    ['edit',{mode:'draw',strokes:[[[0,0],[1,1]]]}],['watermark',{text:'DRAFT'}],
    ['watermark',{mode:'image'},fixtures.png],['visual-sign',{},fixtures.png]
  ]) {
    const response = await result(name,[file],settings,asset);
    assert.equal((await PDFDocument.load(response.data)).getPageCount(),3,name);
  }
  const {data} = await result('crop',[file],{width:50,height:50,pages:'2'});
  const cropped = await PDFDocument.load(data);
  assert.equal(cropped.getPage(0).getCropBox().width,300);
  assert.equal(cropped.getPage(1).getCropBox().width,160);
  assert.equal((await PDFDocument.load((await result('images-to-pdf',[fixtures.png,fixtures.png])).data)).getPageCount(),2);
  const compressed = await result('compress',[file],{level:'low'});
  assert.equal(Number(compressed.response.headers.get('x-original-bytes')),file.size);
  assert.ok(compressed.data.length <= file.size);
});

test('PDF converts to Office files and JPG archives',async () => {
  for (const [name,member] of [
    ['pdf-to-word','word/document.xml'],['pdf-to-excel','xl/worksheets/sheet1.xml'],
    ['pdf-to-powerpoint','ppt/slides/slide3.xml'],['pdf-to-jpg','page-3.jpg']
  ]) {
    const zip = await JSZip.loadAsync((await result(name,[fixtures.pdf])).data);
    const entry = zip.file(member);
    assert.ok(entry,member);
    if (name === 'pdf-to-word') assert.match(await entry.async('string'),/resizerr sample page 1/);
    if (name === 'pdf-to-excel') assert.ok(zip.file('xl/worksheets/sheet3.xml'));
    if (name === 'pdf-to-jpg') assert.equal((await sharp(await entry.async('nodebuffer')).metadata()).format,'jpeg');
  }
});

test('adds a cryptographic PDF signature with a PKCS#12 certificate',async () => {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '01';
  cert.validity.notBefore = new Date(Date.now()-60000);
  cert.validity.notAfter = new Date(Date.now()+600000);
  cert.setSubject([{name:'commonName',value:'resizerr integration test'}]);
  cert.setIssuer(cert.subject.attributes);
  cert.sign(keys.privateKey,forge.md.sha256.create());
  const p12 = forge.pkcs12.toPkcs12Asn1(keys.privateKey,[cert],'fixture',{algorithm:'3des'});
  const asset = new File([Buffer.from(forge.asn1.toDer(p12).getBytes(),'binary')],'test.p12');
  const {data} = await result('digital-sign',[fixtures.pdf],{password:'fixture'},asset);
  const signed = Buffer.from(data).toString('latin1');
  assert.match(signed,/\/ByteRange\s*\[0 \d+ \d+ \d+\]/);
  assert.match(signed,/\/SubFilter \/adbe\.pkcs7\.detached/);
});

test('validates input, structured error codes, and page ranges',async () => {
  const mergeErr = await request('merge',[fixtures.pdf]);
  assert.equal(mergeErr.status,400);
  assert.ok(mergeErr.headers.get('x-request-id'));
  assert.equal((await mergeErr.json()).code,'INVALID_INPUT');

  const rangeErr = await request('extract',[fixtures.pdf],{pages:'27'});
  assert.equal(rangeErr.status,400);

  const invalidPdf = await request('extract',[new File(['invalid'],'x.pdf')],{pages:'1'});
  assert.equal(invalidPdf.status,400);
  assert.equal((await invalidPdf.json()).code,'INVALID_FILE_CONTENT');

  const unknownErr = await request('unknown',[fixtures.pdf]);
  assert.equal(unknownErr.status,404);
  assert.equal((await unknownErr.json()).code,'UNKNOWN_TOOL');

  const fakeCert = new File(['0000not-a-cert'],'bad.p12');
  const certErr = await request('digital-sign',[fixtures.pdf],{},fakeCert);
  assert.equal(certErr.status,400);
  assert.equal((await certErr.json()).code,'INVALID_FILE_CONTENT');
});

test('crop and Unicode edit respect rotated PDF coordinates',async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([200,400]);
  page.setRotation(degrees(90));
  const rotatedFile = new File([await doc.save()],'rotated.pdf');

  const cropped = await PDFDocument.load((await result('crop',[rotatedFile],{x:10,y:20,width:50,height:50})).data);
  const box = cropped.getPage(0).getCropBox();
  assert.equal(box.width,100);
  assert.equal(box.height,200);

  const edited = await PDFDocument.load((await result('edit',[rotatedFile],{page:1,mode:'text',x:10,y:10,width:60,height:20,fontSize:16,text:'Café € 中文'})).data);
  assert.equal(edited.getPageCount(),1);
});

test('native tools encrypt, unlock, rewrite, replace, convert and OCR', {skip:!native}, async () => {
  const file = fixtures.pdf;
  const encrypted = await result('protect',[file],{password:'fixture',print:false,copy:false,modify:false});
  await assert.rejects(PDFDocument.load(encrypted.data));
  const protectedFile = new File([encrypted.data],'protected.pdf');
  assert.equal((await request('unlock',[protectedFile],{password:'wrong'})).status,422);
  const unlocked = await result('unlock',[protectedFile],{password:'fixture'});
  assert.equal((await PDFDocument.load(unlocked.data)).getPageCount(),3);
  for (const [tool,settings] of [['repair',{}],['compress',{level:'high'}],['edit',{mode:'replace',x:4,y:10,width:90,height:9,text:'Updated'}],['pdf-to-pdfa',{}],['ocr',{}]]) {
    const {data} = await result(tool,[file],settings);
    assert.ok((await PDFDocument.load(data)).getPageCount() > 0,tool);
  }
  const html = new File(['<h1>Example document</h1>'],'example.html');
  assert.equal((await PDFDocument.load((await result('office-to-pdf',[html])).data)).getPageCount(),1);
});
