# Manual do operador

**Acesso:** túnel SSH até o firewall e abra `http://127.0.0.1:8743` no seu computador:
`ssh -L 8743:127.0.0.1:8743 <usuario>@<firewall>` (nenhuma regra de firewall é criada para a UI).

**Primeiro login:** usuário `admin` com a senha one-time exibida pelo `fw-control-admin bootstrap`. O sistema exige trocar a senha
e cadastrar TOTP (Google Authenticator, Aegis etc.). Guarde os 10 códigos de recuperação offline; cada um vale uma única vez.

**O que o produto faz hoje (OBSERVE_ONLY):** mostra interfaces, rotas, regras (com dono de cada tabela), NAT, sessões, VPN e
conformidade; explica "por que este tráfego passou/bloqueou" no firewall real (sem tocar no kernel); permite montar e
validar configurações **candidatas** e simulá-las. Qualquer botão "Aplicar ao firewall" está desabilitado (ADOPTION_NOT_AUTHORIZED).

**Leitura de estados:** OBSERVADO = estado real do host; CANDIDATO = rascunho; UNKNOWN/sem dados ≠ zero; OPAQUE = regra que o
produto não entende e nunca reescreve.
