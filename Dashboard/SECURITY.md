# Security Policy

Home Control Dashboard controls network-connected devices and distributes browser, OTA, and Android artefacts. Treat reports that could permit unauthorised device control, credential exposure, update substitution, or signing compromise as security issues.

## Supported versions

Security fixes target the latest published versions on each independent release track:

| Track | Supported |
| --- | --- |
| Latest `dashboard-vX.Y.Z` release | Yes |
| Latest `native-vX.Y.Z` release | Yes |
| Older dashboard or native releases | Best effort; upgrade may be required |
| Unreleased branches and forks | No guarantee |

## Reporting a vulnerability

Use GitHub's private vulnerability reporting for this repository:

1. Open the repository's **Security** tab.
2. Select **Advisories**.
3. Choose **Report a vulnerability**.

If private reporting is unavailable, contact the repository owner through the contact method shown on the [KavehAhangar051 GitHub profile](https://github.com/KavehAhangar051) and ask for a private security channel before sharing technical details. If no private contact method is visible, open a public issue only to request a private reporting channel; include the affected area and severity estimate, but do not include exploit steps, credentials, device identifiers, network endpoints, logs, or proof-of-concept code in that public issue.

Include in the private report:

- affected dashboard/native version and commit, if known;
- affected browser, Android version, ESP32 firmware, broker, or socket configuration;
- reproducible steps or a minimal proof of concept;
- impact and required attacker access;
- relevant logs with credentials, endpoints, device IDs, and household data removed;
- whether the issue is already being exploited or publicly disclosed.

## Response process

A maintainer will aim to acknowledge a complete report within 7 days. Triage, remediation, and publication timing depend on severity, reproducibility, affected release tracks, and coordination needs. Please allow a reasonable remediation window before public disclosure.

## Security boundaries

- The static client cannot keep `NEXT_PUBLIC_*` values, broker credentials, or embedded endpoints secret.
- Authentication and authorisation must be enforced by the MQTT broker, WebSocket service, Cloudflare Worker, network, and ESP32 firmware, not only by the UI.
- OTA updates can replace web assets but cannot safely replace native Android code, permissions, plugins, or Gradle configuration.
- Android releases must use the persistent signing certificate pinned in `docs/android-release-certificate.sha256`.
- Official packages are published through this repository's Releases page. Verify release digests/provenance where available.

## Threat model and incident response

The system-level assets, principals, trust boundaries, threat scenarios, required controls and outstanding validation are documented in [docs/security/THREAT-MODEL.md](docs/security/THREAT-MODEL.md). That document distinguishes source-documented controls from production checks that remain unverified.

For a suspected compromise, preserve the exact affected tag, Release URL/ID, workflow run, commit, asset digests and relevant audit records. Contain exposed credentials, avoid replacing immutable tags or assets, and publish a higher corrected version after the root cause is fixed. Coordinate user notification and disclosure timing with the maintainer.

## Examples in scope

- unauthorised command publication or device state changes;
- MQTT/WebSocket authentication or authorisation bypass;
- cross-site scripting or injection affecting saved configurations;
- malicious or unverified OTA bundle acceptance;
- Android package, signing, release workflow, or provenance compromise;
- secret or private configuration exposure;
- unsafe configuration synchronisation that crosses user or household boundaries.

Ordinary crashes, UI defects, unsupported configurations, and availability failures without a security impact belong in the public issue forms.

## Safe harbour

Good-faith research that avoids privacy violations, service disruption, destructive device actions, persistence, social engineering, and access beyond what is needed to demonstrate the issue is welcome. Do not test against systems or devices you do not own or have explicit permission to assess.
