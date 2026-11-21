#!/bin/sh
# Remove somente namespaces do LAB (prefixo fwc-lab-). Idempotente.
set -eu
for n in $(ip netns list | awk '{print $1}' | grep '^fwc-lab-' || true); do ip netns del "$n"; done
echo "LAB DOWN"
