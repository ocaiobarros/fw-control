# API v1 — contrato (fonte: backend/fwcontrol/api)

Base `/api/v1`. JSON. Timestamps RFC 3339 UTC. Erros: `application/problem+json` (RFC 9457):
`{type, title, status, detail, code}`. 429 para rate limit (RFC 6585). Autenticação por cookie `fwc_session`
(HttpOnly, SameSite=Strict, Secure). Requisições mutantes exigem o header `X-CSRF-Token` = valor do cookie `fwc_csrf`
(também devolvido no login). Enquanto `must_change_password` ou `mfa_enroll_required` forem verdadeiros, só `/auth/*`
responde; o resto devolve 403 com `code` = `PASSWORD_CHANGE_REQUIRED` | `MFA_ENROLLMENT_REQUIRED`.
Toda resposta de dados operacionais traz `source: "OBSERVED" | "CANDIDATE"`.

## Auth
| Método | Rota | Corpo → Resposta |
|---|---|---|
| POST | /auth/login | `{username,password,totp_code?,recovery_code?}` → `{user, csrf}`; erros `INVALID_CREDENTIALS`, `MFA_REQUIRED`, `INVALID_MFA`, `LOCKED`(423), `DISABLED`(403) |
| POST | /auth/logout | — |
| GET | /auth/me | `{user_id,username,display_name,roles,permissions,must_change_password,mfa_enrolled,mfa_enroll_required,mode,gate}` |
| POST | /auth/password | `{current_password,new_password}` |
| POST | /auth/mfa/enroll | → `{secret, otpauth_uri}` (mostrar uma vez) |
| POST | /auth/mfa/confirm | `{code}` → `{recovery_codes: string[]}` (mostrar uma vez) |

## Sistema
GET /system/info → `{product,version,mode,gate,gates:{VPN_CLIENT_LIFECYCLE:false,...},site_id,node_id,hostname}`
GET /system/health → `{overall: OPERATIONAL|DEGRADED|CRITICAL, subsystems:{data_plane|control_plane|observability|history|security_plane|integrations: {state, checks:[{name,ok,detail}]}}}`
GET /system/resources → `{load:[1,5,15], cpus, mem:{total,available}, disk:{total,free,reserve_bytes,within_reserve}, journal:{...}, breakers:{geo_enrichment,flow_detail,live_streaming,analytics: "ON"|"SHED"}}`

## Observado (somente leitura)
| GET | Resposta |
|---|---|
| /observed/interfaces | `{source,collected_at,items:[{name,kind,state,mtu,mac,speed_mbps,duplex,ipv4[],ipv6[],rx_bps,tx_bps,rx_pps,tx_pps,rx_errors,tx_errors,rx_dropped,tx_dropped,parent,vlan_id}]}` |
| /observed/routes | `{source,items:[{family,table,dst,gateway,dev,proto,metric,type}],rules:[{family,priority,selector,action,table}]}` |
| /observed/ruleset | `{source,summary:{tables,rules,managed_candidates,opaque,owners,ownership,conflict,shared_hooks},tables:[{family,name,owner,manager,chains:[{name,hook,type,prio,policy,rules:[{handle,position,source_syntax,status,confidence,unsupported[],verdict,nat,comment,counter:{packets,bytes}}]}]}]}` |
| /observed/nat | `{source,items:[{table,family,chain,hook,prio,kind,match,translate,owner,status,packets}]}` |
| /observed/sessions?limit=&offset=&q=&protocol=&nat= | `{source,collected_at,total,items:[{family,protocol,state,flow_state,src,dst,sport,dport,packets,bytes,timeout,nat:{type,to}|null,reply}]}` (UDP não tem `state`) |
| /observed/ownership | `{classification, conflict, managers:[...], dormant:[...]}` |
| /observed/drift | `{state: IN_SYNC|DRIFT_DETECTED|UNKNOWN, current_sha256, baseline_sha256, collected_at}` |
| /observed/vpn | `{source,openvpn:{clients:[{common_name,real_address,virtual_address,bytes_received,bytes_sent,connected_since,cipher}],certificates:[{common_name,status,expires,revoked_at,serial}]}}` |
| POST /observed/explain | `{src,dst,proto,dport?,in_iface,icmp_type?,ct_state?}` → `{final,uncertain,egress,dnat,snat,stages:[{stage,verdict?,decision?,route?,trace?,chains?:[{base_chain,priority,owner,verdict,steps:[{table,chain,handle,rule,owner,result,detail}]}]}]}` |

## Configuração candidata
GET /configs · POST /configs `{name,comment,from:"empty"|"sample"|"<id>"}` · GET /configs/{id} (inclui `document`) ·
PUT /configs/{id}/document `{document}` · GET|POST /configs/{id}/items/{collection} · PUT|DELETE /configs/{id}/items/{collection}/{item_id} ·
POST /configs/{id}/items/{collection}/reorder `{ids}` — collections: `zones,address_objects,address_groups,services,service_groups,policies,nat,routes` ·
POST /configs/{id}/validate → `{ok,syntax,syntax_output,counts,findings:[{severity,code,message,object_id,related}]}` ·
POST /configs/{id}/simulate `{src,dst,proto,dport,sport?,icmp_type?,in_iface|in_zone,ct_state?}` → `{final_action,reason,ingress_zone,egress_zone,egress_iface,route,chain,matched_policy_id,matched_policy_name,rule_tag,dnat,snat,qos_class,security_profile,logged,steps:[{stage,result,detail}]}` ·
GET /configs/{id}/render → `{text,warnings,rule_count}` · GET /configs/{id}/diff?against={id} → `{diff}` ·
POST /configs/{id}/stage · POST /configs/{id}/apply `{target:"lab:fwc-lab-fw"|"production"}` → produção: **403 ADOPTION_NOT_AUTHORIZED**; LAB indisponível: 503 `LAB_UNAVAILABLE`.

## Usuários e auditoria
GET /roles → `{roles:{ROLE:[perm]}, order:[...]}` · GET /users · POST /users `{username,display_name,password,roles,expires_at?}` ·
PATCH /users/{id} `{display_name?,roles?,disabled?,expires_at?}` · POST /users/{id}/reset-password `{new_password}` ·
POST /users/{id}/revoke-sessions · DELETE /users/{id} ·
GET /audit?limit=&offset=&actor=&action= → `{total,items:[{id,ts,actor,source_ip,action,target,result,reason,before,after}]}` · GET /audit/verify

## Inteligência, topologia, conformidade, LAB, VPN
GET /intel/top?by=src|dst|dport|protocol → `{source,items:[{key,sessions,bytes}]}` ·
GET /intel/geo → `{approximate:true,dataset,items:[{country,sessions,bytes}]}` · GET /intel/asn → `{dataset,items:[{asn,org,country,sessions,bytes}]}` ·
GET /topology → `{nodes:[{id,type,label,data}],edges:[{id,source,target,data:{bps,pps,sessions,drops,health}}]}` ·
GET /compliance/observations → `{items:[{id,family,standard,section,requirement,state,observed,evidence,impact,classification,production_change}]}` ·
GET /compliance/matrix → `{verified_at,items:[...]}` ·
GET /observability/journal · GET /forensics/timeline?limit= → `{items:[{ts,kind,source,summary,data}]}` ·
GET /lab/status → `{available,reason,hard_stops}` · POST /vpn/dry-run `{action:"create"|"revoke",name}` → `{executed:false,steps:[{order,description,command,files,effect}]}`
