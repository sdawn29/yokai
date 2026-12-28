import { useState } from 'react';
import { Button, FolderIcon, Notice, ConfirmDialog } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';
import { useRevokeFolder, useTrustedFolders } from '../data/app-queries';
import { SettingEmpty, SettingRows, SettingSection } from './rows';

export function TrustedFolders() {
  const folders = useTrustedFolders(true);
  const revoke = useRevokeFolder();
  const [asked, setAsked] = useState<string>();

  return <SettingSection label="Trusted folders" id="settings-trusted"
    note="A trusted folder’s hooks, MCP servers and permission rules can run. You are asked before one is added.">
    {folders.data?.length ? <SettingRows rows={folders.data.map((folder) => ({
      id: folder, label: folder, icon: <FolderIcon size={16} />,
      control: <Button variant="danger" aria-label={'Revoke ' + folder} onClick={() => setAsked(folder)}>Revoke</Button>,
    }))} /> : <SettingEmpty>{workbenchClient.mode === 'preview' ? 'Available in Yokai desktop.'
      : folders.error?.message ?? 'No folder is trusted yet'}</SettingEmpty>}
    {revoke.error && <Notice>{revoke.error.message}</Notice>}
    <ConfirmDialog title="Revoke trust?" open={Boolean(asked)} confirm="Revoke" onCancel={() => setAsked(undefined)}
      onConfirm={() => { if (asked) revoke.mutate(asked); setAsked(undefined); }}
      description={<>Agents will ask again before running in {asked}. Turns running there now are stopped.</>} />
  </SettingSection>;
}
