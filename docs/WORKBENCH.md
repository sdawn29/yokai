# Desktop workbench

Yokai opens in a dark grayscale **Home** with section icons in the left sidebar header, the session workspace in the center, and Browser and Files on the right. Both sidebars collapse independently. Collapsing the right pane gives its entire width to the main workspace. Home remembers its right pane selection while you visit another section. Drag a divider beside a docked sidebar to resize it. Focus the divider and use Left or Right Arrow to resize by steps, or Home and End to reach the width limits. Widths survive collapse and navigation during the current launch.

- **Home** groups mock and sample threads under the workspace. **New session** starts a desktop mock thread. The composer stays visible in the docked layout. Use its **Scenario** menu to exercise streaming, an approval, or a simulated failure. **Stop response** cancels the current turn and retains the text already received. Switch threads to keep working while another thread runs. Drafts survive navigation and clear on renderer reload. The release notes sample still links to Hello Yokai, and Browser and Files display fixtures.
- **Cursor sessions** appear in Home when a local Cursor CLI executable is detected. Choose **New Cursor session** and a workspace. The composer streams Cursor's response and displays the operation details when Cursor asks for approval. See the [Cursor CLI setup](../README.md#connect-cursor-cli).
- **Extensions** shows installed extensions in its own sidebar and displays details and contributions in the workspace. Add trusted local folders or the Hello Yokai example. Enable and disable them and inspect recent SDK logs.
- **Tools** lists registered tools in its sidebar. Select a tool to inspect its schema, run JSON input and read the validated result next to the editor when there is room. The editor starts with the first JSON Schema example if it fits. The host still validates each run. Pending invocations can be cancelled.
- **Command palette** opens from the workspace header, Cmd+K or Ctrl+K. Search by title or ID, use arrow keys and Enter, and close with Escape. Successful commands refresh the open extension view.

Only Home supplies a right pane. Extension views, Extensions and Tools own their central content and use the available width. The left sidebar preserves its icon rail when collapsed. Docked panels scroll independently. At widths below 960 px the Home utility pane moves below the workspace and the workspace header offers a shortcut to it.

Docked sidebar dividers show a single guide during a drag or keyboard focus. The composer and JSON editor grow with their contents to a height limit, then scroll internally.

See the [web package guide](../apps/web/README.md) for routes, feature boundaries and state ownership, and the [UI package guide](../packages/ui/README.md) for the shared theme and stories.
