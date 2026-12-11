import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';
import JSZip from 'jszip';
import forge from 'node-forge';
import { box, edit, visualMetrics } from '../../backend/services/pdf/src/annotations.mjs';
import { pages } from '../../backend/services/pdf/src/document-tools.mjs';
import { verifyUpload } from '../../backend/packages/processing/src/files.mjs';
import { clusterTextItems } from '../../backend/services/conversion/src/pdf-reader.mjs';

test('visualMetrics and box handle rotated pages accurately', async () => {
  const doc = await PDFDocument.create();
  const p90 = doc.addPage([300, 500]);
  p90.setRotation(degrees(90));
  const metrics = visualMetrics(p90);
  assert.equal(metrics.width, 500);
  assert.equal(metrics.height, 300);

  const selection = box(p90, { x: 10, y: 20, width: 40, height: 30 });
  assert.equal(selection.width, 200);
  assert.equal(selection.height, 90);
  assert.deepEqual(selection.cropRect, { x: 60, y: 50, width: 90, height: 200 });

  assert.throws(
    () => box(p90, { x: 80, y: 10, width: 30, height: 10 }),
    error => error.code === 'SELECTION_OUT_OF_BOUNDS' && error.status === 400
  );
});

test('edit supports Unicode text outside WinAnsi encoding', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([300, 400]);
  page.setRotation(degrees(90));
  const bytes = await doc.save();
  const file = { originalname: 'test.pdf', buffer: Buffer.from(bytes), size: bytes.length };

  const result = await edit([file], { page: 1, mode: 'text', x: 10, y: 10, width: 70, height: 20, fontSize: 16, text: 'Café € 中文' });
  const updated = await PDFDocument.load(result.data);
  assert.equal(updated.getPageCount(), 1);
});

test('pages parser validates ranges and rejects out-of-bounds pages', () => {
  assert.deepEqual(pages('1, 3-4', 5), [0, 2, 3]);
  assert.throws(() => pages('2-1', 5), error => error.status === 400);
  assert.throws(() => pages('6', 5), error => error.status === 400);
});

test('verifyUpload checks OOXML structure, external refs, and PKCS#12 ASN.1', async () => {
  // Valid minimal OOXML with safe external hyperlink
  const safeZip = new JSZip();
  safeZip.file('[Content_Types].xml', '<Types/>');
  safeZip.file('word/document.xml', '<document/>');
  safeZip.file('word/_rels/document.xml.rels',
    '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com" TargetMode="External"/></Relationships>');
  const safeDocx = await safeZip.generateAsync({ type: 'nodebuffer' });
  await verifyUpload({ originalname: 'safe.docx', buffer: safeDocx }, ['docx']);

  // Unsafe OOXML with external image target
  const unsafeZip = new JSZip();
  unsafeZip.file('[Content_Types].xml', '<Types/>');
  unsafeZip.file('word/document.xml', '<document/>');
  unsafeZip.file('word/_rels/document.xml.rels',
    '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="http://169.254.169.254/latest" TargetMode="External"/></Relationships>');
  const unsafeDocx = await unsafeZip.generateAsync({ type: 'nodebuffer' });
  await assert.rejects(
    () => verifyUpload({ originalname: 'ssrf.docx', buffer: unsafeDocx }, ['docx']),
    error => error.code === 'UNSAFE_EXTERNAL_REFERENCE'
  );

  // Plain ZIP masquerading as DOCX
  const plainZip = new JSZip();
  plainZip.file('hello.txt', 'not an office file');
  const fakeDocx = await plainZip.generateAsync({ type: 'nodebuffer' });
  await assert.rejects(
    () => verifyUpload({ originalname: 'fake.docx', buffer: fakeDocx }, ['docx']),
    error => error.code === 'INVALID_FILE_CONTENT'
  );

  // Text starting with '0' (0x30) masquerading as PKCS#12
  await assert.rejects(
    () => verifyUpload({ originalname: 'fake.p12', buffer: Buffer.from('0000not-asn1') }, ['p12']),
    error => error.code === 'INVALID_FILE_CONTENT'
  );

  // Valid PKCS#12
  const keys = forge.pki.rsa.generateKeyPair(1024);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '01';
  cert.validity.notBefore = new Date(Date.now() - 60000);
  cert.validity.notAfter = new Date(Date.now() + 60000);
  cert.setSubject([{ name: 'commonName', value: 'unit' }]);
  cert.setIssuer(cert.subject.attributes);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], 'pass', { algorithm: '3des' });
  const p12Bytes = Buffer.from(forge.asn1.toDer(asn1).getBytes(), 'binary');
  await verifyUpload({ originalname: 'valid.p12', buffer: p12Bytes }, ['p12']);
});

test('clusterTextItems groups lines and columns proportionally to font height', () => {
  const rows = clusterTextItems([
    { str: 'Item', width: 28, height: 14, transform: [14, 0, 0, 14, 20, 200] },
    { str: 'Total', width: 32, height: 14, transform: [14, 0, 0, 14, 180, 198] },
    { str: 'Alpha', width: 35, height: 12, transform: [12, 0, 0, 12, 20, 170] },
    { str: '$10', width: 20, height: 12, transform: [12, 0, 0, 12, 180, 170] }
  ]);
  assert.deepEqual(rows, [
    ['Item', 'Total'],
    ['Alpha', '$10']
  ]);
});
