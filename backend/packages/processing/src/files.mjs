import path from 'node:path';
import { open, readFile } from 'node:fs/promises';
import forge from 'node-forge';
import JSZip from 'jszip';

const types = {
  pdf: 'application/pdf',
  zip: 'application/zip',
  txt: 'text/plain; charset=utf-8',
  jpg: 'image/jpeg',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
};

const ooxmlRoot = { docx: 'word/', xlsx: 'xl/', pptx: 'ppt/' };

export function requireInput(condition, message, status = 400, code = 'INVALID_INPUT') {
  if (!condition) throw Object.assign(new Error(message), { status, code });
}

export function extension(file) {
  return path.extname(file.originalname || file.name || '').slice(1).toLowerCase();
}

export async function readFileBytes(file) {
  if (file.buffer) return file.buffer;
  return readFile(file.path);
}

async function readHead(file, length = 1024) {
  if (file.buffer) return file.buffer.subarray(0, length);
  const handle = await open(file.path, 'r');
  try {
    const buf = Buffer.allocUnsafe(length);
    const { bytesRead } = await handle.read(buf, 0, length, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

function checkMagic(ext, head) {
  const valid = {
    pdf: () => head.subarray(0, 1024).includes(Buffer.from('%PDF-')),
    jpg: () => head.length >= 3 && head[0] === 255 && head[1] === 216 && head[2] === 255,
    jpeg: () => head.length >= 3 && head[0] === 255 && head[1] === 216 && head[2] === 255,
    png: () => head.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')),
    docx: () => head.subarray(0, 4).equals(Buffer.from('504b0304', 'hex')),
    xlsx: () => head.subarray(0, 4).equals(Buffer.from('504b0304', 'hex')),
    pptx: () => head.subarray(0, 4).equals(Buffer.from('504b0304', 'hex')),
    p12: () => head.length >= 2 && head[0] === 0x30,
    pfx: () => head.length >= 2 && head[0] === 0x30,
    html: () => head.length > 0 && !head.includes(0),
    htm: () => head.length > 0 && !head.includes(0)
  };
  return Boolean(valid[ext]?.());
}

export async function validateStructure(file, ext) {
  if (ext === 'docx' || ext === 'xlsx' || ext === 'pptx') {
    const data = await readFileBytes(file);
    let zip;
    try { zip = await JSZip.loadAsync(data); }
    catch { requireInput(false, 'The Office archive is corrupted.', 400, 'INVALID_FILE_CONTENT'); }
    const names = Object.keys(zip.files);
    const hasTypes = Boolean(zip.file('[Content_Types].xml'));
    const hasRoot = names.some(name => name.startsWith(ooxmlRoot[ext]));
    requireInput(hasTypes && hasRoot, 'The file contents do not match the selected Office format.', 400, 'INVALID_FILE_CONTENT');
    for (const name of names) {
      if (!name.endsWith('.rels')) continue;
      const xml = await zip.file(name).async('string');
      const externalRefs = xml.match(/<Relationship\b[^>]*TargetMode\s*=\s*["']External["'][^>]*>/gi) || [];
      for (const rel of externalRefs) {
        const isHyperlink = /Type\s*=\s*["'][^"']*\/hyperlink["']/i.test(rel);
        requireInput(isHyperlink, 'External linked media or objects in Office documents are not allowed.', 400, 'UNSAFE_EXTERNAL_REFERENCE');
      }
    }
  } else if (ext === 'p12' || ext === 'pfx') {
    const data = await readFileBytes(file);
    try {
      const asn1 = forge.asn1.fromDer(forge.util.createBuffer(data.toString('binary')), { parseAllBytes: false });
      requireInput(asn1.tagClass === forge.asn1.Class.UNIVERSAL && asn1.type === forge.asn1.Type.SEQUENCE,
        'The certificate file is not a valid PKCS#12 container.', 400, 'INVALID_FILE_CONTENT');
    } catch (error) {
      if (error.status) throw error;
      requireInput(false, 'The certificate file is not a valid PKCS#12 container.', 400, 'INVALID_FILE_CONTENT');
    }
  } else if (ext === 'html' || ext === 'htm') {
    const data = await readFileBytes(file);
    requireInput(data.length > 0 && !data.includes(0), 'The HTML file contains unsupported binary content.', 400, 'INVALID_FILE_CONTENT');
  }
}

export function verify(file, accepted) {
  const ext = file && extension(file);
  requireInput(accepted.includes(ext), 'Select a supported file (' + accepted.join(', ') + ').', 400, 'UNSUPPORTED_FORMAT');
  const data = file.buffer;
  if (data) {
    requireInput(checkMagic(ext, data), 'The file contents do not match the selected format.', 400, 'INVALID_FILE_CONTENT');
  }
  return file;
}

export async function verifyUpload(file, accepted) {
  const ext = file && extension(file);
  requireInput(accepted.includes(ext), 'Select a supported file (' + accepted.join(', ') + ').', 400, 'UNSUPPORTED_FORMAT');
  const head = await readHead(file, 1024);
  requireInput(checkMagic(ext, head), 'The file contents do not match the selected format.', 400, 'INVALID_FILE_CONTENT');
  await validateStructure(file, ext);
  return file;
}

export function output(data, name, headers = {}) {
  return { data: Buffer.from(data), name, headers, type: types[path.extname(name).slice(1)] };
}

export async function archive(items, name) {
  const zip = new JSZip();
  for (const item of items) zip.file(item.name, item.data);
  return output(await zip.generateAsync({ type: 'nodebuffer' }), name);
}
