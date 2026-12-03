# Development Configuration Reset

The dashboard includes a destructive reset control for development and hardware-integration testing. It is rendered in **پالایه و ماژول‌ها** (both module tabs) only when the build-time flag `NEXT_PUBLIC_ENABLE_DEV_RESET` is exactly `true`.

## Enable it on the GitHub Pages test deployment

Ordinary pushes to `main` deliberately build with the reset control disabled. To create a test deployment with the control enabled:

1. Open the dashboard repository on GitHub and select **Actions**.
2. Select the **Deploy to GitHub Pages** workflow.
3. Click **Run workflow**.
4. Keep the branch set to `main`.
5. Enable the checkbox **Enable the destructive development reset control for this deployment**.
6. Click **Run workflow** and wait for the deployment to finish.

The resulting GitHub Pages build will show the reset control above the content in **پالایه و ماژول‌ها**, on both tabs. A normal push-triggered deployment, or a manual run with the checkbox unchecked, will hide it again.

## Local development

1. Copy `.env.example` to `.env.local`.
2. Set `NEXT_PUBLIC_ENABLE_DEV_RESET=true` in `.env.local`.
3. Restart the Next.js development server (environment variables are read at startup).

## Industrial/production release safety

- Do not enable the workflow checkbox for an industrial/production deployment.
- Keep `NEXT_PUBLIC_ENABLE_DEV_RESET` unset or `false` in every industrial build environment.
- This is a build-time public variable: changing it does not alter an already deployed static site; a new build and deployment are required.
- The reset operation preserves connection-critical settings such as MQTT and Wi-Fi. It removes development configuration including segments, auxiliary nodes, groups/order, rules, automations, custom buttons/macros, and voice commands.

The checkbox is intentionally opt-in per manual GitHub Pages deployment. Treat this control as a destructive development utility, not as an end-user feature.


## One-time activation by the maintainer

The deployment workflow also recognizes the exact marker `[enable-dev-reset]` in a push commit message. This is reserved for a deliberate development deployment. The maintainer can create one documented activation commit with this marker; the resulting static build includes the reset control. The next ordinary push builds with the control disabled again. Do not use the marker for industrial releases.
