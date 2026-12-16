import type { Actions, AgentSnapshot, Json, Project, TerminalOutput, Workbench } from '@yokai/workbench-contract';

export interface RequestOptions {
  signal?: AbortSignal;
}

/** Shared feature-facing operations. The transport is chosen at startup. */
export interface WorkbenchClient {
  mode: 'desktop' | 'preview';
  settings: {
    get(): Promise<Actions['getSettings']['result']>;
    pickExecutable(args: Actions['pickAgentExecutable']['args']): Promise<Actions['pickAgentExecutable']['result']>;
    resetExecutable(args: Actions['resetAgentExecutable']['args']): Promise<Actions['resetAgentExecutable']['result']>;
    setExternalEnabled(args: Actions['setExternalProviderEnabled']['args']): Promise<Actions['setExternalProviderEnabled']['result']>;
    saveLocal(args: Actions['saveLocalProvider']['args']): Promise<Actions['saveLocalProvider']['result']>;
    getSetup(): Promise<Actions['getSetup']['result']>;
    installSetupStep(args: Actions['installSetupStep']['args']): Promise<Actions['installSetupStep']['result']>;
    cancelSetupInstall(): Promise<Actions['cancelSetupInstall']['result']>;
    copySetupCommand(args: Actions['copySetupCommand']['args']): Promise<null>;
    openSetupGuide(args: Actions['openSetupGuide']['args']): Promise<null>;
  };
  projects: {
    list(): Promise<Project[]>;
    pickFolders(args: Actions['pickProjectFolders']['args']): Promise<Actions['pickProjectFolders']['result']>;
    add(args: Actions['addProject']['args']): Promise<Project>;
    remove(id: string): Promise<null>;
    listSkills(projectId: string, options?: RequestOptions): Promise<Actions['listProjectSkills']['result']>;
    readSkill(args: Omit<Actions['readProjectSkill']['args'], 'requestId'>, options?: RequestOptions): Promise<string>;
  };
  terminals: {
    open(args: Actions['openTerminal']['args']): Promise<Actions['openTerminal']['result']>;
    write(args: Actions['writeTerminal']['args']): Promise<null>;
    resize(args: Actions['resizeTerminal']['args']): Promise<null>;
    close(args: Actions['closeTerminal']['args']): Promise<Actions['closeTerminal']['result']>;
    subscribe(listener: (event: TerminalOutput) => void): () => void;
  };
  agents: {
    getSnapshot(): Promise<AgentSnapshot>;
    copyReplyCode(code: string): Promise<void | null>;
    openReplyLink(url: string): Promise<void | null>;
    readActivityFile(args: Omit<Actions['readActivityFile']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['readActivityFile']['result']>;
    readTurnImage(args: Omit<Actions['readTurnImage']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['readTurnImage']['result']>;
    setActivityDiffContext(args: Actions['setActivityDiffContext']['args']): Promise<null>;
    setActivityDiffPosition(args: Actions['setActivityDiffPosition']['args']): Promise<null>;
    setActivityDisclosure(args: Actions['setActivityDisclosure']['args']): Promise<null>;
    listWorkspaceDirectory(args: Omit<Actions['listWorkspaceDirectory']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['listWorkspaceDirectory']['result']>;
    readWorkspaceFile(args: Omit<Actions['readWorkspaceFile']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['readWorkspaceFile']['result']>;
    readWorkspaceChanges(args: Omit<Actions['readWorkspaceChanges']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['readWorkspaceChanges']['result']>;
    searchWorkspaceFiles(args: Omit<Actions['searchWorkspaceFiles']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['searchWorkspaceFiles']['result']>;
    setWorkspaceFilesState(args: Actions['setWorkspaceFilesState']['args']): Promise<null>;
    searchConversations(query: string): Promise<Actions['searchConversations']['result']>;
    cachedModels(projectId?: string): Promise<Actions['cachedAgentModels']['result']>;
    listCommands(args: Omit<Actions['listAgentCommands']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['listAgentCommands']['result']>;
    listAgentModels(provider: Actions['listAgentModels']['args']['provider'], projectId?: string, options?: RequestOptions): Promise<Actions['listAgentModels']['result']>;
    previewModel(args: Omit<Actions['previewAgentModel']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['previewAgentModel']['result']>;
    subscribe(listener: (snapshot: AgentSnapshot) => void): () => void;
    create(args: Actions['createAgentSession']['args']): Promise<string | null>;
    fork(args: Omit<Actions['forkAgentSession']['args'], 'requestId'>, options?: RequestOptions): Promise<string>;
    resume(args: Actions['resumeAgentSession']['args']): Promise<null>;
    send(args: Actions['sendAgentPrompt']['args']): Promise<null>;
    setAccess(args: Actions['setAgentAccess']['args']): Promise<Actions['setAgentAccess']['result']>;
    setModel(args: Actions['setAgentModel']['args']): Promise<Actions['setAgentModel']['result']>;
    switchAgent(args: Actions['switchAgent']['args']): Promise<null>;
    stopWork(args: Actions['stopAgentWork']['args']): Promise<null>;
    steer(args: Actions['steerAgentTurn']['args']): Promise<null>;
    stop(args: Actions['stopAgentTurn']['args']): Promise<null>;
    answer(args: Actions['answerAgentApproval']['args']): Promise<null>;
    answerQuestion(args: Actions['answerAgentQuestion']['args']): Promise<null>;
    delete(args: Actions['deleteAgentSession']['args']): Promise<null>;
  };
  workbench: {
    getSnapshot(options?: RequestOptions): Promise<Workbench>;
    subscribe(listener: (snapshot: Workbench) => void): () => void;
  };
  extensions: {
    addFolder(): Promise<null>;
    addExample(): Promise<null>;
    updateCredential(args: Actions['updateExtensionCredential']['args']): Promise<Actions['updateExtensionCredential']['result']>;
    setEnabled(args: Actions['setEnabled']['args']): Promise<null>;
  };
  views: { get(id: string, options?: RequestOptions): Promise<Actions['view']['result']> };
  commands: { run(id: string, options?: RequestOptions): Promise<Actions['command']['result']> };
  tools: { run(args: { id: string; input: Json }, options?: RequestOptions): Promise<Json> };
}
