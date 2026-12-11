import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { pdflibAddPlaceholder } from '@signpdf/placeholder-pdf-lib';
import { P12Signer } from '@signpdf/signer-p12';
import { SignPdf } from '@signpdf/signpdf';
import { pdf } from '../../../packages/pdf/src/document.mjs';
import { output, readFileBytes, requireInput, verifyUpload } from '../../../packages/processing/src/files.mjs';
import { native, temporary } from '../../../packages/processing/src/native-tools.mjs';

function password(value, optional = false) {
  if (optional && !value) return '';
  requireInput(typeof value === 'string' && value.length >= 1 && Buffer.byteLength(value) <= 127 && !/[\r\n\0]/.test(value),
    'Enter a password of at most 127 UTF-8 bytes without line breaks.', 400, 'INVALID_PASSWORD');
  return value;
}

async function transform(file, name, options) {
  await verifyUpload(file, ['pdf']);
  return temporary(async dir => {
    const input = file.path || path.join(dir, 'input.pdf'), target = path.join(dir, name);
    if (!file.path) await writeFile(input, await readFileBytes(file));
    // An argument file keeps passwords out of the child process command line.
    const config = path.join(dir, 'arguments');
    await writeFile(config, [...options, input, target].join('\n') + '\n', { mode: 0o600 });
    await native('qpdf', ['@' + config], dir, { warning: true });
    return output(await readFile(target), name);
  });
}

export const operations = {
  protect([file], settings) {
    const user = password(settings.password);
    const owner = password(settings.ownerPassword, true) || randomBytes(32).toString('hex');
    requireInput(user !== owner, 'Use a different permissions password.', 400, 'DUPLICATE_PASSWORD');
    return transform(file, 'protected.pdf', ['--encrypt', user, owner, '256',
      '--print=' + (settings.print === false ? 'none' : 'full'),
      '--modify=' + (settings.modify === false ? 'none' : 'all'),
      '--extract=' + (settings.copy === false ? 'n' : 'y'), '--']);
  },
  unlock([file], settings) {
    return transform(file, 'unlocked.pdf', ['--password=' + password(settings.password, true), '--decrypt']);
  },
  repair([file]) {
    return transform(file, 'repaired.pdf', ['--object-streams=generate']);
  },
  async 'digital-sign'([file], settings, asset) {
    requireInput(Boolean(asset), 'Choose the required image or certificate.', 400, 'MISSING_ASSET');
    await verifyUpload(asset, ['p12', 'pfx']);
    const doc = await pdf(file);
    const certBytes = await readFileBytes(asset);
    const signer = new P12Signer(certBytes, { passphrase: password(settings.password, true) });
    pdflibAddPlaceholder({
      pdfDoc: doc,
      reason: 'Document approval',
      name: String(settings.signer || 'Signer').slice(0, 100),
      location: '',
      contactInfo: '',
      signatureLength: 16384
    });
    const bytes = await doc.save({ useObjectStreams: false });
    return output(await new SignPdf().sign(Buffer.from(bytes), signer), 'digitally-signed.pdf');
  }
};
