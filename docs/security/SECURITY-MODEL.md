# SECURITY-MODEL

| Controle | Implementação | Teste |
|---|---|---|
| Sem senha padrão | `fw-control-admin bootstrap`: senha aleatória (token_urlsafe 18), só hash Argon2id, `must_change_password` | test_api::test_no_default_password_and_bootstrap_hash_only |
| Senhas | Argon2id (m=64 MiB, t=3, p=1), ≥ 12 chars, blocklist, sem regras de composição (NIST SP 800-63B) | test_api |
| MFA | TOTP RFC 6238 obrigatório para SUPER_ADMIN/NETWORK_ADMIN/SECURITY_ADMIN; anti-replay por contador; recovery codes one-time com hash | test_api::test_full_auth_flow… |
| Sessão | id de 256 bits, novo a cada login; idle 30 min, absoluto 12 h; troca de senha revoga as outras sessões; logout revoga | test_api |
| Cookies | HttpOnly, SameSite=Strict, Secure (RFC 6265) | test_api |
| CSRF | double-submit (`fwc_csrf` + `X-CSRF-Token`) em toda mutação | test_api |
| Rate limit | login 5/min/IP; API 600/min/IP; 429 + Retry-After (RFC 6585) | test_api |
| Erros | RFC 9457 problem+json, sem stack trace | test_api |
| Cabeçalhos | CSP, nosniff, Referrer-Policy, X-Frame-Options, Permissions-Policy; HSTS só com HTTPS real | test_api |
| Proxy | `X-Real-IP` aceito somente quando o par TCP é 127.0.0.1 (nginx local) | — |
| RBAC | 8 papéis, permissões granulares; hierarquia estrita (só gerencia nível inferior, nunca concede o que não tem), último SUPER_ADMIN protegido, break-glass não removível pela UI | test_api::test_rbac… |
| Reauth | ações sensíveis exigem autenticação nos últimos 15 min (`/auth/reauth`) | — |
| Auditoria | append-only (triggers SQLite bloqueiam UPDATE/DELETE) + hash chain (evidência, não imutabilidade); segredos redigidos | test_api::test_append_only_audit |
| Segredos | TOTP/webhooks cifrados (Fernet) com chave 0600 fora do DB/Git | — |
| Privilégio | API/collector sem capabilities; só o snapshot-helper tem CAP_NET_ADMIN (ops enumeradas, SO_PEERCRED) | test_helper |
| Gate | produção → 403 ADOPTION_NOT_AUTHORIZED; LAB → `^fwc-lab-[a-z0-9-]{1,32}$` + guarda de módulos | test_api, test_broker_write |
| Supply chain | dependências do Ubuntu (python3-*); frontend com lockfile e build off-host (HS-2); SBOM: pendente do build | — |
