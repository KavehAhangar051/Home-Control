# Home Control security threat model

This document describes the security boundaries that matter to the Dashboard, Cloudflare services, device transports, ESP32 and Native update pipeline. It is a source-review model, not a claim that every control has been penetration-tested.

## Assets to protect

- Household configuration, user profiles, roles, permissions and audit records.
- Device identity, ESP32 command authority, live hardware state and safety-related rules.
- MQTT/WebSocket credentials, Worker secrets, session tokens and signing material.
- OTA bundles, Android APK/AAB packages, release tags, checksums and build provenance.
- User-local backups, imported speech models and app-private Native data.

## Principals and trust boundaries

| Boundary | Trust assumption | Required enforcement |
|---|---|---|
| Browser / static Dashboard | User-controlled and inspectable | No secrets; UI checks are not authorization |
| Authenticated session | May expire, be stolen or over-privileged | Server-side validation, role checks, revocation and audit |
| Cloudflare Worker | Public API boundary | Validate principal, household membership, resource ownership, payload and permission on every write |
| Database / Durable Object | Durable multi-user store | Tenant scoping, transaction boundaries, least-privilege bindings and auditability |
| MQTT / WebSocket | Network-reachable command boundary | Client authentication, topic/command ACLs, origin constraints and rate limits |
| ESP32 / local network | Device/LAN may be exposed or misconfigured | Validate command shape/range, pin capability and hardware rules locally |
| Native Android | Installed package with privileged permissions | Persistent signing identity, least-privilege permissions, safe intents and app-private storage |
| GitHub Actions / Releases | Supply-chain control plane | Minimal token permissions, immutable tags, pinned certificate, attestations, digests and recovery |

## Threat scenarios and controls

| Threat | Impact | Required or documented control | Residual validation |
|---|---|---|---|
| Forged user/household/device identifiers | Cross-household disclosure or unauthorized control | Worker derives identity from authenticated session and verifies membership/resource ownership | Verify Worker routes and DB queries under distinct test principals |
| Stolen/replayed session token | Unauthorized account/device access | High-entropy token, expiry/revocation, secure transport, rate limiting and audit | Confirm cookie/storage flags and deployed revocation behavior |
| MQTT/WebSocket authorization bypass | Unauthorized device actuation | Broker/socket ACLs and device-side validation; UI permissions are insufficient | Review broker ACL and socket service configuration |
| Malformed device payload | Unsafe pin values, state corruption or exhaustion | Validate syntax, bounds, pin capability and command semantics at the boundary | Exercise local fixtures for malformed/out-of-range payloads |
| Worker/DB tenant-isolation defect | Household data disclosure or cross-user mutation | Server-derived tenant scope, ownership checks, least-privilege DB access and audit trail | Review read/write paths and cross-tenant negative cases |
| OTA asset substitution or stale release | Malicious web code or broken update | Exact tag, published Release, SHA-256 digest, attestation and immutable tags | Verify updater rejects wrong host/digest, draft and untrusted provenance |
| Android signer substitution | Update rejection or hostile package replacement | One persistent JKS certificate; pin SHA-256; fail before packaging on mismatch | Verify CI secret, APK/AAB signer and upgrade continuity |
| Workflow token compromise | Unauthorized source/release changes | Job-scoped permissions, protected main/tags and secret redaction | Audit workflow permissions and ruleset bypass actors |
| Dependency/build supply-chain compromise | Malicious shipped code | Lockfile, pinned Actions revisions where available, scanning and provenance | Review dependency alerts and attestations |

## Security invariants

1. Authorization is enforced server-side and at device/broker boundaries; hiding a control in React is never sufficient.
2. Client-supplied user, household, role, device or segment identifiers are untrusted until bound to an authenticated principal and verified resource ownership.
3. Durable shared configuration, personal browser preferences, live device state and Android app-private files remain separate data domains.
4. OTA updates replace web assets only. Native code, permissions, plugins, Gradle configuration and signing identity require a Native release.
5. A tag, filename, Actions run or draft Release is not sufficient evidence of an update. Validate exact tag identity, published state, required assets, SHA-256 digests, provenance and Android signer as applicable.
6. Never expose API secrets, broker credentials, signing material, session tokens, private endpoints or household/device identifiers in static assets, public issues, logs or release notes.
7. Device-side hardware limits and autonomous rules remain enforced on the ESP32 where supported.

## Key and credential lifecycle

- Store Worker, broker and Android signing secrets only in their designated secret managers.
- Rotate exposed session, Worker, broker or device credentials promptly and invalidate old credentials where supported.
- Do not rotate the Android signing key after distribution unless a platform-supported key-upgrade path is designed and tested. Back up the existing keystore securely.
- Keep the pinned certificate fingerprint public; never commit the private keystore, encoded keystore, alias password or key password.
- Review token scopes and workflow permissions whenever release automation changes.

## Incident response

1. Contain: disable the affected credential, workflow, endpoint or release path without deleting forensic evidence.
2. Scope: identify affected users/households, device classes, tags, Release IDs, artifacts, commits and time window.
3. Preserve: retain workflow logs, audit records, digests and provenance references; redact secrets before sharing.
4. Recover: correct the root cause, rotate affected credentials, publish a higher safe version and verify signed artifacts.
5. Notify: communicate user impact and required upgrade/recovery actions without disclosing exploit details prematurely.
6. Learn: record the failure chain, missing control, detection gap and follow-up owner.

## Validation status

This threat model is based on repository documentation and source boundaries. Production Worker routes, broker ACLs, ESP32 firmware, deployed database isolation, physical-device permissions and the complete release supply chain have not been independently tested here. Those checks remain **not verified** until performed against authorized test environments and recorded with evidence.
