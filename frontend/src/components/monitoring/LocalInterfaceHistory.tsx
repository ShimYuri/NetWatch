import type { DeviceMetricMessage } from '../../types/monitoring'
import { formatDate } from '../../utils/format'
import { EmptyState } from '../ui/PageState'
import './localNetwork.css'

export function LocalInterfaceHistory({ history }: { history: DeviceMetricMessage[] }) {
  const latest = history.at(-1)
  return (
    <section className="panel local-interface-history" aria-label="로컬 인터페이스 관측 이력">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">LOCAL INTERFACE OBSERVATIONS</span>
          <h2>인터페이스 연결 이력</h2>
        </div>
        <span className="source-badge">REAL · 자기 Ping 사용 안 함</span>
      </div>
      <p className="local-network-note">
        연결·IPv4·기본 경로를 관측합니다. Ping 지연·패킷 손실·CPU·Memory·Traffic은 측정
        미지원입니다. 관측 공백은 장애 표본으로 계산하지 않습니다.
      </p>
      {!latest ? (
        <EmptyState
          title="인터페이스 관측을 기다리고 있습니다"
          description="로컬 PC가 등록되면 실제 수집 결과를 표시합니다."
        />
      ) : (
        <>
          <details className="local-network-adapters">
            <summary>최근 인터페이스·경로 관측</summary>
            <pre>{latest.observationDetails ?? '상세 관측 데이터 없음'}</pre>
          </details>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>측정 시각</th>
                  <th>관측 결과</th>
                  <th>수집 공백</th>
                </tr>
              </thead>
              <tbody>
                {history
                  .slice(-10)
                  .reverse()
                  .map((m) => (
                    <tr key={m.collectedAt}>
                      <td>{formatDate(m.collectedAt)}</td>
                      <td>
                        {m.collectionError
                          ? `확인 불가 · ${m.collectionError}`
                          : m.reachable
                            ? '인터페이스 · IPv4 · 경로 확인'
                            : '연결 또는 IPv4 없음'}
                      </td>
                      <td>
                        {m.collectionGapSeconds
                          ? `${m.collectionGapSeconds}초 · 장애로 간주하지 않음`
                          : '—'}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}
