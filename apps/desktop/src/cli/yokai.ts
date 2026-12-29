/** The `yokai` command: installs the background service and pairs devices with it. It never opens Yokai's data itself. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { homedir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { renderUnicodeCompact } from 'uqr';
import type { PairingCode, RemoteAccessStatus } from '@yokai/workbench-contract';
import { appId, appName, nightly } from '../shared/app-name';
import { readLines, writeLine } from '../shared/control';
import type { ControlRequest } from '../shared/control';
import { controlSocket, profileFolder } from '../shared/profile';

/** Inside the app it runs on Yokai's own program, and from the source folder on Node. */
const packaged = Boolean(process.versions.electron);
const command = packaged ? appId : 'pnpm yokai';

const usage = `Usage: ${command} <command>
  install              Run ${appName} in the background, starting when you log in
  uninstall            Stop it. Threads and paired devices are kept
  status               Show whether it runs and where devices connect
  pair                 Show a code for a phone to scan, or a link for another Mac
  devices              List paired devices
  devices remove <n>   Remove one
  remote off           Stop accepting connections
  token server:VARIABLE  Save an MCP secret on a Mac with no screen`;

const label = nightly ? 'com.yokai.nightly.service' : 'com.yokai.service';
const agentFile = path.join(homedir(), 'Library', 'LaunchAgents', `${label}.plist`);
const xml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

type Reply = {
  status?: RemoteAccessStatus; code?: PairingCode; ask?: string; paired?: boolean; endpoint?: string; saved?: boolean; error?: string;
};

/** One connection to the service: send requests, read replies in order. */
async function connect() {
  const socket = net.connect(controlSocket(profileFolder()));
  await new Promise<void>((resolve, reject) => {
    socket.once('error', () => reject(new Error(`${appName} isn’t running in the background. Run: ${command} install\nWith the desktop app open, use Settings → Devices.`)));
    socket.once('connect', resolve);
  });
  socket.on('error', () => {});
  const replies: Reply[] = [];
  let wake = () => {};
  let closed = false;
  readLines(socket, (value) => { replies.push(value as Reply); wake(); });
  socket.on('close', () => { closed = true; wake(); });
  return {
    send: (message: ControlRequest | { allow: boolean } | { token: string }) => writeLine(socket, message),
    async next(): Promise<Reply> {
      while (!replies.length) {
        if (closed) throw new Error('Yokai stopped answering.');
        await new Promise<void>((resolve) => { wake = resolve; });
      }
      const reply = replies.shift()!;
      if (reply.error) throw new Error(reply.error);
      return reply;
    },
    close: () => socket.end(),
  };
}

async function request(message: ControlRequest) {
  const service = await connect();
  service.send(message);
  const { status } = await service.next();
  service.close();
  return status!;
}

/** No unless the answer is yes, and no when there is nobody to answer. */
function confirm(question: string) {
  const input = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise<boolean>((resolve) => {
    input.on('close', () => resolve(false));
    input.question(`${question} [y/N] `, (answer) => { resolve(/^y(es)?$/i.test(answer.trim())); input.close(); });
  });
}

/** Reads a line without showing it, so a token stays out of the screen and its scrollback. */
function secret(question: string) {
  process.stdout.write(question);
  const unseen = new Writable({ write: (_chunk, _encoding, done) => done() });
  const input = createInterface({ input: process.stdin, output: unseen, terminal: true });
  return new Promise<string>((resolve) => {
    input.on('close', () => { process.stdout.write('\n'); resolve(''); });
    input.question('', (answer) => { resolve(answer.trim()); input.close(); });
  });
}

async function saveToken(id: string) {
  const service = await connect();
  service.send({ op: 'token', id });
  const { endpoint } = await service.next();
  service.send({ token: await secret(`Token for ${id}, sent only to ${endpoint}\nPaste it and press Return: `) });
  const { saved } = await service.next();
  service.close();
  console.log(saved ? 'Saved in macOS Keychain.' : 'Nothing changed.');
}

const day = (at: number) => new Date(at).toLocaleDateString('en-CA');

function listDevices({ devices }: RemoteAccessStatus) {
  if (!devices.length) return console.log('No paired devices.');
  devices.forEach((device, index) => console.log(`${index + 1}  ${device.name}   paired ${day(device.approvedAt)}   used ${day(device.lastUsedAt)}`));
}

async function pair() {
  let status = await request({ op: 'status' });
  if (!status.enabled || !status.address) {
    if (!status.enabled && !await confirm('Turn on remote access? Devices on this network can reach the pairing page.')) return;
    status = await request({ op: 'enable' });
  }
  if (!status.address) throw new Error(status.error ?? 'Yokai could not open remote access.');
  console.log(`Remote access is on: ${status.address}\n`);
  const service = await connect();
  service.send({ op: 'pair' });
  const { code } = await service.next();
  console.log(renderUnicodeCompact(code!.url, { border: 2 }));
  console.log(`\n${code!.url}\n\nScan with your phone’s camera. The code works once, for 5 minutes.`);
  console.log('The first time, your phone warns about the connection. Continue to the site.');
  console.log(`\nOr, in Yokai on another Mac, open Settings → Devices → Add machine and paste:\n${code!.machineLink}`);
  const expired = setTimeout(() => { console.log(`This code no longer works. Run ${command} pair again.`); process.exit(1); }, code!.expiresAt - Date.now());
  const { ask } = await service.next();
  clearTimeout(expired);
  service.send({ allow: await confirm(`"${ask}" wants to pair. Allow it?`) });
  const { paired } = await service.next();
  service.close();
  console.log(paired ? `Paired. See it with: ${command} devices` : 'Not paired.');
}

/** Pairing for the Mac that is setting this one up over SSH: one line of JSON at each turn, and `allow` to agree. */
async function pairForSetup() {
  // The service was only just started.
  let status: RemoteAccessStatus | undefined;
  for (let attempt = 0; !status; attempt++) {
    status = await request({ op: 'status' }).catch(async (error: unknown) => {
      if (attempt >= 60) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500));
      return undefined;
    });
  }
  if (!status.enabled || !status.address) status = await request({ op: 'enable' });
  if (!status.address) throw new Error(status.error ?? 'Yokai could not open remote access.');
  const service = await connect();
  service.send({ op: 'pair' });
  const { code } = await service.next();
  console.log(JSON.stringify({ link: code!.machineLink }));
  const { ask } = await service.next();
  console.log(JSON.stringify({ ask }));
  const answer = await new Promise<string>((resolve) => {
    const input = createInterface({ input: process.stdin });
    input.once('line', (line) => { resolve(line); input.close(); });
    input.once('close', () => resolve(''));
  });
  service.send({ allow: answer === 'allow' });
  const { paired } = await service.next();
  service.close();
  console.log(JSON.stringify({ paired: Boolean(paired) }));
}

const launchctl = (...args: string[]) => execFileSync('/bin/launchctl', args, { stdio: 'pipe' });
const domain = () => `gui/${process.getuid!()}`;

function stopService() {
  try { launchctl('bootout', `${domain()}/${label}`); } catch { /* It was not loaded. */ }
}

function install() {
  const profile = profileFolder();
  // Yokai's own program, run as Node, so that the service is the same one the desktop app starts.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const electron = packaged ? process.execPath : require('electron') as unknown as string;
  const script = path.join(__dirname, '../service/headless.js');
  const log = path.join(profile, 'logs', 'service-output.log');
  mkdirSync(path.dirname(log), { recursive: true });
  mkdirSync(path.dirname(agentFile), { recursive: true });
  // launchd gives a bare PATH; the agents are found on this shell's.
  const variables = { ELECTRON_RUN_AS_NODE: '1', PATH: process.env.PATH ?? '/usr/bin:/bin' };
  writeFileSync(agentFile, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${label}</string>
  <key>ProgramArguments</key><array>${['/usr/bin/caffeinate', '-is', electron, script].map((part) => `<string>${xml(part)}</string>`).join('')}</array>
  <key>EnvironmentVariables</key><dict>${Object.entries(variables).map(([key, value]) => `<key>${key}</key><string>${xml(value)}</string>`).join('')}</dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>StandardOutPath</key><string>${xml(log)}</string>
  <key>StandardErrorPath</key><string>${xml(log)}</string>
</dict></plist>
`, { mode: 0o600 });
  stopService();
  launchctl('bootstrap', domain(), agentFile);
  console.log(`${appName} now runs in the background while you are logged in. Pair a phone with: ${command} pair`);
}

async function main([action, argument, index]: string[]) {
  switch (action) {
    case 'install': return install();
    case 'uninstall':
      stopService();
      rmSync(agentFile, { force: true });
      return console.log(`${appName} no longer runs in the background. Threads and paired devices are kept.`);
    case 'status': {
      const status = await request({ op: 'status' });
      console.log(`${appName} is running.`);
      console.log(!status.enabled ? 'Remote access is off.' : status.address ? `Remote access is on: ${status.address}` : status.error);
      return console.log(`Paired devices: ${status.devices.length}`);
    }
    case 'pair': return argument === '--json' ? pairForSetup() : pair();
    case 'token':
      if (!argument) throw new Error(usage);
      return saveToken(argument);
    case 'devices': {
      const status = await request({ op: 'status' });
      if (!argument) return listDevices(status);
      const device = argument === 'remove' ? status.devices[Number(index) - 1] : undefined;
      if (!device) throw new Error(usage);
      await request({ op: 'remove', id: device.id });
      return console.log(`Removed ${device.name}.`);
    }
    case 'remote':
      if (argument !== 'off') throw new Error(usage);
      await request({ op: 'disable' });
      return console.log('Remote access is off. Paired devices are kept.');
    default:
      console.log(usage);
  }
}

main(process.argv.slice(2)).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Yokai could not do that.');
  process.exitCode = 1;
// An answered question leaves the input open, which would keep the command running.
}).finally(() => process.stdin.destroy());
