# Development Configuration Reset

The dashboard includes a destructive reset control for development and hardware-integration testing. It is rendered in **پالایه و ماژول‌ها** (both module tabs) only when the build-time flag `NEXT_PUBLIC_ENABLE_DEV_RESET` is exactly `true`.

## Local development

1. Copy `.env.example` to `.env.local`.
2. Keep `NEXT_PUBLIC_ENABLE_DEV_RESET=true` in `.env.local`.
3. Restart the Next.js development server (environment variables are read at startup).

The control appears above the module content. It asks for confirmation before deleting development configuration.

## GitHub Pages development/testing deployment

The Pages workflow reads the repository Actions variable `NEXT_PUBLIC_ENABLE_DEV_RESET`. To enable the control in the deployed dashboard:

1. Open the dashboard repository on GitHub.
2. Go to **Settings → Secrets and variables → Actions → Variables**.
3. Create or update the repository variable `NEXT_PUBLIC_ENABLE_DEV_RESET` with value `true`.
4. Run the Pages deployment workflow again (or push a new commit to `main`).

If the variable is missing or any value other than `true`, the build embeds the flag as disabled and the control is not rendered.

## Industrial/production release safety

- Do not define `NEXT_PUBLIC_ENABLE_DEV_RESET=true` in industrial build environments.
- Set it to `false` or leave it unset for production releases.
- This is a build-time public variable: changing a GitHub Actions variable does not alter an already deployed static site; a new build and deployment are required.
- The reset operation preserves connection-critical settings such as MQTT and Wi-Fi. It removes development configuration including segments, auxiliary nodes, groups/order, rules, automations, custom buttons/macros, and voice commands.

Treat this control as a destructive development utility, not as an end-user feature.
