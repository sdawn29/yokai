import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { YokaiError } from '@yokai/workbench-contract';
import type { CredentialScope } from '../extension/credential-broker';

const execute = promisify(execFile);
const script = `on run argv
  set extensionId to item 1 of argv
  set endpoint to item 2 of argv
  set contributionId to item 3 of argv
  try
    set answer to display dialog ("Allow " & extensionId & " to use this bearer token in " & contributionId & " for read requests to:" & return & return & endpoint) with title "Yokai Extension Credential" default answer "" buttons {"Cancel", "Save Token"} default button "Save Token" cancel button "Cancel" with hidden answer
    return "token:" & text returned of answer
  on error number -128
    return "cancelled"
  end try
end run`;

export async function promptForCredential(scope: CredentialScope, signal: AbortSignal) {
  try {
    const { stdout } = await execute('/usr/bin/osascript', ['-e', script, '--', scope.extensionId, scope.endpoint, 'command' in scope ? scope.command : scope.tool], {
      signal, timeout: 120_000, maxBuffer: 8192, encoding: 'utf8', env: {},
    });
    const result = stdout.replace(/\r?\n$/, '');
    if (result === 'cancelled') return null;
    if (result.startsWith('token:')) return result.slice(6);
  } catch {
    if (signal.aborted) throw new YokaiError('CANCELLED', 'Credential entry cancelled.');
  }
  throw new YokaiError('INTERNAL', 'Could not collect the token through the macOS prompt.');
}
