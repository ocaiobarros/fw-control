import { useState } from 'react';
import type { ObservedInterfaces } from '../api/types';
import { useApi } from '../hooks/useApi';
import { fmtBps, fmtDate, fmtNum, fmtPps, has } from '../format';
import { AsyncView, PageHeader, StateBadge, Val } from '../components/ui';

export function InterfacesPage() {
  const state = useApi<ObservedInterfaces>('/observed/interfaces', 15_000);
  const [filter, setFilter] = useState('');
  return (
    <div className="page">
      <PageHeader title="Interfaces" source="OBSERVED" />
      <div className="row">
        <label className="field field-inline">
          <span>Filtrar</span>
          <input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="nome, tipo, IP…" />
        </label>
        {state.data && <span className="muted small">Coletado {fmtDate(state.data.collected_at)}</span>}
      </div>
      <AsyncView state={state} isEmpty={(d) => d.items.length === 0} emptyText="Nenhuma interface observada.">
        {(d) => {
          const q = filter.trim().toLowerCase();
          const items = q
            ? d.items.filter((i) => [i.name, i.kind ?? '', ...i.ipv4, ...i.ipv6, i.mac ?? ''].join(' ').toLowerCase().includes(q))
            : d.items;
          return (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Nome</th>
                    <th scope="col">Tipo</th>
                    <th scope="col">Estado</th>
                    <th scope="col">Velocidade / duplex</th>
                    <th scope="col">MTU</th>
                    <th scope="col">MAC</th>
                    <th scope="col">IPv4</th>
                    <th scope="col">IPv6</th>
                    <th scope="col">RX</th>
                    <th scope="col">TX</th>
                    <th scope="col">Erros (rx/tx)</th>
                    <th scope="col">Drops (rx/tx)</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((i) => (
                    <tr key={i.name}>
                      <th scope="row" className="mono">
                        {i.name}
                        {i.parent ? <div className="small muted">pai: {i.parent}{has(i.vlan_id) ? ` · VLAN ${i.vlan_id}` : ''}</div> : null}
                      </th>
                      <td>{i.kind ?? '—'}</td>
                      <td>
                        <StateBadge state={i.state} />
                      </td>
                      <td>
                        {has(i.speed_mbps) ? `${fmtNum(i.speed_mbps)} Mb/s` : <Val text={fmtNum(i.speed_mbps)} />}
                        {i.duplex ? ` · ${i.duplex}` : ''}
                      </td>
                      <td className="num">
                        <Val text={fmtNum(i.mtu)} />
                      </td>
                      <td className="mono">{i.mac ?? '—'}</td>
                      <td className="mono">{i.ipv4.length ? i.ipv4.join(', ') : '—'}</td>
                      <td className="mono small">{i.ipv6.length ? i.ipv6.join(', ') : '—'}</td>
                      <td className="num">
                        <Val text={fmtBps(i.rx_bps)} />
                        <div className="small muted">
                          <Val text={fmtPps(i.rx_pps)} />
                        </div>
                      </td>
                      <td className="num">
                        <Val text={fmtBps(i.tx_bps)} />
                        <div className="small muted">
                          <Val text={fmtPps(i.tx_pps)} />
                        </div>
                      </td>
                      <td className={`num ${(i.rx_errors ?? 0) + (i.tx_errors ?? 0) > 0 ? 'warn-text' : ''}`}>
                        <Val text={fmtNum(i.rx_errors)} /> / <Val text={fmtNum(i.tx_errors)} />
                      </td>
                      <td className={`num ${(i.rx_dropped ?? 0) + (i.tx_dropped ?? 0) > 0 ? 'warn-text' : ''}`}>
                        <Val text={fmtNum(i.rx_dropped)} /> / <Val text={fmtNum(i.tx_dropped)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }}
      </AsyncView>
    </div>
  );
}
