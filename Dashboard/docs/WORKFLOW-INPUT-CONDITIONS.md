# Input conditions on the workflow canvas

In **Automations → Workflows → Browser workflows**, add an input segment from the palette. Digital inputs can match either signal level. Analog inputs can match a minimum, maximum, or inclusive ADC percentage range, with optional hysteresis.

For a configured condition, choose what the output wire carries:

| Output mode | Signal |
| --- | --- |
| While matched | Active for as long as the condition matches. This is the default for existing graphs. |
| On match | One evaluation pulse when the comparison changes from false to true. |
| On mismatch | One evaluation pulse when the comparison changes from true to false. |
| On either change | One pulse for either transition. |

For example, add the same analog input to the canvas twice with identical range and hysteresis settings. Set one node to **On match** and the other to **On mismatch**, and connect each to its own downstream branch. The first valid reading establishes a baseline and does not emit an edge. An unavailable reading clears that baseline rather than producing an exit. If an incoming wire is connected, it gates the outgoing signal; a transition blocked by that wire is not queued for later.

These are browser workflow signals, not firmware events. They evaluate observed dashboard state and do not guarantee delivery of every physical transition. Existing saved input rules are not converted or removed; their editor remains available.

## Edit board rules in place

From the workflows workspace, use the **Active workflow** selector in the workspace toolbar. Browser workflows and board inputs are listed in separate groups in the same selector. Selecting a board input opens its original rule on the board-rule canvas; it does not create a browser copy. Use the canvas to connect trigger, guard and action nodes; open **Full rule settings** in the inspector for advanced fields without leaving the canvas. Saving edits the existing input rule through the same configuration path as before. Nothing is copied to a browser workflow, and this UI change does not change where rules execute.

The browser and board canvases share the canvas surface, wire geometry, pan/pinch/wheel interaction, zoom and fit controls, and node headers, drag handles, and ports. Drag a connection between ports or activate the output and then the input with the keyboard. The two execution modes keep separate graph models and save paths. Switching documents or Automations tabs preserves unsaved drafts during the current workspace session. A dot in the document selector identifies a board rule with unsaved edits. The board editor remains restricted to users with hardware configuration permission. The matrix remains a navigation and overview tool; all rule editing now happens from the canvas or its inspector. Full-rule edits participate in the same undo/redo history. Moving a node or editing an unconnected node does not rewrite the board rule.

The old copy command is no longer offered. Any browser drafts already created remain untouched; their original-rule link and activation conflict warning still apply. This warning does not stop the original rule.
