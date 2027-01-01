import type { Actions, AgentView, AgentUpdate, DevServerState, Preferences, PreferencesPatch, Project, TerminalOutput } from '@yokai/workbench-contract';

export interface RequestOptions {
  signal?: AbortSignal;
}

export type PullRequestOptions = RequestOptions & Pick<Actions['readPullRequests']['args'], 'scope'>;

/** Shared feature-facing operations. The transport is chosen at startup. */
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
    /** What is not committed in it, and whether its dev server stopped by itself. */
    readOpenWork(projectId: string, options?: RequestOptions): Promise<Actions['readOpenWork']['result']>;
    listSkills(projectId: string, options?: RequestOptions): Promise<Actions['listProjectSkills']['result']>;
    readSkill(args: Omit<Actions['readProjectSkill']['args'], 'requestId'>, options?: RequestOptions): Promise<string>;
  };
  terminals: {
    open(args: Actions['openTerminal']['args']): Promise<Actions['openTerminal']['result']>;
    write(args: Actions['writeTerminal']['args']): Promise<null>;
    resize(args: Actions['resizeTerminal']['args']): Promise<null>;
    clear(args: Actions['clearTerminal']['args']): Promise<null>;
    close(args: Actions['closeTerminal']['args']): Promise<Actions['closeTerminal']['result']>;
    subscribe(listener: (event: TerminalOutput) => void): () => void;
  };
  devServer: {
    read(sessionId: string): Promise<DevServerState>;
    readOutput(sessionId: string): Promise<string>;
    start(sessionId: string): Promise<null>;
    stop(sessionId: string): Promise<null>;
    subscribe(listener: () => void): () => void;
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
    readGitSetup(options?: RequestOptions): Promise<Actions['readGitSetup']['result']>;
    readGitAccounts(options?: RequestOptions): Promise<Actions['readGitAccounts']['result']>;
    fetchInBackground(sessionId: string, options?: RequestOptions): Promise<boolean>;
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
    /** Only one with a worktree can be cancelled, as nothing else takes long. */
    create(args: Omit<Actions['createAgentSession']['args'], 'requestId'>, options?: RequestOptions): Promise<string | null>;
    fork(args: Omit<Actions['forkAgentSession']['args'], 'requestId'>, options?: RequestOptions): Promise<string>;
    resume(args: Actions['resumeAgentSession']['args']): Promise<null>;
    previewMove(sessionId: string): Promise<Actions['previewThreadMove']['result']>;
    move(args: Actions['moveThread']['args']): Promise<Actions['moveThread']['result']>;
    /** Only one that includes the conversation can be cancelled, as nothing else takes long. */
    send(args: Omit<Actions['sendAgentPrompt']['args'], 'requestId'>, options?: RequestOptions): Promise<null>;
    setAccess(args: Actions['setAgentAccess']['args']): Promise<Actions['setAgentAccess']['result']>;
    setModel(args: Actions['setAgentModel']['args']): Promise<Actions['setAgentModel']['result']>;
    switchAgent(args: Actions['switchAgent']['args']): Promise<null>;
    previewUndo(args: Omit<Actions['previewUndo']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['previewUndo']['result']>;
    undo(args: Omit<Actions['undoTurns']['args'], 'requestId'>, options?: RequestOptions): Promise<null>;
    redo(sessionId: string, options?: RequestOptions): Promise<null>;
    stopWork(args: Actions['stopAgentWork']['args']): Promise<null>;
    steer(args: Actions['steerAgentTurn']['args']): Promise<null>;
    stop(args: Actions['stopAgentTurn']['args']): Promise<null>;
    answer(args: Actions['answerAgentApproval']['args']): Promise<null>;
    answerQuestion(args: Actions['answerAgentQuestion']['args']): Promise<null>;
    delete(args: Actions['deleteAgentSession']['args']): Promise<null>;
    update(args: Actions['updateAgentSession']['args']): Promise<null>;
    queue(args: Actions['queueAgentPrompt']['args']): Promise<null>;
  };
  mcp(args: Actions['mcp']['args']): Promise<Actions['mcp']['result']>;
  /** The Pull requests tab of a project or thread. */
  pullRequests: {
    read(options?: PullRequestOptions): Promise<Actions['readPullRequests']['result']>;
    act(request: Actions['runPullRequestAction']['args']['request'], options?: PullRequestOptions): Promise<Actions['runPullRequestAction']['result']>;
    /** What an address in a thread leads to, when it is a request of the thread's own project. */
    describe(args: Omit<Actions['readPullRequestLink']['args'], 'requestId'>, options?: RequestOptions): Promise<Actions['readPullRequestLink']['result']>;
    /** Turns the tab to a request. False when the tab cannot show it. */
    show(args: Omit<Actions['showPullRequest']['args'], 'requestId'>): Promise<boolean>;
    /** The person's own requests in a project whose checks failed. */
    readFailed(projectId: string, options?: RequestOptions): Promise<Actions['readFailedRequests']['result']>;
    /** Called when what the tab shows changed, in some project. */
    subscribe(listener: () => void): () => void;
  };
}
