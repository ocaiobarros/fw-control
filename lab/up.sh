#!/bin/sh
# FIREWALL CONTROL — LAB funcional (idempotente). Topologia:
#   fwc-lab-wan --veth-- fwc-lab-fw --veth-- fwc-lab-lan
#                             \--veth-- fwc-lab-dmz
# Todos os veth são criados DENTRO dos namespaces (ip -n); nada é criado no namespace raiz.
# HS-1: exige o módulo veth JÁ carregado. Este script NUNCA carrega módulos (recusa e sai).
set -eu
[ "$(id -u)" = 0 ] || { echo "requer root"; exit 1; }
[ -d /sys/module/veth ] || { echo "HARD_STOP_MODULE_REQUIRED: veth não carregado (autorização do owner necessária)"; exit 3; }
NS="fwc-lab-wan fwc-lab-fw fwc-lab-lan fwc-lab-dmz"
for n in $NS; do ip netns list | grep -qw "$n" || ip netns add "$n"; ip -n "$n" link set lo up; done
mk() { # ns1 if1 ns2 if2
  ip -n "$1" link show "$2" >/dev/null 2>&1 || ip -n "$1" link add "$2" type veth peer name "$4" netns "$3"
  ip -n "$1" link set "$2" up; ip -n "$3" link set "$4" up; }
mk fwc-lab-fw wan0 fwc-lab-wan up0
mk fwc-lab-fw lan0 fwc-lab-lan eth0
mk fwc-lab-fw dmz0 fwc-lab-dmz eth0
a() { ip -n "$1" addr replace "$3" dev "$2"; }
a fwc-lab-fw wan0 203.0.113.2/30; a fwc-lab-wan up0 203.0.113.1/30
a fwc-lab-fw lan0 10.10.0.1/24;   a fwc-lab-lan eth0 10.10.0.5/24
a fwc-lab-fw dmz0 10.20.0.1/24;   a fwc-lab-dmz eth0 10.20.0.10/24
a fwc-lab-fw wan0 2001:db8:ff::2/64; a fwc-lab-wan up0 2001:db8:ff::1/64
a fwc-lab-fw lan0 fd10:10::1/64;     a fwc-lab-lan eth0 fd10:10::5/64
a fwc-lab-fw dmz0 fd20:20::1/64;     a fwc-lab-dmz eth0 fd20:20::10/64
ip -n fwc-lab-lan route replace default via 10.10.0.1; ip -n fwc-lab-dmz route replace default via 10.20.0.1
ip -n fwc-lab-lan -6 route replace default via fd10:10::1; ip -n fwc-lab-dmz -6 route replace default via fd20:20::1
ip -n fwc-lab-fw route replace default via 203.0.113.1
# sysctls DENTRO do netns do LAB (per-netns); nunca no namespace raiz
ip netns exec fwc-lab-fw sysctl -qw net.ipv4.ip_forward=1 net.ipv6.conf.all.forwarding=1
echo "LAB UP: $NS"
