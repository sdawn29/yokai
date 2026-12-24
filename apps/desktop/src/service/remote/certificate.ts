import { execFile } from 'node:child_process';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isIPv4 } from 'node:net';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** The key and self-signed certificate for `name`, made only when there is none for it, so a phone's exception stays. */
export async function ensureCertificate(folder: string, name: string): Promise<{ key: string; cert: string }> {
  const [keyFile, certFile, nameFile] = ['key.pem', 'cert.pem', 'name'].map((file) => path.join(folder, file)) as [string, string, string];
  const read = () => Promise.all([readFile(keyFile, 'utf8'), readFile(certFile, 'utf8')]).then(([key, cert]) => ({ key, cert }));
  if (await readFile(nameFile, 'utf8').catch(() => '') === name) {
    const saved = await read().catch(() => undefined);
    if (saved) return saved;
  }
  await mkdir(folder, { recursive: true, mode: 0o700 });
  await run('/usr/bin/openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1',
    // Without the second, LibreSSL spells the curve out, which Electron's BoringSSL cannot read.
    '-pkeyopt', 'ec_param_enc:named_curve', '-nodes', '-days', '825',
    '-keyout', keyFile, '-out', certFile, '-subj', '/CN=Yokai', '-addext', `subjectAltName=${isIPv4(name) ? 'IP' : 'DNS'}:${name}`], { timeout: 15_000 });
  await Promise.all([chmod(keyFile, 0o600), chmod(certFile, 0o600)]);
  await writeFile(nameFile, name, { mode: 0o600 });
  return read();
}
