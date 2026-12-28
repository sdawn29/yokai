# The side pane, Files and Summary

The pane on the right of a thread holds tabs: **Changes**, **Files**, **Terminal**, **Browser**, **Subagents** and **GitLab**. It starts closed.

- Cmd+Option+B opens or closes it.
- **+** adds a tab. Close one with its cross.
- You can have up to eight Files tabs, four terminals and eight browser tabs.
- Each thread remembers its own tabs, and whether the pane was open.

Drag the divider to resize. **Full view** (Cmd+Shift+F) lays the pane over the conversation; Escape returns.

## Files

Browse and read the files of the thread's folders. **Search files** finds them by name or path. It skips `.git`, `node_modules`, caches and build output, and shows at most 100 matches.

Previews are read-only, highlighted, and limited to text files of 256 KB. Pictures an agent links to show in the reply instead.

To edit a file, open it in your own editor from its menu. Choose which one in **Settings → Editor and terminal**: VS Code, Cursor, Zed, Windsurf, Sublime Text, Xcode or the system default.

## Summary

**Summary**, in a thread's header or Cmd+Shift+S, opens a card over the chat with:

- the agent, its model, and the folders and branches it works in
- the state of the last turn and its current plan step
- files changed and files read
- how many files are not committed, with **Review**
- [usage](models-and-usage.md): context, plan limits and the cost the agent reports

A dot on the button means the agent is waiting for you.
