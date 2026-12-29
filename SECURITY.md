# Security policy

## Reporting a vulnerability

Please report security issues privately to the maintainer through GitHub
Security Advisories on [facadefish/dsh-topicbar](https://github.com/facadefish/dsh-topicbar/security/advisories).
Do not open a public issue with exploit details.

## Boundaries we rely on

- TopicBar is read-only: it never posts, comments, likes or messages on a platform.
- It never asks for a password. Login uses the platform's own page after *you* start it.
- Data stays local under `{DSH_HOME}/topicbar`. There is no telemetry or upload of local data.
- Exported archives can contain personal data; share them only with people you intend to.
- Credentials, cookies and store keys are not written to logs; exports omit the browser profile.

If you find a path that breaks one of these boundaries, report it privately.
