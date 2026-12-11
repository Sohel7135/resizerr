import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const instances = [
  ['backend/services/pdf/src/server.mjs', process.env.PDF_PORT || '4101'],
  ['backend/services/conversion/src/server.mjs', process.env.CONVERSION_PORT || '4102'],
  ['backend/services/security/src/server.mjs', process.env.SECURITY_PORT || '4103'],
  ['backend/gateway/src/server.mjs', process.env.PORT || '3000']
];
const env = {
  ...process.env,
  PDF_SERVICE: 'http://127.0.0.1:' + instances[0][1],
  CONVERSION_SERVICE: 'http://127.0.0.1:' + instances[1][1],
  SECURITY_SERVICE: 'http://127.0.0.1:' + instances[2][1]
};
const children = instances.map(([entry, port]) => spawn(process.execPath, [
  fileURLToPath(new URL('../' + entry, import.meta.url))
], { stdio: 'inherit', env: { ...env, PORT: port, BIND_HOST: '127.0.0.1' } }));

let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  children.forEach(child => { if (child.exitCode === null) child.kill('SIGTERM'); });
  setTimeout(() => {
    children.forEach(child => { if (child.exitCode === null) child.kill('SIGKILL'); });
  }, 5000).unref();
}
children.forEach(child => {
  child.on('exit', () => stop(1));
  child.on('error', error => { console.error(error.message); stop(1); });
});
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
