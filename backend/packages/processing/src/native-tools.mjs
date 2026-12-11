import path from 'node:path';
import os from 'node:os';
import { mkdtemp, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { MB } from './limits.mjs';
import { requireInput } from './files.mjs';

const run = promisify(execFile);

export async function temporary(task) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'resizerr-'));
  try { return await task(dir); }
  finally { await rm(dir, {recursive:true, force:true, maxRetries:3}); }
}

export async function native(tool, args, dir, {warning = false} = {}) {
  const executables = {qpdf:'qpdf', gs:process.platform === 'win32' ? 'gswin64c' : 'gs',
    soffice:'soffice', ocrmypdf:'ocrmypdf', python:process.platform === 'win32' ? 'python' : 'python3',
    pdftotext:'pdftotext'};
  const binary = process.env[tool.toUpperCase() + '_BIN'] || executables[tool];
  try {
    return await run(binary, args, {cwd:dir, timeout:120000, maxBuffer:4 * MB, windowsHide:true});
  } catch (error) {
    if (warning && error.code === 3) return {stdout:error.stdout};
    if (error.code === 'ENOENT') requireInput(false, tool + ' is unavailable. Start the Docker Compose stack or install the CLI.', 503, 'NATIVE_TOOL_UNAVAILABLE');
    if (error.killed) requireInput(false, 'Document processing exceeded the time limit.', 422, 'PROCESSING_TIMEOUT');
    requireInput(false, 'The document could not be processed by ' + tool + '. Check its format, password, and settings.', 422, 'NATIVE_TOOL_FAILED');
  }
}
