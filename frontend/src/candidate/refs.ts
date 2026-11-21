import type { ConfigDocument } from '../api/types';
import type { Option } from '../design-system';

// Option lists built from the candidate document (object pickers, dropdowns).
export const zoneOptions = (d?: ConfigDocument, withSelf = false): Option[] => [
  ...(withSelf ? [{ value: 'SELF', label: 'SELF (o próprio firewall)' }] : []),
  ...(d?.zones ?? []).map((z) => ({ value: z.name, label: `${z.name}${z.interfaces.length ? ` (${z.interfaces.join(', ')})` : ''}` })),
];
export const addrOptions = (d?: ConfigDocument): Option[] => [
  ...(d?.address_objects ?? []).map((o) => ({ value: o.id, label: `${o.name} — ${o.value}` })),
  ...(d?.address_groups ?? []).map((g) => ({ value: g.id, label: `${g.name} (grupo, ${g.members.length})` })),
];
export const serviceOptions = (d?: ConfigDocument): Option[] => [
  ...(d?.services ?? []).map((s) => ({
    value: s.id,
    label: `${s.name} — ${s.protocol}${s.ports.length ? `/${s.ports.map((p) => (p.start === p.end ? p.start : `${p.start}-${p.end}`)).join(',')}` : ''}`,
  })),
  ...(d?.service_groups ?? []).map((g) => ({ value: g.id, label: `${g.name} (grupo)` })),
];
export const linkOptions = (d?: ConfigDocument): Option[] => (d?.wan_links ?? []).map((l) => ({ value: l.id, label: `${l.name} (${l.interface})` }));
export const probeSetOptions = (d?: ConfigDocument): Option[] => (d?.probe_sets ?? []).map((p) => ({ value: p.id, label: p.name }));
export const groupOptions = (d?: ConfigDocument): Option[] => (d?.link_groups ?? []).map((g) => ({ value: g.id, label: `${g.name} (${g.kind})` }));

export function nameOf(d: ConfigDocument | undefined, id: string): string {
  if (!d) return id;
  const all = [...d.address_objects, ...d.address_groups, ...d.services, ...d.service_groups, ...d.wan_links, ...d.link_groups, ...d.probe_sets];
  return all.find((x) => x.id === id)?.name ?? id;
}

/** Existing prefixes in the candidate, labelled with their owner (for overlap detection, §350). */
export function existingPrefixes(d?: ConfigDocument, excludeId?: string): { label: string; cidr: string }[] {
  if (!d) return [];
  const out: { label: string; cidr: string }[] = [];
  for (const l of d.wan_links) if (l.id !== excludeId && l.ipv4_address) out.push({ label: `WAN ${l.name}`, cidr: l.ipv4_address });
  for (const l of d.wan_links) for (const b of l.additional_blocks) if (l.id !== excludeId) out.push({ label: `bloco de ${l.name}`, cidr: b });
  for (const v of d.vlans) if (v.id !== excludeId && v.ipv4) out.push({ label: `VLAN ${v.name}`, cidr: v.ipv4 });
  for (const n of d.lan_networks) if (n.id !== excludeId && n.ipv4_cidr) out.push({ label: `LAN ${n.name}`, cidr: n.ipv4_cidr });
  for (const [ifn, cidrs] of Object.entries(d.settings.interface_addresses)) for (const c of cidrs) out.push({ label: `interface ${ifn}`, cidr: c });
  return out;
}
