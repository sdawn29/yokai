# The side pane, Files and Summary

The pane on the right of a thread holds tabs: **Changes**, **Files**, **Terminal**, **Browser**, **Subagents** and [**Pull requests**](pull-requests.md). It starts closed.

- Cmd+Option+B opens or closes it.
- **+** adds a tab. Close one with its cross.
- You can have up to eight Files tabs, four terminals and eight browser tabs.
- Each thread remembers its own tabs, and whether the pane was open.

Drag the divider to resize. **Full view** (Cmd+Shift+F) lays the pane over the conversation; Escape returns.

## Files

Browse and read the files of the thread's folders. **Search files** finds them by name or path. It skips `.git`, `node_modules`, caches and build output, and shows at most 100 matches.

Previews are read-only, highlighted, and limited to text files of 256 KB. Line numbers, wrapping and tab width are in **Settings → Editor and terminal**. Pictures an agent links to show in the reply instead.

To edit a file, open it in your own editor from its menu. Choose which one in **Settings → Editor and terminal**: VS Code, Cursor, Zed, Windsurf, Sublime Text, Xcode or the system default.

## Summary

**Summary**, in the header of a thread or a new thread, or Cmd+Shift+S, opens a card over the chat. It follows the agent as it works and shows only what there is to say:

- the agent, its model, and the folders and branches it works in
- **Open in** your editor, for every folder of the project. The arrow beside it lists the editors found on this Mac, **Show in Finder** and **Editor settings**. The editor you choose becomes your default, for files too.
- what the last turn is doing and for how long. **Answer** goes to what the agent asks, and **Show** to why a turn failed.
- files changed, the newest first while the agent works, then **Review** for what is not committed
- **Sources**, the files it read
- [usage](models-and-usage.md): context, plan limits and the cost the agent reports. It opens by itself from 80%.

Before a thread starts, the card shows the agent, the folders and branches it would work in, and what is not committed. **Open in** is only on the Mac itself, not on a paired device.

A dot on the button means the agent is waiting for you.
