# API-WEB — recorte da STANDARDS-MATRIX

Fonte única: `tools/gen-standards`.

| STANDARD | TITLE | STATUS ATUAL (RFC Editor) | BCP/STD | OBSOLETES | OBSOLETED BY | UPDATED BY | PRIORITY | FEATURE | APPLICABLE | SECTION | REQUIREMENT | IMPLEMENTATION | TEST | PRODUCTION OBS. | STATUS | NOTES |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| RFC9846 | The Transport Layer Security (TLS) Protocol Version 1.3 | PROPOSED STANDARD | - | RFC5077, RFC5246, RFC6961, RFC7627, RFC8422, RFC8446 |  |  | P0 | TLS 1.3 | APPLICABLE | - | TLS 1.3 preferencial | nginx (pacote) – só com cert do operador | - | - | NOT_IMPLEMENTED | obsoleta RFC 8446 (jul/2026); acesso inicial por túnel SSH |
| RFC9110 | HTTP Semantics | INTERNET STANDARD | STD97 | RFC2818, RFC7230, RFC7231, RFC7232, RFC7233, RFC7235, RFC7538, RFC7615, RFC7694 |  |  | P0 | Semântica HTTP | APPLICABLE | - | métodos/status coerentes | FastAPI routes | backend/tests/test_api.py | - | TESTED | - |
| RFC9457 | Problem Details for HTTP APIs | PROPOSED STANDARD | - | RFC7807 |  |  | P0 | Problem Details | APPLICABLE | §3 | application/problem+json | api/core.problem_response | backend/tests/test_api.py | - | TESTED | obsoleta RFC 7807 |
| RFC6585 | Additional HTTP Status Codes | PROPOSED STANDARD | - |  |  |  | P1 | 429 | APPLICABLE | §4 | 429 Too Many Requests + Retry-After | api/core RateLimiter | backend/tests/test_api.py | - | TESTED | - |
| RFC6265 | HTTP State Management Mechanism | PROPOSED STANDARD | - | RFC2965 |  |  | P0 | Cookies | APPLICABLE | §4.1.2 | Secure, HttpOnly, SameSite | set_cookies | backend/tests/test_api.py | - | TESTED | sem substituta publicada no índice de 2026-11-21 |
| RFC6797 | HTTP Strict Transport Security (HSTS) | PROPOSED STANDARD | - |  |  |  | P1 | HSTS | CONDITIONAL | - | não habilitar sobre HTTP | FWC_HSTS=1 opcional | backend/tests/test_api.py | - | TESTED | - |
| RFC6238 | TOTP: Time-Based One-Time Password Algorithm | INFORMATIONAL | - |  |  |  | P0 | TOTP | APPLICABLE | §4 | TOTP 30 s, janela ±1, anti-replay | security.Identity._check_totp | backend/tests/test_api.py | - | TESTED | Informational |
| RFC9106 | Argon2 Memory-Hard Function for Password Hashing and Proof-of-Work Applications | INFORMATIONAL | - |  |  |  | P0 | Argon2 | APPLICABLE | §4 | Argon2id | argon2-cffi m=64MiB t=3 p=1 | backend/tests/test_api.py | - | TESTED | Informational |
| RFC7807 | Problem Details for HTTP APIs | PROPOSED STANDARD | - |  | RFC9457 |  | - | Problem Details (antiga) | NOT_APPLICABLE | - | - | - | - | - | OBSOLETED_REFERENCE | usar RFC 9457 |
| RFC8446 | The Transport Layer Security (TLS) Protocol Version 1.3 | PROPOSED STANDARD | - | RFC5077, RFC5246, RFC6961 | RFC9846 |  | - | TLS 1.3 (antiga) | NOT_APPLICABLE | - | - | - | - | - | OBSOLETED_REFERENCE | prompts citam 8446; RFC Editor prevalece |
| NIST SP 800-63B | Senhas/MFA | - | - |  |  |  | P0 | Senhas/MFA | APPLICABLE | GUIDANCE | comprimento, blocklist, sem regras de composição | security.check_password_policy | backend/tests/test_api.py | - | TESTED | blocklist local pequena |
| OWASP ASVS | Segurança web | - | - |  |  |  | P0 | Segurança web | APPLICABLE | GUIDANCE | V2/V3/V4 (auth, sessão, acesso) | api/* | backend/tests/test_api.py | - | IMPLEMENTED | mapeamento detalhado pendente |
