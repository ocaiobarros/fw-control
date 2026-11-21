import { useEffect, useState, type FormEvent } from 'react';
import { qs } from '../api/client';
import type { ObservedSession, ObservedSessions } from '../api/types';
import { useApi } from '../hooks/useApi';
import { fmtBytes, fmtDate, fmtNum, has } from '../format';
import { AsyncView, Badge, PageHeader, Pagination, Val } from '../components/ui';

const LIMIT = 50;

function StateCell({ s }: { s: ObservedSession }) {
  const proto = s.protocol.toLowerCase();
  if (proto === 'tcp') return s.state ? <Badge tone={s.state === 'ESTABLISHED' ? 'ok' : 'neutral'}>{s.state}</Badge> : <Val text="sem dados" />;
  // UDP/ICMP have no TCP state: show the conntrack flow state
  return (
    <span title="Protocolo sem estado TCP: estado do fluxo no conntrack">
      fluxo: {s.flow_state ?? <Val text="sem dados" />}
    </span>
  );
}

function endpoint(addr: string, port: number | null | undefined) {
  if (!has(port)) return addr;
  return addr.includes(':') ? `[${addr}]:${port}` : `${addr}:${port}`;
}

export function SessionsPage() {
  const [offset, setOffset] = useState(0);
  const [q, setQ] = useState('');
  const [protocol, setProtocol] = useState('');
  const [nat, setNat] = useState('');
  const [applied, setApplied] = useState({ q: '', protocol: '', nat: '' });

  useEffect(() => setOffset(0), [applied]);

  const path = `/observed/sessions${qs({ limit: LIMIT, offset, q: applied.q, protocol: applied.protocol, nat: applied.nat })}`;
  const state = useApi<ObservedSessions>(path);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setApplied({ q: q.trim(), protocol, nat });
  };

  return (
    <div className="page">
      <PageHeader title="Sessões" source="OBSERVED" />
      <form className="filters" onSubmit={submit} role="search">
        <label className="field field-inline">
          <span>Busca</span>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="IP, porta…" />
        </label>
        <label className="field field-inline">
          <span>Protocolo</span>
          <select value={protocol} onChange={(e) => setProtocol(e.target.value)}>
            <option value="">todos</option>
            <option value="tcp">TCP</option>
            <option value="udp">UDP</option>
            <option value="icmp">ICMP</option>
            <option value="icmpv6">ICMPv6</option>
          </select>
        </label>
        <label className="field field-inline">
          <span>NAT</span>
          <select value={nat} onChange={(e) => setNat(e.target.value)}>
            <option value="">todas</option>
            <option value="snat">com SNAT</option>
            <option value="dnat">com DNAT</option>
            <option value="none">sem NAT</option>
          </select>
        </label>
        <button type="submit" className="btn btn-primary">
          Filtrar
        </button>
        <button type="button" className="btn" onClick={state.reload}>
          Atualizar
        </button>
      </form>
      <AsyncView state={state} isEmpty={(d) => d.items.length === 0} emptyText="Nenhuma sessão corresponde ao filtro.">
        {(d) => (
          <>
            <p className="muted small">Snapshot conntrack coletado {fmtDate(d.collected_at)}.</p>
            <div className="table-wrap">
              <table className="table table-compact">
                <thead>
                  <tr>
                    <th scope="col">Fam.</th>
                    <th scope="col">Proto</th>
                    <th scope="col">Estado</th>
                    <th scope="col">Origem</th>
                    <th scope="col">Destino</th>
                    <th scope="col">Tradução NAT</th>
                    <th scope="col">Pacotes</th>
                    <th scope="col">Bytes</th>
                    <th scope="col">Timeout (s)</th>
                  </tr>
                </thead>
                <tbody>
                  {d.items.map((s, i) => (
                    <tr key={`${offset}-${i}`}>
                      <td>{String(s.family)}</td>
                      <td>{s.protocol.toUpperCase()}</td>
                      <td>
                        <StateCell s={s} />
                      </td>
                      <td className="mono">{endpoint(s.src, s.sport)}</td>
                      <td className="mono">{endpoint(s.dst, s.dport)}</td>
                      <td className="mono">
                        {s.nat ? (
                          <>
                            <Badge tone="info">{s.nat.type.toUpperCase()}</Badge> → {s.nat.to}
                          </>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td className="num">
                        <Val text={fmtNum(s.packets)} />
                      </td>
                      <td className="num">
                        <Val text={fmtBytes(s.bytes)} />
                      </td>
                      <td className="num">
                        <Val text={fmtNum(s.timeout)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination total={d.total} limit={LIMIT} offset={offset} onChange={setOffset} />
          </>
        )}
      </AsyncView>
    </div>
  );
}
