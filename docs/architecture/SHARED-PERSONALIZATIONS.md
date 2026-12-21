# Shared Personalizations & Agent Context

Shared personalizations transfer presentation preferences only. They must never include ESP32 configuration, device credentials, automation rules, or other hardware state.

## Portable free-canvas layout

The shared snapshot includes the home canvas presentation settings and group and segment node rectangles (x, y, width, height, zIndex). Imported geometry is allowlist-validated and bounded before it is written to the recipient's local canvas storage.

Canvas lock state and viewport pan/zoom remain local: applying another user's layout must not change the recipient's lock state or move the view to a position designed for a different screen size. Only node IDs that exist in the recipient's own dashboard can be used by its canvas reconciler; unmatched group or segment IDs are discarded and local defaults are generated. This allows users to share layouts without transferring or replacing hardware configuration.

Older published snapshots remain valid because the canvas workspace field is optional.
