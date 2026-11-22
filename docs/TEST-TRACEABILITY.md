# TEST TRACEABILITY

> Gerado a partir dos testes do repositório (2026-11-21, 0.1.17). Backend 132 · Frontend 40 · Browser 1 (42 rotas).

| REQ-ID | TEST-ID | SOURCE | EXPECTED | STATUS |
|---|---|---|---|---|
| P0-01..04, E-01, E-02 | `test_accounting.py::test_parse_conntrack_off_has_no_counters` | backend | parse conntrack off has no counters | PASS |
| P0-01..04, E-01, E-02 | `test_accounting.py::test_parse_conntrack_on_sums_both_directions` | backend | parse conntrack on sums both directions | PASS |
| P0-01..04, E-01, E-02 | `test_accounting.py::test_parse_sysctl_is_keyed_not_positional` | backend | parse sysctl is keyed not positional | PASS |
| P0-01..04, E-01, E-02 | `test_accounting.py::test_state_off_from_sysctl` | backend | state off from sysctl | PASS |
| P0-01..04, E-01, E-02 | `test_accounting.py::test_state_on_from_sysctl` | backend | state on from sysctl | PASS |
| P0-01..04, E-01, E-02 | `test_accounting.py::test_state_unknown_without_sysctl_and_counters` | backend | state unknown without sysctl and counters | PASS |
| P0-01..04, E-01, E-02 | `test_accounting.py::test_state_on_inferred_from_samples_when_sysctl_missing` | backend | state on inferred from samples when sysctl missing | PASS |
| P0-01..04, E-01, E-02 | `test_accounting.py::test_state_on_but_flows_predate_acct_is_not_available` | backend | state on but flows predate acct is not available | PASS |
| P0-01..04, E-01, E-02 | `test_accounting.py::test_aggregate_off_ranks_by_sessions_and_bytes_none` | backend | aggregate off ranks by sessions and bytes none | PASS |
| P0-01..04, E-01, E-02 | `test_accounting.py::test_aggregate_on_ranks_by_bytes` | backend | aggregate on ranks by bytes | PASS |
| P0-01..04, E-01, E-02 | `test_accounting.py::test_api_accounting_and_top` | backend | api accounting and top | PASS |
| segurança da API (auth/MFA/CSRF/RBAC/auditoria) | `test_api.py::test_no_default_password_and_bootstrap_hash_only` | backend | no default password and bootstrap hash only | PASS |
| segurança da API (auth/MFA/CSRF/RBAC/auditoria) | `test_api.py::test_full_auth_flow_mfa_csrf_and_session_invalidation` | backend | full auth flow mfa csrf and session invalidation | PASS |
| segurança da API (auth/MFA/CSRF/RBAC/auditoria) | `test_api.py::test_security_headers_and_rate_limit` | backend | security headers and rate limit | PASS |
| segurança da API (auth/MFA/CSRF/RBAC/auditoria) | `test_api.py::test_rbac_hierarchy_and_last_super_admin` | backend | rbac hierarchy and last super admin | PASS |
| segurança da API (auth/MFA/CSRF/RBAC/auditoria) | `test_api.py::test_candidate_lifecycle_gate_and_audit` | backend | candidate lifecycle gate and audit | PASS |
| segurança da API (auth/MFA/CSRF/RBAC/auditoria) | `test_api.py::test_append_only_audit` | backend | append only audit | PASS |
| segurança da API (auth/MFA/CSRF/RBAC/auditoria) | `test_api.py::test_observed_readonly_endpoints` | backend | observed readonly endpoints | PASS |
| segurança da API (auth/MFA/CSRF/RBAC/auditoria) | `test_api.py::test_review3_reauth_requires_totp` | backend | review3 reauth requires totp | PASS |
| segurança da API (auth/MFA/CSRF/RBAC/auditoria) | `test_api.py::test_review4_no_password_oracle_while_locked_and_mfa_failures_count` | backend | review4 no password oracle while locked and mfa failures count | PASS |
| segurança da API (auth/MFA/CSRF/RBAC/auditoria) | `test_api.py::test_review2_forged_forwarding_headers_ignored` | backend | review2 forged forwarding headers ignored | PASS |
| segurança da API (auth/MFA/CSRF/RBAC/auditoria) | `test_api.py::test_review8_self_reset_blocked` | backend | review8 self reset blocked | PASS |
| segurança da API (auth/MFA/CSRF/RBAC/auditoria) | `test_api.py::test_review9_expiry_validated_and_enforced` | backend | review9 expiry validated and enforced | PASS |
| segurança da API (auth/MFA/CSRF/RBAC/auditoria) | `test_api.py::test_review10_trailing_newline_rejected` | backend | review10 trailing newline rejected | PASS |
| segurança da API (auth/MFA/CSRF/RBAC/auditoria) | `test_api.py::test_review6_ids_validated` | backend | review6 ids validated | PASS |
| segurança da API (auth/MFA/CSRF/RBAC/auditoria) | `test_api.py::test_review5_render_explosion_bounded` | backend | review5 render explosion bounded | PASS |
| segurança da API (auth/MFA/CSRF/RBAC/auditoria) | `test_api.py::test_review11_helper_output_bounded` | backend | review11 helper output bounded | PASS |
| D-01..D-05 | `test_audit_ip.py::test_proxy_chain_and_mfa_enroll_ip` | backend | proxy chain and mfa enroll ip | PASS |
| D-01..D-05 | `test_audit_ip.py::test_untrusted_peer_cannot_spoof` | backend | untrusted peer cannot spoof | PASS |
| LAB (broker de escrita, não instalado) | `test_broker_write.py::test_production_target_impossible` | backend | production target impossible | PASS |
| LAB (broker de escrita, não instalado) | `test_broker_write.py::test_apply_confirm_and_rollback` | backend | apply confirm and rollback | PASS |
| LAB (broker de escrita, não instalado) | `test_broker_write.py::test_verify_failure_rolls_back` | backend | verify failure rolls back | PASS |
| LAB (broker de escrita, não instalado) | `test_broker_write.py::test_invalid_syntax_never_applied` | backend | invalid syntax never applied | PASS |
| C-01..C-04, F-01, F-02 | `test_compliance_rules.py::test_rfc4787_req5_udp_timeout_30s_is_potential_deviation` | backend | rfc4787 req5 udp timeout 30s is potential deviation | PASS |
| C-01..C-04, F-01, F-02 | `test_compliance_rules.py::test_fw03_no_pass_without_block` | backend | fw03 no pass without block | PASS |
| C-01..C-04, F-01, F-02 | `test_compliance_rules.py::test_ovpn_derived_from_observed_config` | backend | ovpn derived from observed config | PASS |
| C-01..C-04, F-01, F-02 | `test_compliance_rules.py::test_gate_catalog_unique_and_future_marked` | backend | gate catalog unique and future marked | PASS |
| modelo/compilador/analisador | `test_core.py::test_gate_is_closed` | backend | gate is closed | PASS |
| modelo/compilador/analisador | `test_core.py::test_model_rejects_garbage` | backend | model rejects garbage | PASS |
| modelo/compilador/analisador | `test_core.py::test_render_has_correlation_tags_and_atomic_replace` | backend | render has correlation tags and atomic replace | PASS |
| modelo/compilador/analisador | `test_core.py::test_comment_injection_is_neutralised` | backend | comment injection is neutralised | PASS |
| modelo/compilador/analisador | `test_core.py::test_lab_document_valid_and_syntax_pass` | backend | lab document valid and syntax pass | PASS |
| modelo/compilador/analisador | `test_core.py::test_shadow_detection` | backend | shadow detection | PASS |
| modelo/compilador/analisador | `test_core.py::test_duplicate_detection` | backend | duplicate detection | PASS |
| modelo/compilador/analisador | `test_core.py::test_management_lockout_detected` | backend | management lockout detected | PASS |
| modelo/compilador/analisador | `test_core.py::test_nat_collision` | backend | nat collision | PASS |
| modelo/compilador/analisador | `test_core.py::test_icmpv6_essentials_warning` | backend | icmpv6 essentials warning | PASS |
| modelo/compilador/analisador | `test_core.py::test_simulator` | backend | simulator | PASS |
| modelo/compilador/analisador | `test_core.py::test_hairpin_and_masquerade` | backend | hairpin and masquerade | PASS |
| modelo/compilador/analisador | `test_core.py::test_lockout_analysis_decisions` | backend | lockout analysis decisions | PASS |
| modelo/compilador/analisador | `test_core.py::test_cli_create_admin` | backend | cli create admin | PASS |
| modelo/compilador/analisador | `test_core.py::test_cli_write_commands_run_as_service_user` | backend | cli write commands run as service user | PASS |
| P0-05, P0-07, P0-08, P0-09 | `test_drift.py::test_parse_objects` | backend | parse objects | PASS |
| P0-05, P0-07, P0-08, P0-09 | `test_drift.py::test_known_manager_rewrite_is_expected` | backend | known manager rewrite is expected | PASS |
| P0-05, P0-07, P0-08, P0-09 | `test_drift.py::test_static_manager_change_is_unexpected_with_before_after` | backend | static manager change is unexpected with before after | PASS |
| P0-05, P0-07, P0-08, P0-09 | `test_drift.py::test_unknown_owner` | backend | unknown owner | PASS |
| P0-05, P0-07, P0-08, P0-09 | `test_drift.py::test_same_drift_repeated_is_deduplicated` | backend | same drift repeated is deduplicated | PASS |
| P0-05, P0-07, P0-08, P0-09 | `test_drift.py::test_drift_resolved_when_back_to_baseline` | backend | drift resolved when back to baseline | PASS |
| P0-05, P0-07, P0-08, P0-09 | `test_drift.py::test_multiple_different_drifts_are_separate_groups` | backend | multiple different drifts are separate groups | PASS |
| P0-05, P0-07, P0-08, P0-09 | `test_drift.py::test_rule_reorder_detected` | backend | rule reorder detected | PASS |
| P0-05, P0-07, P0-08, P0-09 | `test_drift.py::test_route_change_attribution` | backend | route change attribution | PASS |
| P0-10, P0-11 | `test_health.py::test_ownership_conflict_is_manageability_not_dataplane` | backend | ownership conflict is manageability not dataplane | PASS |
| P0-10, P0-11 | `test_health.py::test_drift_only_affects_manageability` | backend | drift only affects manageability | PASS |
| P0-10, P0-11 | `test_health.py::test_missing_default_route_is_dataplane_critical` | backend | missing default route is dataplane critical | PASS |
| P0-10, P0-11 | `test_health.py::test_link_without_carrier_is_attention_not_failure` | backend | link without carrier is attention not failure | PASS |
| P0-10, P0-11 | `test_health.py::test_unobserved_is_unknown_never_operational` | backend | unobserved is unknown never operational | PASS |
| P0 (helper somente leitura), B-06, VPN AD | `test_helper.py::test_ops_are_enumerated_and_read_only` | backend | ops are enumerated and read only | PASS |
| P0 (helper somente leitura), B-06, VPN AD | `test_helper.py::test_unknown_op_and_extra_fields_rejected` | backend | unknown op and extra fields rejected | PASS |
| P0 (helper somente leitura), B-06, VPN AD | `test_helper.py::test_bad_op` | backend | bad op | PASS |
| P0 (helper somente leitura), B-06, VPN AD | `test_helper.py::test_openvpn_parsers` | backend | openvpn parsers | PASS |
| B-01..B-06 | `test_hostlog.py::test_parse_handles_bytes_and_kernel` | backend | parse handles bytes and kernel | PASS |
| B-01..B-06 | `test_hostlog.py::test_ring_dedup_and_query` | backend | ring dedup and query | PASS |
| B-01..B-06 | `test_hostlog.py::test_limits_are_bounded` | backend | limits are bounded | PASS |
| P1-06/P1-07 (ownership/opaque) | `test_importer.py::test_ownership_conflict_detected` | backend | ownership conflict detected | PASS |
| P1-06/P1-07 (ownership/opaque) | `test_importer.py::test_opaque_never_rendered_as_equivalent` | backend | opaque never rendered as equivalent | PASS |
| P1-06/P1-07 (ownership/opaque) | `test_importer.py::test_roundtrip_custom_tables_equivalent` | backend | roundtrip custom tables equivalent | PASS |
| P1-06/P1-07 (ownership/opaque) | `test_importer.py::test_production_path` | backend | production path | PASS |
| VPN AD / helper LDAP | `test_ldap_helper.py::test_classify_states` | backend | classify states | PASS |
| VPN AD / helper LDAP | `test_ldap_helper.py::test_validate_config` | backend | validate config | PASS |
| VPN AD / helper LDAP | `test_ldap_helper.py::test_wrong_password_keeps_current` | backend | wrong password keeps current | PASS |
| VPN AD / helper LDAP | `test_ldap_helper.py::test_good_password_replaced_atomically` | backend | good password replaced atomically | PASS |
| VPN AD / helper LDAP | `test_ldap_helper.py::test_no_credential_file_state` | backend | no credential file state | PASS |
| VPN AD / helper LDAP | `test_ldap_helper.py::test_dispatch_rejects_extra_fields_and_newlines` | backend | dispatch rejects extra fields and newlines | PASS |
| P1-09..P1-15 | `test_network_view.py::test_zones_inferred_with_evidence` | backend | zones inferred with evidence | PASS |
| P1-09..P1-15 | `test_network_view.py::test_wan_and_down_interface_explained` | backend | wan and down interface explained | PASS |
| P1-09..P1-15 | `test_network_view.py::test_internal_networks_dns_dhcp_and_interception` | backend | internal networks dns dhcp and interception | PASS |
| P1-09..P1-15 | `test_network_view.py::test_link_watch_dormant_never_executed` | backend | link watch dormant never executed | PASS |
| P3-03, P3-04, I-01, I-03 | `test_p3_geo.py::test_create_dry_run_matches_procedure_and_executes_nothing` | backend | create dry run matches procedure and executes nothing | PASS |
| P3-03, P3-04, I-01, I-03 | `test_p3_geo.py::test_revoke_dry_run_crl_and_disconnect_on_cert_instance_only` | backend | revoke dry run crl and disconnect on cert instance only | PASS |
| P3-03, P3-04, I-01, I-03 | `test_p3_geo.py::test_asn_dataset_absent_is_not_available` | backend | asn dataset absent is not available | PASS |
| pacote/hardening | `test_packaging.py::test_install_scripts_never_touch_network` | backend | install scripts never touch network | PASS |
| pacote/hardening | `test_packaging.py::test_units_bind_loopback_and_have_no_caps_except_helper` | backend | units bind loopback and have no caps except helper | PASS |
| pacote/hardening | `test_packaging.py::test_deb_excludes_write_broker` | backend | deb excludes write broker | PASS |
| pacote/hardening | `test_packaging.py::test_proxy_headers_hardening` | backend | proxy headers hardening | PASS |
| pacote/hardening | `test_packaging.py::test_runtime_dir_traversable_by_service_group` | backend | collector (user fw-control) must traverse /run/fw-control to reach the helper socket (foun | PASS |
| P1-03..P1-08, P0-12/P0-14 (família de rota) | `test_rules_view.py::test_evaluation_order_preserved` | backend | evaluation order preserved | PASS |
| P1-03..P1-08, P0-12/P0-14 (família de rota) | `test_rules_view.py::test_stable_ids_unique_and_not_positional` | backend | stable ids unique and not positional | PASS |
| P1-03..P1-08, P0-12/P0-14 (família de rota) | `test_rules_view.py::test_counters_never_invented` | backend | counters never invented | PASS |
| P1-03..P1-08, P0-12/P0-14 (família de rota) | `test_rules_view.py::test_opaque_rules_keep_raw_and_reason` | backend | opaque rules keep raw and reason | PASS |
| P1-03..P1-08, P0-12/P0-14 (família de rota) | `test_rules_view.py::test_default_policies_netfilter_semantics` | backend | default policies netfilter semantics | PASS |
| P1-03..P1-08, P0-12/P0-14 (família de rota) | `test_rules_view.py::test_human_fields_and_interfaces` | backend | human fields and interfaces | PASS |
| P1-03..P1-08, P0-12/P0-14 (família de rota) | `test_rules_view.py::test_route_family_from_address` | backend | P0-12/14: rota IPv6 listada junto das IPv4 (ex.: default via fe80:: proto ra) deve ser fam | PASS |
| FROZEN (SD-WAN) | `test_sdwan.py::test_quorum_blackhole_dns` | backend | quorum blackhole dns | PASS |
| FROZEN (SD-WAN) | `test_sdwan.py::test_single_target_probe_set_rejected` | backend | single target probe set rejected | PASS |
| FROZEN (SD-WAN) | `test_sdwan.py::test_jitter_formula_ipdv` | backend | jitter formula ipdv | PASS |
| FROZEN (SD-WAN) | `test_sdwan.py::test_hysteresis_no_flap_on_single_loss` | backend | hysteresis no flap on single loss | PASS |
| FROZEN (SD-WAN) | `test_sdwan.py::test_steering_prefers_low_jitter_and_explains` | backend | steering prefers low jitter and explains | PASS |
| FROZEN (SD-WAN) | `test_sdwan.py::test_unmeasured_never_fakes_numbers` | backend | unmeasured never fakes numbers | PASS |
| FROZEN (SD-WAN) | `test_sdwan.py::test_effective_weights_capacity_and_maintenance` | backend | effective weights capacity and maintenance | PASS |
| FROZEN (SD-WAN) | `test_sdwan.py::test_network_validation` | backend | network validation | PASS |
| FROZEN (SD-WAN) | `test_sdwan.py::test_plan_avoids_tailscale_and_is_not_applied` | backend | plan avoids tailscale and is not applied | PASS |
| VPN AD (CHG-003) | `test_vpn_ad.py::test_events_extraction_and_reasons` | backend | events extraction and reasons | PASS |
| VPN AD (CHG-003) | `test_vpn_ad.py::test_sessions_and_ip_to_user_mapping` | backend | sessions and ip to user mapping | PASS |
| VPN AD (CHG-003) | `test_vpn_ad.py::test_ldap_members_parse` | backend | ldap members parse | PASS |
| VPN AD (CHG-003) | `test_vpn_ad.py::test_disconnect_only_7506_and_validates_user` | backend | disconnect only 7506 and validates user | PASS |
| P3-01, UX-VPN | `test_vpn_view.py::test_sanitizer_never_leaks_secrets` | backend | sanitizer never leaks secrets | PASS |
| P3-01, UX-VPN | `test_vpn_view.py::test_x509_and_crl_parsers` | backend | x509 and crl parsers | PASS |
| P3-01, UX-VPN | `test_vpn_view.py::test_client_status_derivation` | backend | client status derivation | PASS |
| P3-01, UX-VPN | `test_vpn_view.py::test_missing_sources_are_unknown_not_empty` | backend | missing sources are unknown not empty | PASS |
| UI | `components/__tests__/ApplyModal.test.tsx` | frontend | production apply is ALWAYS disabled | PASS |
| UI | `components/__tests__/ApplyModal.test.tsx` | frontend | requires a reason before applying to the LAB | PASS |
| UI | `components/__tests__/ApplyModal.test.tsx` | frontend | BLOCK_APPLY blocks with the exact message | PASS |
| UI | `components/__tests__/ApplyModal.test.tsx` | frontend | HIGH_RISK requires reinforced confirmation | PASS |
| UI | `design-system/__tests__/StatusBadge.test.tsx` | frontend | missing status renders UNKNOWN, never a blank | PASS |
| UI | `design-system/__tests__/StatusBadge.test.tsx` | frontend | maps BLOCK_APPLY to critical tone | PASS |
| UI | `design-system/__tests__/StatusBadge.test.tsx` | frontend | source badges are explicit | PASS |
| UI | `features/firewall/__tests__/RuleBuilder.test.tsx` | frontend | shows FROM/SOURCE/TO/DESTINATION/SERVICE/ACTION | PASS |
| UI | `features/firewall/__tests__/RuleBuilder.test.tsx` | frontend | explains DROP vs REJECT when DROP is chosen | PASS |
| UI | `features/firewall/__tests__/RuleBuilder.test.tsx` | frontend | object picker finds by partial text | PASS |
| UX-FW §20/§103-105 | `features/firewall/workspace/__tests__/shared.test.ts` | frontend | IP dentro de CIDR, intervalo e negação | PASS |
| UX-FW §20/§103-105 | `features/firewall/workspace/__tests__/shared.test.ts` | frontend | porta em lista e intervalo | PASS |
| UX-FW §20/§103-105 | `features/firewall/workspace/__tests__/shared.test.ts` | frontend | filtra preservando a ordem de avaliação | PASS |
| P0-02/03, E-01/02 | `features/intel/__tests__/accounting.test.tsx` | frontend | ctBytes never renders 0 B for unknown | PASS |
| P0-02/03, E-01/02 | `features/intel/__tests__/accounting.test.tsx` | frontend | acct OFF: aviso, ranking por sessões, bytes indisponível e N/A | PASS |
| P0-02/03, E-01/02 | `features/intel/__tests__/accounting.test.tsx` | frontend | acct ON: sem aviso e ranking por bytes disponível | PASS |
| P0-10/11, dashboard | `features/overview/__tests__/derive.test.ts` | frontend | soma interfaces exceto lo | PASS |
| P0-10/11, dashboard | `features/overview/__tests__/derive.test.ts` | frontend | amostra sem taxas vira null (gap), nunca 0 | PASS |
| P0-10/11, dashboard | `features/overview/__tests__/derive.test.ts` | frontend | filtra por interface e por janela | PASS |
| P0-10/11, dashboard | `features/overview/__tests__/derive.test.ts` | frontend | drops: sem amostra => null | PASS |
| P0-10/11, dashboard | `features/overview/__tests__/derive.test.ts` | frontend | conflito de ownership é ATTENTION, não crítico | PASS |
| P0-10/11, dashboard | `features/overview/__tests__/derive.test.ts` | frontend | falha crítica do data plane vem primeiro | PASS |
| P0-10/11, dashboard | `features/overview/__tests__/derive.test.ts` | frontend | accounting OFF e stream offline aparecem; checagem informativa não | PASS |
| P0-10/11, dashboard | `features/overview/__tests__/derive.test.ts` | frontend | conntrack ≥ 90% é crítico | PASS |
| P0-10/11, dashboard | `features/overview/__tests__/derive.test.ts` | frontend | agrupa repetições consecutivas com contagem e primeiro/último | PASS |
| P0-10/11, dashboard | `features/overview/__tests__/derive.test.ts` | frontend | 2026-11-21T20:00:00Z | PASS |
| P0-10/11, dashboard | `features/overview/__tests__/derive.test.ts` | frontend | 2026-11-21T20:01:00Z | PASS |
| P0-10/11, dashboard | `features/overview/__tests__/derive.test.ts` | frontend | 2026-11-21T20:02:00Z | PASS |
| P0-10/11, dashboard | `features/overview/__tests__/derive.test.ts` | frontend | 2026-11-21T19:00:00Z | PASS |
| P0-07, A-01 | `features/security/incidents/__tests__/DiffView.test.tsx` | frontend | mostra regras removidas/adicionadas por objeto e reordenação | PASS |
| P0-07, A-01 | `features/security/incidents/__tests__/DiffView.test.tsx` | frontend | explica quando o BEFORE não existe | PASS |
| UI | `schemas/__tests__/schemas.test.ts` | frontend | accepts transit /30 with a routed block that does not contain the gateway | PASS |
| UI | `schemas/__tests__/schemas.test.ts` | frontend | STATIC requires a gateway inside the transit network | PASS |
| UI | `schemas/__tests__/schemas.test.ts` | frontend | MSS CUSTOM above MTU-40 is rejected | PASS |
| UI | `schemas/__tests__/schemas.test.ts` | frontend | VLAN id range 1–4094 | PASS |
| UI | `schemas/__tests__/schemas.test.ts` | frontend | probe set never depends on a single external target | PASS |
| UI | `schemas/__tests__/schemas.test.ts` | frontend | parses port lists and rejects bad ranges | PASS |
| UI | `schemas/__tests__/schemas.test.ts` | frontend | reports the SOURCE of an overlap | PASS |
| Q-02, P0-03, todas as telas | `frontend/e2e/visual-qualification.spec.ts` | browser (pacote instalado) | 42 rotas, console/HTTP/"0 B"/empty genérico | PASS |
