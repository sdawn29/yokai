import type { Actions, AgentView, AgentUpdate, Json, Preferences, PreferencesPatch, Project, TerminalOutput, Workbench } from '@yokai/workbench-contract';

export interface RequestOptions {
  signal?: AbortSignal;
}

/** Shared feature-facing operations. The transport is chosen at startup. */
export type ViewOptions = RequestOptions & { scope?: Actions['view']['args']['scope'] };

export interface WorkbenchClient {
  mode: 'desktop' | 'preview';
  /** The app's own preferences, data and helpers. */
  app: {
    preferences(): Promise<Preferences>;
    setPreferences(patch: PreferencesPatch): Promise<Preferences>;
    resetPreferences(): Promise<Actions['resetPreferences']['result']>;
    trustedFolders(): Promise<string[]>;
    revokeTrustedFolder(folder: string): Promise<string[]>;
    info(): Promise<Actions['getAppInfo']['result']>;
    showFolder(target: Actions['showFolder']['args']['target']): Promise<null>;
    exportThreads(): Promise<Actions['exportThreads']['result']>;
    deleteAllThreads(): Promise<Actions['deleteAllThreads']['result']>;
    copyDiagnostics(): Promise<null>;
    testNotification(): Promise<null>;
    openInEditor(args: Actions['openInEditor']['args']): Promise<null>;
    listEditors(): Promise<Actions['listEditors']['result']>;
  };
  /** Phones and browsers that connect to this computer. */
  remote: {
    status(): Promise<Actions['getRemoteAccess']['result']>;
    setEnabled(enabled: boolean): Promise<Actions['setRemoteAccess']['result']>;
    startPairing(): Promise<Actions['startPairing']['result']>;
    cancelPairing(): Promise<null>;
    removeDevice(id: string): Promise<Actions['removeDevice']['result']>;
    machines(): Promise<Actions['listMachines']['result']>;
    pairMachine(args: Actions['pairMachine']['args']): Promise<Actions['pairMachine']['result']>;
    cancelMachinePairing(): Promise<Actions['cancelMachinePairing']['result']>;
    setUpMachine(args: Actions['setUpMachine']['args']): Promise<Actions['setUpMachine']['result']>;
    cancelMachineSetup(): Promise<Actions['cancelMachineSetup']['result']>;
    removeMachine(id: string): Promise<Actions['removeMachine']['result']>;
    machineProject(args: Actions['machineProject']['args']): Promise<Actions['machineProject']['result']>;
    cloneToMachine(args: Actions['cloneToMachine']['args']): Promise<Actions['cloneToMachine']['result']>;
  };
  settings: {
    get(): Promise<Actions['getSettings']['result']>;
    pickExecutable(args: Actions['pickAgentExecutable']['args']): Promise<Actions['pickAgentExecutable']['result']>;
    resetExecutable(args: Actions['resetAgentExecutable']['args']): Promise<Actions['resetAgentExecutable']['result']>;
    setExternalEnabled(args: Actions['setExternalProviderEnabled']['args']): Promise<Actions['setExternalProviderEnabled']['result']>;
    saveLocal(args: Actions['saveLocalProvider']['args']): Promise<Actions['saveLocalProvider']['result']>;
    getSetup(): Promise<Actions['getSetup']['result']>;
    installProvider(args: Actions['installProvider']['args']): Promise<Actions['installProvider']['result']>;
    signInProvider(args: Actions['signInProvider']['args']): Promise<Actions['signInProvider']['result']>;
    installModel(): Promise<Actions['installModel']['result']>;
    updateProviders(args: Actions['updateProviders']['args']): Promise<Actions['updateProviders']['result']>;
    cancelSetup(): Promise<Actions['cancelSetup']['result']>;
    checkProviderUpdates(): Promise<Actions['checkProviderUpdates']['result']>;
    getProviderUpdates(): Promise<Actions['getProviderUpdates']['result']>;
    copyInstallCommand(args: Actions['copyInstallCommand']['args']): Promise<Actions['copyInstallCommand']['result']>;
    openDownloadPage(args: Actions['openDownloadPage']['args']): Promise<Actions['openDownloadPage']['result']>;
  };
  projects: {
    list(): Promise<Project[]>;
    pickFolders(args: Actions['pickProjectFolders']['args']): Promise<Actions['pickProjectFolders']['result']>;
    add(args: Actions['addProject']['args']): Promise<Project>;
    update(args: Actions['updateProject']['args']): Promise<Project>;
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
    getSnapshot(): Promise<AgentView>;
    copyReplyCode(code: string): Promise<void | null>;
    openReplyLink(url: string): Promise<void | null>;
    readActivityFile(args: Omit<Actions['readActivityFile']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['readActivityFile']['result']>;
    readTurnDetails(args: Omit<Actions['readTurnDetails']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['readTurnDetails']['result']>;
    readReplyImage(args: Omit<Actions['readReplyImage']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['readReplyImage']['result']>;
    fetchReplyImage(args: Omit<Actions['fetchReplyImage']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['fetchReplyImage']['result']>;
    readTurnVisual(args: Omit<Actions['readTurnVisual']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['readTurnVisual']['result']>;
    readTurnImage(args: Omit<Actions['readTurnImage']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['readTurnImage']['result']>;
    setActivityDiffContext(args: Actions['setActivityDiffContext']['args']): Promise<null>;
    setActivityDiffPosition(args: Actions['setActivityDiffPosition']['args']): Promise<null>;
    setActivityDisclosure(args: Actions['setActivityDisclosure']['args']): Promise<null>;
    listWorkspaceDirectory(args: Omit<Actions['listWorkspaceDirectory']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['listWorkspaceDirectory']['result']>;
    readWorkspaceFile(args: Omit<Actions['readWorkspaceFile']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['readWorkspaceFile']['result']>;
    readWorkspaceChanges(args: Omit<Actions['readWorkspaceChanges']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['readWorkspaceChanges']['result']>;
    readRepositories(args: Omit<Actions['readRepositories']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['readRepositories']['result']>;
    readBranches(args: Omit<Actions['readGitBranches']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['readGitBranches']['result']>;
    readHistory(args: Omit<Actions['readGitHistory']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['readGitHistory']['result']>;
    readCommit(args: Omit<Actions['readGitCommit']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['readGitCommit']['result']>;
    runGit(args: Omit<Actions['runGitAction']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['runGitAction']['result']>;
    readWorktree(sessionId: string, options?: RequestOptions): Promise<Actions['readThreadWorktree']['result']>;
    removeWorktree(sessionId: string, options?: RequestOptions): Promise<null>;
    restoreWorktree(sessionId: string, options?: RequestOptions): Promise<null>;
    writeCommitMessage(args: Omit<Actions['writeCommitMessage']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['writeCommitMessage']['result']>;
    searchWorkspaceFiles(args: Omit<Actions['searchWorkspaceFiles']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['searchWorkspaceFiles']['result']>;
    setWorkspaceFilesState(args: Actions['setWorkspaceFilesState']['args']): Promise<null>;
    searchConversations(query: string): Promise<Actions['searchConversations']['result']>;
    cachedModels(projectId?: string): Promise<Actions['cachedAgentModels']['result']>;
    listCommands(args: Omit<Actions['listAgentCommands']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['listAgentCommands']['result']>;
    listAgentModels(provider: Actions['listAgentModels']['args']['provider'], projectId?: string, options?: RequestOptions, machineId?: string): Promise<Actions['listAgentModels']['result']>;
    previewModel(args: Omit<Actions['previewAgentModel']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['previewAgentModel']['result']>;
    subscribe(listener: (update: AgentUpdate) => void): () => void;
    create(args: Actions['createAgentSession']['args']): Promise<string | null>;
    fork(args: Omit<Actions['forkAgentSession']['args'], 'requestId'>, options?: RequestOptions): Promise<string>;
    resume(args: Actions['resumeAgentSession']['args']): Promise<null>;
    previewMove(sessionId: string): Promise<Actions['previewThreadMove']['result']>;
    move(args: Actions['moveThread']['args']): Promise<Actions['moveThread']['result']>;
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
    update(args: Actions['updateAgentSession']['args']): Promise<null>;
    queue(args: Actions['queueAgentPrompt']['args']): Promise<null>;
  };
  workbench: {
    getSnapshot(options?: RequestOptions): Promise<Workbench>;
    subscribe(listener: (snapshot: Workbench) => void): () => void;
  };
  extensions: {
    addFolder(): Promise<null>;
    addExample(): Promise<null>;
    library(): Promise<Actions['extensionLibrary']['result']>;
    install(args: Actions['installExtension']['args']): Promise<null>;
    removeFolder(args: Actions['removeExtensionFolder']['args']): Promise<Actions['removeExtensionFolder']['result']>;
    updateCredential(args: Actions['updateExtensionCredential']['args']): Promise<Actions['updateExtensionCredential']['result']>;
    setEnabled(args: Actions['setEnabled']['args']): Promise<null>;
    remove(args: Actions['removeExtension']['args']): Promise<Actions['removeExtension']['result']>;
  };
  views: {
    get(id: string, options?: ViewOptions): Promise<Actions['view']['result']>;
    act(id: string, request: Actions['viewAction']['args']['request'], options?: ViewOptions): Promise<Actions['viewAction']['result']>;
    /** Called when an extension says a view changed. */
    subscribe(listener: (viewId: string) => void): () => void;
  };
  commands: { run(id: string, options?: RequestOptions): Promise<Actions['command']['result']> };
  tools: { run(args: { id: string; input: Json }, options?: RequestOptions): Promise<Json> };
}
