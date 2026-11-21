#!/bin/bash
# CHG-002 rollback: volta exatamente ao estado anterior (localiza as regras pelo comentario fwc:)
set -u
h() { nft -a list chain ip "$1" "$2" | grep -F "comment \"$3\"" | sed -n 's/.*# handle \([0-9]*\)$/\1/p' | head -1; }
A=$(h mooo_emerg emerg_fwd fwc:C-FW-02); B=$(h mooo_input input fwc:C-LOG-01); C=$(h mooo_input input fwc:C-LOG-01-drop)
{
 [ -n "$A" ] && echo "delete rule ip mooo_emerg emerg_fwd handle $A"
 [ -n "$B" ] && echo "replace rule ip mooo_input input handle $B iifname \"enp3s0\" counter log prefix \"mooo-input-wan-drop \" drop"
 [ -n "$C" ] && echo "delete rule ip mooo_input input handle $C"
} > /run/chg002-rollback.nft
[ -s /run/chg002-rollback.nft ] && nft -f /run/chg002-rollback.nft && logger -t chg002 "ROLLBACK aplicado" && echo rolled-back
