/** Yokai's own tokens, such as for a paired Mac or an MCP server, in the macOS Keychain. */
export interface CredentialStore {
  read(account: string, signal: AbortSignal): Promise<string | null>;
  save(account: string, token: string): Promise<void>;
  remove(account: string): Promise<void>;
}

export function macKeychain(profileKey: string, kind: string): CredentialStore {
  async function entry(account: string) {
    if (process.platform !== 'darwin') throw new Error('macOS Keychain is unavailable.');
    const { AsyncEntry } = await import('@napi-rs/keyring');
    return new AsyncEntry(`Yokai ${kind} (${profileKey})`, account);
  }
  return {
    async read(account, signal) { return (await entry(account)).getPassword(signal); },
    async save(account, token) { await (await entry(account)).setPassword(token); },
    async remove(account) { await (await entry(account)).deleteCredential(); },
  };
}
