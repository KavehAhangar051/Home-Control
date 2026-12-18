# Input conditions on the workflow canvas

In **Automations → Workflows and conditions → Workflow canvas**, add an input segment from the palette. Digital inputs can match either signal level. Analog inputs can match a minimum, maximum, or inclusive ADC percentage range, with optional hysteresis.

For a configured condition, choose what the output wire carries:

| Output mode | Signal |
| --- | --- |
| While matched | Active for as long as the condition matches. This is the default for existing graphs. |
| On match | One evaluation pulse when the comparison changes from false to true. |
| On mismatch | One evaluation pulse when the comparison changes from true to false. |
| On either change | One pulse for either transition. |

For example, add the same analog input to the canvas twice with identical range and hysteresis settings. Set one node to **On match** and the other to **On mismatch**, and connect each to its own downstream branch. The first valid reading establishes a baseline and does not emit an edge. An unavailable reading clears that baseline rather than producing an exit. If an incoming wire is connected, it gates the outgoing signal; a transition blocked by that wire is not queued for later.

These are browser workflow signals, not firmware events. They evaluate observed dashboard state and do not guarantee delivery of every physical transition. Existing saved input rules are not converted or removed; their editor remains available.

## Copy existing input rules as drafts

Use **Copy saved conditions to workflows** above the canvas to see which rules can be copied. The batch creates one disabled draft per eligible input. The high and low actions are modeled as separate input transitions and connected to the corresponding on/off output nodes. Existing drafts aren't overwritten or duplicated while the original draft remains in the workflow list.

The copier skips an entire rule if either branch contains a feature it cannot map, such as a timed hold, unsupported guard, HTTP request, analog action, repeated target in one branch, or missing target. Original rules remain active or inactive as before. Review and resolve conflicts with the original before enabling a copied workflow; copying does not migrate firmware execution into the browser automatically.

Compatible analog ranges copy their raw ADC boundaries, resolution and hysteresis without converting to rounded percentages. Enter and exit actions get separate nodes on the canvas. A mismatched ADC resolution cannot fire a raw range. Rules with disabled ranges, unsupported guards, proportional actions, or unsupported target actions are skipped as a whole.

## One workspace, two execution locations

There is no separate Conditions tab. Open **Board and input rules** from the workflow toolbar for setup and rules that still run outside the browser graph. Use **Back to canvas** to resume your workflow draft. Switching views preserves editor state and suspends the hidden view's browser effects.

The batch copier does not replace the original rules. Advanced operations such as proportional output, firmware timing and external requests still use the board/input-rule editor; they have not been silently translated to browser execution. Copied workflow drafts show a reminder to check the original rule before enabling the copy.

Delayed on/off actions (1–60 seconds) copy as a delay node followed by the output node. The timer is browser-scoped, not a substitute for a timer that must run independently on the board. Other timing modes are not translated. Select an input node or open an imported draft to jump to its original board rules directly from the canvas.

The migration list explains the first incompatibility per skipped rule and provides direct links to its original editor or copied workflow. Eligible rules can be copied individually or as a batch. If a copy still has an original rule configured, the canvas asks for a conflict review before enabling the copy or starting it manually. This acknowledgment is not a firmware check and does not stop the original rule.

Additional digital-input state checks on an action or analog range copy into explicit AND/OR gates on the canvas. A guard compares an available input state when the trigger passes; an absent reading cannot satisfy that guard. Disabled guards are ignored. Event lookbacks and other unsupported checks still require the original rule editor.

Time-window guards copy into editable canvas nodes with their original time zone, weekdays, and inside/outside mode. Overnight windows are supported. Invalid time windows block their branch. The same node is available from the palette for new workflows; it evaluates in the browser and does not replace an independent Worker schedule.

Raw ADC and percentage comparisons also copy into editable analog nodes, including equality and inside/outside range checks. Raw checks require a reading at the configured resolution. Digital GPIO toggle output guards copy into read-only condition nodes that compare the dashboard’s logical on/off state. Neither check can pass without a valid reading. Interpreted ADC and non-GPIO output guards are not copied.
