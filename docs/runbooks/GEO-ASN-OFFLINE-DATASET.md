# Dataset offline de Geo/ASN

O produto **não baixa nada da Internet**. Enquanto o arquivo não existir, Geo e ASN mostram **NOT_AVAILABLE** (nunca valores inventados),
e os rankings usam apenas sessões observadas.

| Item | Valor |
|---|---|
| Formato | `ip2asn-combined.tsv` (iptoasn.com, licença PDDL): `range_start<TAB>range_end<TAB>AS_number<TAB>country_code<TAB>AS_description` |
| Caminho | `/var/lib/fw-control/datasets/ip2asn-combined.tsv` |
| Dono/permissão | `fw-control:fw-control`, `0640`; diretório `0750` |
| País | do registro do ASN (aproximado — não é geolocalização do IP) |

## Importar (máquina com Internet → firewall)
1. Na máquina com Internet: baixar `ip2asn-combined.tsv.gz` de iptoasn.com e o checksum publicado; conferir `sha256sum`.
2. Descompactar e validar o formato: `awk -F'\t' 'NF<5{bad++} END{print NR, bad+0}' ip2asn-combined.tsv` → `bad` = 0.
3. Copiar para o firewall (scp/pendrive) como `ip2asn-combined.tsv.new`, e gravar metadados:
   `echo "fonte=iptoasn.com data=$(date -I) sha256=$(sha256sum ip2asn-combined.tsv | cut -d' ' -f1)" > ip2asn.meta`.
4. No firewall: `install -o fw-control -g fw-control -m 0640 ip2asn-combined.tsv.new /var/lib/fw-control/datasets/ip2asn-combined.tsv.new`
   e troca atômica: `mv /var/lib/fw-control/datasets/ip2asn-combined.tsv.new /var/lib/fw-control/datasets/ip2asn-combined.tsv`.
5. `systemctl restart fw-control-api` (recarrega o dataset; não afeta o firewall). Conferir Geo/ASN no painel.

## Atualizar
Repetir os passos 1–5 (mensal sugerido). Manter o anterior como `ip2asn-combined.tsv.prev`.

## Rollback
`mv ip2asn-combined.tsv.prev ip2asn-combined.tsv` (ou remover o arquivo → volta a NOT_AVAILABLE) e reiniciar a API.
