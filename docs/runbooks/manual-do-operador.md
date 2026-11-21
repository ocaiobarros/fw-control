# Manual do operador

**Acesso (rede interna):** `https://fwcontrol.inframais.srv.br` — da LAN 172.16.0.0/23, da VPN (192.168.50.0/24) ou do
Tailscale. Wi-Fi Oficina e convidados são recusados. O certificado é da CA interna do Caddy ("Caddy Local Authority"): o
navegador avisa na primeira vez (aceite, ou importe a raiz da CA interna). Pelo Tailscale, se o nome não resolver, adicione
`100.109.137.40 fwcontrol.inframais.srv.br` ao hosts da estação. Se o navegador usar DNS-over-HTTPS próprio, o nome interno
pode não resolver — desative o DoH para a rede da empresa ou use o hosts.

**Acesso alternativo (túnel SSH):** `ssh -L 8743:127.0.0.1:8744 <usuario>@<firewall>` e abra `http://127.0.0.1:8743`.

**Primeiro login:** usuário `admin` com a senha one-time exibida pelo `fw-control-admin bootstrap`. O sistema exige trocar a senha
e cadastrar TOTP (Google Authenticator, Aegis etc.). Guarde os 10 códigos de recuperação offline; cada um vale uma única vez.

**O que o produto faz hoje (OBSERVE_ONLY):** mostra interfaces, rotas, regras (com dono de cada tabela), NAT, sessões, VPN e
conformidade; explica "por que este tráfego passou/bloqueou" no firewall real (sem tocar no kernel); permite montar e
validar configurações **candidatas** e simulá-las. Qualquer botão "Aplicar ao firewall" está desabilitado (ADOPTION_NOT_AUTHORIZED).

**Leitura de estados:** OBSERVADO = estado real do host; CANDIDATO = rascunho; UNKNOWN/sem dados ≠ zero; OPAQUE = regra que o
produto não entende e nunca reescreve.
