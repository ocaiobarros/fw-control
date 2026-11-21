import type { ConfigDocument } from '../api/types';
import type { Option } from './CollectionEditor';

export interface RefOptions {
  zones: Option[];
  zonesWithSelf: Option[];
  addrs: Option[];
  services: Option[];
  serviceObjects: Option[];
  addrObjects: Option[];
}

/** Option lists for reference fields, built from the candidate document. */
export function refOptions(doc: ConfigDocument | undefined): RefOptions {
  const zones = (doc?.zones ?? []).map((z) => ({ value: z.name, label: z.name }));
  const addrObjects = (doc?.address_objects ?? []).map((o) => ({ value: o.id, label: `${o.name} (${o.value})` }));
  const addrGroups = (doc?.address_groups ?? []).map((g) => ({ value: g.id, label: `${g.name} [grupo]` }));
  const serviceObjects = (doc?.services ?? []).map((s) => ({ value: s.id, label: `${s.name} (${s.protocol})` }));
  const serviceGroups = (doc?.service_groups ?? []).map((g) => ({ value: g.id, label: `${g.name} [grupo]` }));
  return {
    zones,
    zonesWithSelf: [{ value: 'SELF', label: 'SELF (o próprio firewall)' }, ...zones],
    addrs: [...addrObjects, ...addrGroups],
    services: [...serviceObjects, ...serviceGroups],
    serviceObjects,
    addrObjects,
  };
}
