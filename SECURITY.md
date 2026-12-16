# Security Policy | 安全策略与响应承诺

## Supported Versions | 支持版本

| Version | Supported | Security Updates |
| --- | :---: | --- |
| `1.x` (Active) | ✅ | Actively maintained (48h response SLA) |

## Security Architecture | 安全边界设计

1. **Zero Cloud Custody（零云端托管）**：The open-source edition runs 100% locally using the Python 3.10+ standard library (`zero pip install`). No trade history, positions, or credentials ever leave your machine.
2. **Read-Only API Key Discipline（只读权限原则）**：When connecting live exchange collectors or `examples/` bridges, **never grant withdrawal or trading permissions** to monitoring keys. Read-only keys only.
3. **Zero Telemetry（零遥测）**：The open-source codebase contains zero analytics beacons, zero phone-home endpoints, and zero obfuscated binaries. Every line of Python and JavaScript can be audited locally before execution.
4. **Official Domains Only**：The only official distribution channels are:
   - GitHub: `https://github.com/cezzv0816-max/atlas-risk-cockpit`
   - Docs & Demo: `https://cezzv0816-max.github.io/atlas-risk-cockpit/`
   - Not affiliated with `atlas-quant-signals.com`, `atlasquantltd.com`, or any third-party signal site.

## Reporting a Vulnerability | 漏洞反馈与响应时效

- **Preferred Channel**: Open a **GitHub Private Security Advisory** (`Security` → `Advisories` → `Report a vulnerability`) or submit a GitHub Issue for non-sensitive bugs.
- **Response SLA**:
  - Initial acknowledgement within **48 hours**.
  - Verified security patches are published promptly in `CHANGELOG.md` and tagged as a new release.
