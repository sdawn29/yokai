import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { devServerTab, isBrowserTab, isFilesTab, isTerminalTab, openPaneTabs, workspaceBrowserTabs, workspaceFilesTabs, workspaceTerminalTabs } from '@yokai/workbench-contract';
import type { AgentProvider, AgentSessionView, WorkspaceFilesState, WorkspacePaneTab, WorkspaceScope, WorkspaceTerminalTab } from '@yokai/workbench-contract';
import { Button, CheckIcon, ChevronDownIcon, Modal, StatusLabel, TerminalIcon, Disclosure, Notice, ConfirmDialog } from '@yokai/ui';
import { useLayout } from '../../app/layout-state';
import { PageLoading, PageUnavailable } from '../../app/page-state';
import { WorkspaceFrame } from '../../app/workspace-frame';
import { inputLimits, paths } from '../../config/constants';
import { pageClient, workbenchClient, onPhone, usePhone } from '../../platform/client';
import { useProjects } from '../projects';
import { useShortcut } from '../shortcuts';
import { focusTerminal, forgetShell } from '../terminal';
import { focusAddress, readPages, setPage, usePages } from './components/browser';
import { isWaiting } from './components/live-status';
import { AgentConversation } from './components/agent-conversation';
import { ThreadActions } from './components/thread-actions';
import { AgentReply, UserMessage } from './components/conversation-bubbles';
import { MarkdownReply } from './components/markdown/markdown-reply';
import { NewThread } from './components/new-thread';
import { SessionComposer } from './components/session-composer';
import { SessionNavigation } from './components/session-navigation';
import { ProjectOverview } from './components/project-overview';
import { useUpdateAgentSession } from './data/agent-mutations';
import { useAgentSnapshot } from './data/agent-queries';
import { HomeUtility } from './components/home-utility';
import { ProjectActions } from './components/project-actions';
import { SummaryButton, SummaryPanel } from './components/summary-panel';
import type { SummaryStart } from './components/summary-panel';
import type { ActivityFileRequest } from './components/activity-file-preview';
import { useSessionPreview } from './preview-state';
import { sampleSessionSchema, sampleSessions } from './session-preview';
import type { HomeSessionId, SampleSessionId } from './session-preview';
import { reducedMotion } from '../../app/motion';
import { useLeaving } from '../../app/use-leaving';

function Conversation({ sessionId }: { sessionId: SampleSessionId }) {
  const session = sampleSessions[sessionId];
  const draft = useSessionPreview((state) => state.drafts[sessionId] ?? '');
  const messages = useSessionPreview((state) => state.messages[sessionId]);
  const write = useSessionPreview((state) => state.setDraft);
  const send = useSessionPreview((state) => state.addMessage);
  const log = useRef<HTMLDivElement>(null);
  const messageCount = messages?.length ?? 0;
  const [initialCount] = useState(messageCount);
  const canSend = Boolean(draft.trim());

  useEffect(() => {
    const element = log.current;
    if (element) element.scrollTop = messageCount > 0 ? element.scrollHeight : 0;
  }, [messageCount, sessionId]);

  function submit() {
    if (canSend) send(sessionId, draft.trim());
  }

  return <>
    <div ref={log} className="conversation-scroll ui-focus-area flex flex-1 flex-col" role="log" aria-label="Sample conversation" tabIndex={0}>
      <div className="conversation-column flex min-h-40 shrink-0 grow flex-col gap-3 pt-3 pb-6">
        {session.prompt && <>
          <UserMessage>{session.prompt}</UserMessage>
          <AgentReply>
            <article>
              <h2 className="ui-section-title mb-1">{session.heading}</h2>
              <MarkdownReply text={session.response} />
              {sessionId === 'release' && <Disclosure className="ui-surface mt-2 overflow-hidden bg-inset/45" triggerClassName="px-3 py-2"
                summary={<>
                  <span className="grid size-control shrink-0 place-items-center rounded-control bg-inset/45"><TerminalIcon size={16} /></span>
                  <span className="min-w-0"><strong className="block font-medium">Echo</strong><small className="block text-xs text-muted">Hello Yokai</small></span>
                  <span className="ml-auto flex items-center gap-2 text-xs text-muted"><CheckIcon size={16} />Completed</span>
                </>}>
                <pre className="bg-inset/45 p-2 text-xs whitespace-pre-wrap wrap-anywhere">{JSON.stringify({ echo: session.heading })}</pre>
              </Disclosure>}
            </article>
          </AgentReply>
        </>}
        {sessionId === 'new' && !messages?.length && <div className="m-auto text-center">
          <h2 className="ui-page-title">New thread</h2>
          <p className="mt-1 text-ui text-muted">Try the sample composer.</p>
        </div>}
        {messages?.map((message, index) => <UserMessage key={index} fresh={index >= initialCount}>{message}</UserMessage>)}
      </div>
    </div>
    <SessionComposer draft={draft} onDraft={(value) => write(sessionId, value)} onSend={submit}
      limit={inputLimits.sampleMessage} placeholder={sessionId === 'new' ? 'Describe a task' : 'Send a follow-up'}
      facts={[{ id: 'preview', tone: 'info', text: 'Messages stay in this preview.' }]} />
  </>;
}

export function HomePage({ sessionId, projectId, draftAgent }: { sessionId: HomeSessionId; projectId?: string; draftAgent?: AgentProvider }) {
  const phone = usePhone();
  const agents = useAgentSnapshot();
  const projects = useProjects();
  const dataFolder = useMutation({ mutationFn: () => workbenchClient.app.showFolder('data') });
  const project = projects.data?.find(({ id }) => id === projectId);
  const desktop = workbenchClient.mode === 'desktop';
  const parsedSample = sampleSessionSchema.safeParse(sessionId);
  const draft = sessionId === 'new';
  const overview = Boolean(projectId) && !draft;
  const sample = !desktop && !overview && parsedSample.success ? parsedSample.data : undefined;
  const agent = agents.data?.sessions.find(({ id }) => id === sessionId);
  const launch = useRef<{ id: string; top: number } | null>(null);
  const startedHere = useRef<string | undefined>(undefined);
  function rememberComposer(id: string) {
    startedHere.current = id;
    const composer = document.querySelector('.session-composer');
    if (composer) launch.current = { id, top: composer.getBoundingClientRect().top };
  }
  useLayoutEffect(() => {
    const start = launch.current;
    if (!start || draft) return;
    if (start.id !== sessionId) { launch.current = null; return; }
    if (!agent) return;
    launch.current = null;
    if (reducedMotion()) return;
    const composer = document.querySelector('.session-composer');
    if (!composer) return;
    const offset = start.top - composer.getBoundingClientRect().top;
    const easing = getComputedStyle(composer).getPropertyValue('--ease-out');
    composer.animate([{ transform: `translateY(${offset}px)` }, { transform: 'none' }], { duration: 280, easing });
    document.querySelector('.conversation-message')?.animate(
      [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 180, easing });
  }, [agent, draft, sessionId]);
  const sessionProject = projects.data?.find(({ id }) => id === agent?.projectId);
  const title = overview ? project?.name ?? 'Project' : draft ? 'New thread'
    : sample ? sampleSessions[sample].title : agent?.title ?? 'Agent session';
  const grokAvailable = agents.data?.grokAvailable ?? false;
  const cursorAvailable = agents.data?.cursorAvailable ?? false;
  const codexAvailable = agents.data?.codexAvailable ?? false;
  const claudeAvailable = agents.data?.claudeAvailable ?? false;
  const defaultSidebarOpen = useLayout((state) => state.homeRightOpen);
  const defaultUtilityTab = useLayout((state) => state.utilityTab);
  const setDefaultSidebarOpen = useLayout((state) => state.setHomeRightOpen);
  const setDefaultUtilityTab = useLayout((state) => state.setUtilityTab);
  const summaryOpen = useLayout((state) => state.summaryOpen);
  const setSummaryOpen = useLayout((state) => state.setSummaryOpen);
  const unsavedTabs = useLayout((state) => state.utilityTabs);
  const setUnsavedTabs = useLayout((state) => state.setUtilityTabs);
  const [paneError, setPaneError] = useState<{ sessionId: string; message: string }>();
  const [busyTerminal, setBusyTerminal] = useState<{ sessionId: string; slot: WorkspaceTerminalTab }>();
  const [activityFile, setActivityFile] = useState<{ request: ActivityFileRequest; revision: number }>();
  const activityRevision = useRef(0);
  // A reply's View changes, held until another turn starts.
  const [viewedTurn, setViewedTurn] = useState<{ sessionId: string; turnId: string; latestId: string }>();
  const [linkedFile, setLinkedFile] = useState<{ scope: WorkspaceScope; path: string; line?: number }>();
  const onLinkedHandled = useCallback(() => setLinkedFile(undefined), []);
  const onActivityHandled = useCallback((revision: number) => {
    setActivityFile((current) => current?.revision === revision ? undefined : current);
  }, []);
  const workspaceProjectId = overview || draft ? projectId : undefined;
  const workspaceSessionId = !overview && !draft ? agent?.id : undefined;
  const savedPane = workspaceSessionId ? agent?.filesPane : undefined;
  // A thread remembers its pane open for the desktop. On a phone it would cover the thread, so it opens only when asked.
  const [phoneOpen, setPhoneOpen] = useState<string>();
  const sidebarOpen = onPhone() ? phoneOpen === (workspaceSessionId ?? '') : savedPane?.open ?? defaultSidebarOpen;
  const utilityTab = savedPane?.tab ?? defaultUtilityTab;
  const utilityTabs = workspaceSessionId ? openPaneTabs(savedPane) : unsavedTabs;
  const scope = useMemo<WorkspaceScope | undefined>(() => {
    if (workspaceProjectId) return { kind: 'project', projectId: workspaceProjectId };
    return workspaceSessionId ? { kind: 'thread', sessionId: workspaceSessionId } : undefined;
  }, [workspaceProjectId, workspaceSessionId]);
  const remember = useSessionPreview((state) => state.setLastHome);
  useEffect(() => remember(overview ? { project: projectId }
    : { session: sessionId, ...(draft ? { project: projectId, agent: draftAgent } : {}) }), [remember, overview, draft, projectId, sessionId, draftAgent]);

  const setLastThread = useLayout((state) => state.setLastThread);
  const openThread = overview ? undefined : agent?.id;
  useEffect(() => { if (openThread) setLastThread(openThread); }, [openThread, setLastThread]);

  const { mutate: updateThread } = useUpdateAgentSession();
  const keptUnread = useSessionPreview((state) => state.keptUnread);
  const setKeptUnread = useSessionPreview((state) => state.setKeptUnread);
  // Looking at a thread reads it, unless it was just marked unread by hand.
  useEffect(() => {
    if (keptUnread && keptUnread !== openThread) setKeptUnread(undefined);
    else if (openThread && agent?.unread && keptUnread !== openThread) updateThread({ sessionId: openThread, unread: false });
  }, [openThread, agent?.unread, keptUnread, setKeptUnread, updateThread]);

  async function updateUtility(patch: Pick<WorkspaceFilesState, 'open' | 'tab' | 'tabs' | 'width'>) {
    if (onPhone() && patch.open !== undefined) {
      setPhoneOpen(patch.open ? workspaceSessionId ?? '' : undefined);
      patch = { ...patch };
      delete patch.open;
      if (!Object.keys(patch).length) return;
    }
    if (!workspaceSessionId) {
      if (patch.open !== undefined) setDefaultSidebarOpen(patch.open);
      if (patch.tab !== undefined) setDefaultUtilityTab(patch.tab);
      if (patch.tabs !== undefined) setUnsavedTabs(patch.tabs);
      return;
    }
    setPaneError(undefined);
    try {
      await workbenchClient.agents.setWorkspaceFilesState({ sessionId: workspaceSessionId, ...patch });
    } catch (error) {
      setPaneError({ sessionId: workspaceSessionId, message: error instanceof Error ? error.message : 'Could not save the Files pane.' });
    }
  }

  /** A file opens in the Files tab being read, else the first one. */
  function showFilesTab() {
    addTab(isFilesTab(utilityTab) && utilityTabs.includes(utilityTab) ? utilityTab : utilityTabs.find(isFilesTab) ?? 'files');
  }

  function openActivityFile(turnId: string, toolCallId: string, path: string, diffLine?: number) {
    if (!agent) return;
    setActivityFile({
      request: { sessionId: agent.id, turnId, toolCallId, path, ...(diffLine === undefined ? {} : { diffLine }) },
      revision: ++activityRevision.current,
    });
    showFilesTab();
  }

  function openLinkedFile(path: string, line?: number) {
    if (!scope) return;
    setLinkedFile({ scope, path, ...(line !== undefined && { line }) });
    showFilesTab();
  }

  /** A pull request opens in its tab, or in the browser when the tab cannot show it. */
  async function openRequest(url: string) {
    const shown = scope && !agent?.machine && await workbenchClient.pullRequests.show({ scope, url }).catch(() => false);
    if (!shown) return workbenchClient.agents.openReplyLink(url);
    addTab('requests');
  }

  const openFile = useRef(openLinkedFile);
  useLayoutEffect(() => { openFile.current = openLinkedFile; });
  useLayoutEffect(() => {
    if (!desktop || !scope) return;
    useSessionPreview.setState({ fileTarget: { scope, open: path => openFile.current(path) } });
    return () => useSessionPreview.setState({ fileTarget: undefined });
  }, [desktop, scope]);

  /** Runs a command in a terminal tab of its own, so it is never typed into a program already running in one. */
  async function runInTerminal(sessionId: string, command: string) {
    const slot = workspaceTerminalTabs.find((id) => !utilityTabs.includes(id));
    if (!slot) throw new Error('Close a terminal first.');
    await workbenchClient.terminals.open({ sessionId, slot, cols: 80, rows: 24 });
    await workbenchClient.terminals.write({ sessionId, slot, data: `${command.replace(/\n/g, '\r')}\r` });
    focusTerminal(slot);
    addTab(slot);
  }

  /** Opens Changes on what is not committed. */
  async function reviewUncommitted() {
    await openChanges('uncommitted');
  }
  function viewChanges(turnId: string) {
    const latestId = agent?.turns.at(-1)?.id;
    if (!workspaceSessionId || !latestId) return;
    setViewedTurn({ sessionId: workspaceSessionId, turnId, latestId });
    void openChanges('turn');
  }
  async function openChanges(source: 'turn' | 'uncommitted') {
    if (!workspaceSessionId) return;
    setPaneError(undefined);
    // A phone opens its own room, and leaves the desktop's pane as it is.
    if (onPhone()) setPhoneOpen(workspaceSessionId);
    try {
      await workbenchClient.agents.setWorkspaceFilesState({ sessionId: workspaceSessionId, ...(onPhone() ? {} : { open: true }), tab: 'changes',
        tabs: utilityTabs.includes('changes') ? utilityTabs : [...utilityTabs, 'changes'], changes: { source } });
    } catch (error) {
      setPaneError({ sessionId: workspaceSessionId, message: error instanceof Error ? error.message : 'Could not open Changes.' });
    }
  }
  const latestTurn = workspaceSessionId ? agent?.turns.at(-1) : undefined;
  const earlierTurn = viewedTurn && viewedTurn.sessionId === workspaceSessionId && viewedTurn.latestId === latestTurn?.id
    && viewedTurn.turnId !== latestTurn.id ? agent?.turns.find(({ id }) => id === viewedTurn.turnId) : undefined;
  function showTab(tab: 'changes' | 'files') {
    // Files goes back to whichever Files tab is already open.
    const target = tab === 'files' ? utilityTabs.find(isFilesTab) ?? tab : tab;
    addTab(target);
  }
  function addTab(target: WorkspacePaneTab) {
    void updateUtility({ open: true, tab: target, tabs: utilityTabs.includes(target) ? utilityTabs : [...utilityTabs, target] });
  }
  function closeSummary() {
    setSummaryOpen(false);
    requestAnimationFrame(() => document.getElementById('thread-summary-toggle')?.focus());
  }
  /** Brings what the agent asks, or how the turn ended, into view in the chat. */
  function showInChat() {
    const asked = document.querySelector<HTMLElement>('.session-composer [data-dock]');
    if (asked) return asked.focus();
    // A plan is answered from the message under it.
    const message = document.querySelector('.plan-review') && document.querySelector<HTMLElement>('.session-composer .composer-field');
    if (message) return message.focus();
    const chat = document.querySelector<HTMLElement>('.conversation-scroll');
    chat?.scrollTo({ top: chat.scrollHeight, behavior: reducedMotion() ? 'auto' : 'smooth' });
    chat?.focus({ preventScroll: true });
  }
  const [draftStart, setDraftStart] = useState<SummaryStart>({});
  const summary: (SummaryStart & { id: string; session?: AgentSessionView }) | undefined = workspaceSessionId && agent && scope && !agent.machine
    ? { id: agent.id, session: agent, provider: agent.provider, model: agent.model?.name, scope }
    : draft && desktop && !phone ? { id: 'new', ...draftStart, scope: draftStart.machine ? undefined : scope } : undefined;
  const summaryLeaving = useLeaving(Boolean(summary) && summaryOpen && !phone, summary?.id, 120);
  const summaryPanel = summary && (summaryOpen || summaryLeaving) && <SummaryPanel key={`summary:${summary.id}`} session={summary.session} start={summary} leaving={summaryLeaving}
    onClose={closeSummary} onOpenActivity={(...at) => { if (phone) setSummaryOpen(false); openActivityFile(...at); }}
    onViewChanges={(turnId) => { if (phone) setSummaryOpen(false); viewChanges(turnId); }}
    onReview={() => { if (phone) setSummaryOpen(false); if (workspaceSessionId) void reviewUncommitted(); else showTab('changes'); }}
    onShow={() => { if (phone) setSummaryOpen(false); requestAnimationFrame(showInChat); }} />;

  async function closeUtility() {
    // Focus moves to the button that reopens the pane only when it would otherwise be lost with it.
    const held = document.getElementById('home-utility')?.contains(document.activeElement);
    await updateUtility({ open: false });
    if (held) requestAnimationFrame(() => document.getElementById('home-utility-open')?.focus());
  }

  const terminalSessionId = desktop ? workspaceSessionId : undefined;
  const browses = Boolean(terminalSessionId && pageClient && !agent?.machine);
  useEffect(() => { if (browses && terminalSessionId) readPages(terminalSessionId); }, [browses, terminalSessionId]);
  // Threads in Local work in the project's own folder, and so share its dev server.
  const sharing = agent?.worktree ? 0 : agents.data?.sessions.filter(({ id, projectId: at, worktree, movedTo, archived, machine }) =>
    id !== agent?.id && at === agent?.projectId && !worktree && !movedTo && !archived && !machine).length ?? 0;
  const offersRequests = desktop && Boolean(scope) && !agent?.machine;
  // The same tabs the pane lists, so a key and a click agree.
  const openTabs = utilityTabs.filter((value) => isFilesTab(value) || (value === 'requests' ? offersRequests
    : value === 'subagents' ? Boolean(terminalSessionId)
    : isTerminalTab(value) ? Boolean(terminalSessionId) : isBrowserTab(value) ? desktop ? browses : value === 'browser' : value === devServerTab ? browses && Boolean(sessionProject) && !agent?.worktree?.removed : desktop && value === 'changes'));
  const activeTab = openTabs.includes(utilityTab) ? utilityTab : openTabs[0];
  function stepTab(by: 1 | -1) {
    const next = openTabs[(openTabs.indexOf(activeTab!) + by + openTabs.length) % openTabs.length];
    if (next) void updateUtility({ tab: next });
  }
  function removeTab(closed: WorkspacePaneTab) {
    const at = openTabs.indexOf(closed);
    const rest = openTabs.filter((value) => value !== closed);
    const next = closed === activeTab ? rest[Math.max(0, at - 1)] : activeTab;
    // A tab that is not offered here is kept.
    void updateUtility({ tabs: utilityTabs.filter((value) => value !== closed), ...(next ? { tab: next } : {}) });
  }
  /** A terminal tab takes its shell with it, so a running program is asked about first. */
  async function closeTab(closed: WorkspacePaneTab, force = false) {
    if (terminalSessionId && isBrowserTab(closed)) {
      void pageClient?.call('closePage', { sessionId: terminalSessionId, slot: closed }).catch(() => {});
      setPage(terminalSessionId, closed, undefined);
      return removeTab(closed);
    }
    if (!terminalSessionId || !isTerminalTab(closed)) return removeTab(closed);
    setPaneError(undefined);
    try {
      const { busy } = await workbenchClient.terminals.close({ sessionId: terminalSessionId, slot: closed, force });
      setBusyTerminal(busy ? { sessionId: terminalSessionId, slot: closed } : undefined);
      if (!busy) {
        forgetShell(terminalSessionId, closed);
        removeTab(closed);
      }
    } catch (error) {
      setPaneError({ sessionId: terminalSessionId, message: error instanceof Error ? error.message : 'Could not close the terminal.' });
    }
  }
  function showTerminal() {
    const target = isTerminalTab(activeTab) ? activeTab : openTabs.find(isTerminalTab) ?? 'terminal';
    focusTerminal(target);
    addTab(target);
  }
  function showBrowser() {
    const target = isBrowserTab(activeTab) ? activeTab : openTabs.find(isBrowserTab) ?? 'browser';
    focusAddress(target);
    addTab(target);
  }
  /** Shows an address of this computer: in the tab that has it, else in a blank or new one. */
  function openLocalPage(url: string) {
    if (!terminalSessionId) return;
    const { pages } = usePages.getState();
    const at = (slot: string) => pages[`${terminalSessionId}:${slot}`];
    const shown = openTabs.filter(isBrowserTab);
    const same = shown.find((slot) => at(slot)?.url === url);
    const slot = same ?? shown.find((value) => at(value)?.url === '') ?? workspaceBrowserTabs.find((value) => !utilityTabs.includes(value))
      ?? (isBrowserTab(activeTab) ? activeTab : workspaceBrowserTabs.at(-1)!);
    setPaneError(undefined);
    // The server may have started since the page failed to open.
    if (!same || at(same)?.failure) void pageClient?.call('goToPage', { sessionId: terminalSessionId, slot, address: url }).catch((error: unknown) =>
      setPaneError({ sessionId: terminalSessionId, message: error instanceof Error ? error.message : 'Could not open the page.' }));
    addTab(slot);
  }
  // A page can open another one, or close itself.
  const pageTabs = useRef<Record<'opened' | 'closed', (slot: WorkspacePaneTab) => void>>({ opened: () => {}, closed: () => {} });
  useLayoutEffect(() => { pageTabs.current = { opened: addTab, closed: (slot) => { if (utilityTabs.includes(slot)) removeTab(slot); } }; });
  useEffect(() => pageClient?.subscribe((event) => {
    if ((event.kind === 'opened' || event.kind === 'closed') && event.sessionId === workspaceSessionId) pageTabs.current[event.kind](event.slot);
  }), [workspaceSessionId]);
  // A subagent that starts opens the Subagents tab, once; work already listed when the thread opens does not.
  // A thread just started here had none, though its first view may already list some.
  const seenWork = useRef<{ sessionId: string; ids: Set<string> } | undefined>(undefined);
  const showSubagents = useRef(() => {});
  useLayoutEffect(() => { showSubagents.current = () => addTab('subagents'); });
  useEffect(() => {
    if (!desktop || !agent) return;
    const work = agent.work ?? [];
    if (seenWork.current?.sessionId !== agent.id) {
      seenWork.current = { sessionId: agent.id, ids: new Set(startedHere.current === agent.id ? [] : work.map(({ id }) => id)) };
      startedHere.current = undefined;
    }
    const seen = seenWork.current;
    const started = work.filter(({ id, status }) => !seen.ids.has(id) && status === 'running');
    work.forEach(({ id }) => seen.ids.add(id));
    // On a phone the pane would take the thread's place. Its message box lists them.
    if (started.length && !onPhone()) showSubagents.current();
  }, [desktop, agent]);
  const severalTabs = sidebarOpen && openTabs.length > 1;
  useShortcut('view.summary', summary ? () => setSummaryOpen(!summaryOpen) : undefined);
  useShortcut('side.changes', desktop ? () => showTab('changes') : undefined);
  useShortcut('side.files', () => showTab('files'));
  useShortcut('side.newFiles', () => addTab(workspaceFilesTabs.find((id) => !openTabs.includes(id)) ?? workspaceFilesTabs.at(-1)!));
  useShortcut('side.browser', browses ? showBrowser : desktop ? undefined : () => addTab('browser'));
  useShortcut('side.previousTab', severalTabs ? () => stepTab(-1) : undefined);
  useShortcut('side.nextTab', severalTabs ? () => stepTab(1) : undefined);
  useShortcut('side.closeTab', sidebarOpen && activeTab ? () => void closeTab(activeTab) : undefined);
  useShortcut('side.terminal', terminalSessionId ? showTerminal : undefined);

  const parent = overview ? project && 'Projects' : draft ? project?.name
    : sessionProject?.name ?? (sample ? 'Sample session' : undefined);
  const latestAgentTurn = agent?.turns.at(-1);
  const waiting = Boolean(latestAgentTurn && isWaiting(latestAgentTurn));
  return <WorkspaceFrame section="Home" title={title} parent={parent} heading={!(overview && project)}
    phoneTitle={draft ? null : workspaceSessionId && agent ? <ThreadActions key={agent.id} session={agent} onShow={showTab} onSummary={() => setSummaryOpen(true)}
      onError={(message) => setPaneError({ sessionId: agent.id, message })}
      title={<span className="grid grid-cols-1 max-w-[calc(100vw-10rem)] justify-items-center px-2 text-ink">
        <span className="flex max-w-full items-center gap-1 text-xs leading-4 font-semibold"><span className="truncate">{title}</span><ChevronDownIcon size={12} className="shrink-0" /></span>
        {parent && <span className="max-w-full truncate text-caption leading-4 text-subtle">{parent}</span>}
      </span>} /> : undefined}
    actions={!phone && draft && summary ? <SummaryButton agent={draftStart.provider && { provider: draftStart.provider, machine: draftStart.machine }} open={summaryOpen} waiting={false} onToggle={() => setSummaryOpen(!summaryOpen)} />
      : !phone && workspaceSessionId && agent && <>
      {waiting ? <StatusLabel indicator="attention" tint>Needs you</StatusLabel>
        : latestAgentTurn?.status === 'running' && <StatusLabel indicator="running" tint>Working</StatusLabel>}
      {desktop && !agent.worktree?.removed && <ProjectActions project={sessionProject} onRun={(command) => {
        setPaneError(undefined);
        void runInTerminal(agent.id, command).catch((error: unknown) =>
          setPaneError({ sessionId: agent.id, message: error instanceof Error ? error.message : 'Could not run the action.' }));
      }} />}
      <ThreadActions key={agent.id} session={agent} onShow={showTab}
        onError={(message) => setPaneError({ sessionId: agent.id, message })} />
      {!agent.machine && <SummaryButton agent={agent} open={summaryOpen} waiting={waiting} onToggle={() => setSummaryOpen(!summaryOpen)} />}
    </>}
    ownScroll={!overview && Boolean(draft || sample || agent)}
    sidebar={<SessionNavigation sessionId={overview ? undefined : sessionId} sessions={agents.data?.sessions ?? []}
      projects={projects.data ?? []} projectId={projectId} projectsError={projects.error} />}
    rightPane={{
      open: sidebarOpen,
      onOpen: () => updateUtility({ open: true }),
      onClose: closeUtility,
      size: workspaceSessionId ? { sessionId: workspaceSessionId, width: savedPane?.width, onCommit: (width) => updateUtility({ width }) } : undefined,
      content: (view) => (sidebarOpen || view.peeking) && <HomeUtility view={view} key={workspaceProjectId ?? (workspaceSessionId && `${workspaceSessionId}:${agent?.projectId ?? agent?.provider}`)}
        elsewhere={agent?.machine?.state} scope={scope} savedFilesPane={savedPane} turn={earlierTurn ?? latestTurn}
        earlierTurn={Boolean(earlierTurn)} onLatestTurn={() => setViewedTurn(undefined)} onOpenActivity={openActivityFile} tabs={utilityTabs} tab={utilityTab} onPaneChange={(patch) => void updateUtility(patch)} onCloseTab={(closed) => void closeTab(closed)} onOpenPage={browses ? openLocalPage : undefined} work={agent?.work}
        project={browses ? sessionProject : undefined} sharing={sharing} projectId={agent?.projectId} worktree={workspaceSessionId ? agent?.worktree : undefined} provider={agent?.provider}
        onActivityHandled={onActivityHandled} onLinkedHandled={onLinkedHandled}
        linkedFile={scope && linkedFile?.scope === scope ? linkedFile : undefined} activityFile={agent && activityFile?.request.sessionId === agent.id ? activityFile : undefined}
        onClose={async () => {
          await updateUtility({ open: false });
          requestAnimationFrame(() => document.getElementById('home-utility-open')?.focus());
        }} />,
    }}>
    {phone ? <Modal title="Summary" open={Boolean(summaryPanel)} onOpenChange={(next) => { if (!next) setSummaryOpen(false); }}>{summaryPanel}</Modal> : summaryPanel}
    {paneError && paneError.sessionId === workspaceSessionId &&
      <Notice form="strip">{paneError.message}</Notice>}
    <ConfirmDialog title="Close terminal?" open={Boolean(busyTerminal) && busyTerminal?.sessionId === terminalSessionId} confirm="Close terminal"
      onCancel={() => setBusyTerminal(undefined)} onConfirm={() => { if (busyTerminal) void closeTab(busyTerminal.slot, true); }}
      description="A program is still running in this terminal. Closing it ends the program." />
    {(agents.data?.historyError ?? projects.error) && <Notice form="strip" actions={desktop && <Button disabled={dataFolder.isPending} onClick={() => dataFolder.mutate()}>Show folder</Button>}>
      {agents.data?.historyError ?? projects.error?.message}{dataFolder.error && ` ${dataFolder.error.message}`}
    </Notice>}
    {draft && desktop ? <NewThread onCreated={rememberComposer} onStart={setDraftStart} projects={projects.data ?? []} projectId={projectId}
      draftAgent={draftAgent} grokAvailable={grokAvailable} cursorAvailable={cursorAvailable} codexAvailable={codexAvailable} claudeAvailable={claudeAvailable} nativeModels={agents.data?.nativeModels}
      loading={agents.isPending || projects.isPending} />
      : overview ? project
      ? <ProjectOverview key={project.id} project={project} threads={agents.data?.sessions.filter((session) => session.projectId === project.id) ?? []} />
      : <div className="page-content">
          {projects.isPending ? <PageLoading>Loading project</PageLoading>
            : <PageUnavailable title="Project unavailable" description={projects.error ? undefined : 'It may have been removed.'} />}
        </div>
      : sample ? <Conversation key={sample} sessionId={sample} />
      : agent ? <AgentConversation key={agent.id} session={agent} grokAvailable={grokAvailable} cursorAvailable={cursorAvailable}
        codexAvailable={codexAvailable} claudeAvailable={claudeAvailable} nativeModels={agents.data?.nativeModels}
        openFile={openActivityFile} viewChanges={viewChanges} openPath={openLinkedFile} openPage={browses ? openLocalPage : undefined} openRequest={openRequest}
        openSubagents={() => addTab('subagents')} openSummary={() => setSummaryOpen(true)} summaryOpen={summaryOpen}
        runCommand={desktop ? (command) => runInTerminal(agent.id, command) : undefined} />
      : <div className="page-content">
          {agents.isPending ? <PageLoading>Opening your threads</PageLoading>
            : <PageUnavailable title="Thread unavailable" description={agents.error?.message ?? 'It may have been deleted.'}
              action={<Link to={paths.home} search={{ session: 'new' }} className="action-link">New thread</Link>} />}
        </div>}
  </WorkspaceFrame>;
}
