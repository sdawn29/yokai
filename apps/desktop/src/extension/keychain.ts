import type { CredentialStore } from './credential-broker';

export function macKeychain(profileKey: string, kind = 'extension credentials'): CredentialStore {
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
