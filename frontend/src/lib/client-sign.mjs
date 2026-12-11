const BYTE_RANGE_PLACEHOLDER = '**********';
const SIGNATURE_LENGTH = 16384;

function loadForge() {
  if (globalThis.forge) return Promise.resolve(globalThis.forge);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = '/vendor/node-forge/dist/forge.min.js';
    script.onload = () => (globalThis.forge ? resolve(globalThis.forge) : reject(new Error('Certificate library failed to initialize.')));
    script.onerror = () => reject(new Error('Certificate library could not be loaded.'));
    document.head.appendChild(script);
  });
}

function bytesToLatin1(bytes) {
  let out = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    out += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return out;
}

function asciiBytes(text) {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
  return out;
}

function concatBytes(...parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export async function signPdfClientSide(pdfFile, certFile, settings = {}) {
  const [{ PDFArray, PDFDict, PDFDocument, PDFHexString, PDFInvalidObject, PDFName, PDFNumber, PDFString }, forge] =
    await Promise.all([import('/vendor/pdf-lib/dist/pdf-lib.esm.min.js'), loadForge()]);

  const pdfBytes = new Uint8Array(await pdfFile.arrayBuffer());
  const certBytes = new Uint8Array(await certFile.arrayBuffer());

  let doc;
  try {
    doc = await PDFDocument.load(pdfBytes);
  } catch {
    throw new Error('This file or its settings could not be processed. Check the format and values.');
  }
  if (doc.getPageCount() < 1 || doc.getPageCount() > 250) {
    throw new Error('Use a PDF with 1 to 250 pages.');
  }

  let certificate, privateKey;
  const certBagsAll = [];
  try {
    const asn1 = forge.asn1.fromDer(forge.util.createBuffer(bytesToLatin1(certBytes)));
    const p12 = forge.pkcs12.pkcs12FromAsn1(asn1, false, String(settings.password || ''));
    const certBags = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] || [];
    const keyBags = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag]
      || p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag]
      || [];
    privateKey = keyBags[0]?.key;
    for (const bag of certBags) {
      if (!bag?.cert) continue;
      certBagsAll.push(bag.cert);
      if (privateKey && privateKey.n.compareTo(bag.cert.publicKey.n) === 0 && privateKey.e.compareTo(bag.cert.publicKey.e) === 0) {
        certificate = bag.cert;
      }
    }
  } catch {
    throw new Error('Invalid certificate file or password.');
  }
  if (!privateKey || !certificate) {
    throw new Error('Invalid certificate file or password.');
  }

  const page = doc.getPages()[0];
  const signerName = String(settings.signer || 'Signer').slice(0, 100);
  const createPdfString = text => ([...text].some(ch => ch.charCodeAt(0) > 127) ? PDFHexString.fromText(text) : PDFString.of(text));

  const byteRange = PDFArray.withContext(doc.context);
  byteRange.push(PDFNumber.of(0));
  byteRange.push(PDFName.of(BYTE_RANGE_PLACEHOLDER));
  byteRange.push(PDFName.of(BYTE_RANGE_PLACEHOLDER));
  byteRange.push(PDFName.of(BYTE_RANGE_PLACEHOLDER));

  const placeholder = PDFHexString.of('\0'.repeat(SIGNATURE_LENGTH));
  const signatureDict = doc.context.obj({
    Type: 'Sig',
    Filter: 'Adobe.PPKLite',
    SubFilter: 'adbe.pkcs7.detached',
    ByteRange: byteRange,
    Contents: placeholder,
    Reason: createPdfString('Document approval'),
    M: PDFString.fromDate(new Date()),
    ContactInfo: createPdfString(''),
    Name: createPdfString(signerName),
    Location: createPdfString(''),
    Prop_Build: { Filter: { Name: 'Adobe.PPKLite' } }
  });
  const sigBuf = new Uint8Array(signatureDict.sizeInBytes());
  signatureDict.copyBytesInto(sigBuf, 0);
  const signatureDictRef = doc.context.register(PDFInvalidObject.of(sigBuf));

  const rect = PDFArray.withContext(doc.context);
  [0, 0, 0, 0].forEach(c => rect.push(PDFNumber.of(c)));
  const apStream = doc.context.formXObject([], { BBox: [0, 0, 0, 0], Resources: {} });
  const widgetDict = doc.context.obj({
    Type: 'Annot',
    Subtype: 'Widget',
    FT: 'Sig',
    Rect: rect,
    V: signatureDictRef,
    T: PDFString.of('Signature1'),
    F: 4,
    P: page.ref,
    AP: { N: doc.context.register(apStream) }
  });
  const widgetDictRef = doc.context.register(widgetDict);

  let annotations = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  if (!annotations) annotations = doc.context.obj([]);
  annotations.push(widgetDictRef);
  page.node.set(PDFName.of('Annots'), annotations);

  let acroForm = doc.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
  if (!acroForm) {
    acroForm = doc.context.obj({ Fields: [] });
    doc.catalog.set(PDFName.of('AcroForm'), doc.context.register(acroForm));
  }
  const existingFlags = acroForm.has(PDFName.of('SigFlags')) ? acroForm.get(PDFName.of('SigFlags')).asNumber() : 0;
  acroForm.set(PDFName.of('SigFlags'), PDFNumber.of(existingFlags | 1 | 2));
  let fields = acroForm.get(PDFName.of('Fields'));
  if (!(fields instanceof PDFArray)) {
    fields = doc.context.obj([]);
    acroForm.set(PDFName.of('Fields'), fields);
  }
  fields.push(widgetDictRef);

  let saved = new Uint8Array(await doc.save({ useObjectStreams: false }));
  if (saved.length > 0 && saved[saved.length - 1] === 0x0a) saved = saved.subarray(0, saved.length - 1);

  const text = bytesToLatin1(saved);
  const byteRangeString = `/ByteRange [0 /${BYTE_RANGE_PLACEHOLDER} /${BYTE_RANGE_PLACEHOLDER} /${BYTE_RANGE_PLACEHOLDER}]`;
  const byteRangePos = text.indexOf(byteRangeString);
  if (byteRangePos < 0) throw new Error('Could not prepare PDF signature placeholder.');
  const byteRangeEnd = byteRangePos + byteRangeString.length;
  const contentsPos = text.indexOf('/Contents ', byteRangeEnd);
  const placeholderPos = text.indexOf('<', contentsPos);
  const placeholderEnd = text.indexOf('>', placeholderPos);
  const bracketLen = placeholderEnd + 1 - placeholderPos;
  const hexCapacity = bracketLen - 2;

  const ranges = [0, placeholderPos, placeholderPos + bracketLen, saved.length - (placeholderPos + bracketLen)];
  let actualByteRange = `/ByteRange [${ranges.join(' ')}]`;
  actualByteRange += ' '.repeat(byteRangeString.length - actualByteRange.length);

  const patched = concatBytes(
    saved.subarray(0, byteRangePos),
    asciiBytes(actualByteRange),
    saved.subarray(byteRangeEnd)
  );
  const toSign = concatBytes(patched.subarray(0, ranges[1]), patched.subarray(ranges[2], ranges[2] + ranges[3]));

  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(bytesToLatin1(toSign));
  certBagsAll.forEach(cert => p7.addCertificate(cert));
  p7.addSigner({
    key: privateKey,
    certificate,
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.signingTime, value: new Date() },
      { type: forge.pki.oids.messageDigest }
    ]
  });
  p7.sign({ detached: true });

  const derBytes = forge.asn1.toDer(p7.toAsn1()).getBytes();
  if (derBytes.length * 2 > hexCapacity) throw new Error('Signature exceeds placeholder capacity.');
  let hexSig = '';
  for (let i = 0; i < derBytes.length; i++) hexSig += derBytes.charCodeAt(i).toString(16).padStart(2, '0');
  hexSig += '00'.repeat(hexCapacity / 2 - derBytes.length);

  const finalPdf = concatBytes(
    patched.subarray(0, ranges[1]),
    asciiBytes(`<${hexSig}>`),
    patched.subarray(ranges[2])
  );
  return { blob: new Blob([finalPdf], { type: 'application/pdf' }), name: 'digitally-signed.pdf' };
}
