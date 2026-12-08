# Desktop workbench

Primary UI: Electron desktop app, proposed React/Vite/TypeScript. Initial layout: activity rail, sidebar, central workspace with tabs, command palette, settings/extensions view. Optional inspector and bottom panel later. Default home is agent sessions, not a code editor. Support keyboard navigation and accessible labels.

Core UI owns navigation, session list, chat streaming, tool status, permission dialogs, agent selector and extension management. Extension contributions can add views, commands and later context menus, status items, tool result renderers and custom editors. Views are scoped to a registered extension and should not access raw IPC or secrets.

MVP: working sample command and sidebar view, enable/disable local extension, visible extension logs/errors. Then real agent session UI. No mocked functionality presented as real. Monaco, terminal, themes and elaborate docking are deferred until needed.
