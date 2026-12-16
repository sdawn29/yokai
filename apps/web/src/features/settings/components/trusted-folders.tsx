import { useState } from 'react';
import { Button, Modal, PageGroup } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';
import { useRevokeFolder, useTrustedFolders } from '../data/app-queries';
import { SettingRows } from './rows';

export function TrustedFolders() {
  const folders = useTrustedFolders(true);
  const revoke = useRevokeFolder();
  const [asked, setAsked] = useState<string>();

  return <PageGroup label="Trusted folders" id="settings-trusted">
    <p className="text-xs text-subtle">Trust lets a folder’s hooks, MCP servers and permission rules run. You are asked before a folder is added.</p>
    {folders.data?.length ? <SettingRows rows={folders.data.map((folder) => ({
      id: folder, label: folder,
      control: <Button variant="secondary" aria-label={'Revoke ' + folder} onClick={() => setAsked(folder)}>Revoke</Button>,
    }))} /> : <p className="text-ui text-muted">{workbenchClient.mode === 'preview' ? 'Available in Yokai desktop.'
      : folders.error?.message ?? 'No folder is trusted yet.'}</p>}
    {revoke.error && <p role="alert" className="text-ui text-danger">{revoke.error.message}</p>}
    <Modal title="Revoke trust?" open={Boolean(asked)} initialFocus="#revoke-cancel" onOpenChange={(next) => { if (!next) setAsked(undefined); }}>
      <p className="mt-3 text-ui text-muted wrap-anywhere">
        Agents will ask again before running in {asked}. Turns running there now are stopped.
      </p>
      <div className="mt-4 flex justify-end gap-2">
        <Button id="revoke-cancel" variant="secondary" onClick={() => setAsked(undefined)}>Cancel</Button>
        <Button variant="danger" onClick={() => { if (asked) revoke.mutate(asked); setAsked(undefined); }}>Revoke</Button>
      </div>
    </Modal>
  </PageGroup>;
}
