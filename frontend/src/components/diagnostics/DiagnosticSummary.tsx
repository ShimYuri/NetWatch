import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getDiagnostics } from '../../api/diagnosticApi'
import type { DiagnosticSession } from '../../types/diagnostics'
import { diagnosticLabel } from '../../utils/diagnostics'
import { formatDate } from '../../utils/format'
import { Icon } from '../ui/Icon'
import './diagnostics.css'

export function DiagnosticSummary() {
  const [latest, setLatest] = useState<DiagnosticSession | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function load() {
      try {
        const rows = await getDiagnostics(controller.signal)
        if (!controller.signal.aborted) {
          setLatest(rows[0] ?? null)
          setError(false)
        }
      } catch {
        if (!controller.signal.aborted) setError(true)
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(() => void load(), 10000)
      }
    }
    void load()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [])
  return (
    <aside className="diagnostic-summary">
      <Icon name="pulse" />
      <div>
        <strong>백엔드 PC 네트워크 진단</strong>
        <span>
          {error
            ? '진단 이력을 확인할 수 없습니다.'
            : latest
              ? `${diagnosticLabel(latest)} · ${formatDate(latest.startedAt)}`
              : '수동 진단으로 점검할 구간을 확인하세요.'}
        </span>
      </div>
      <Link
        className="text-link"
        to={latest ? `/diagnostics?session=${latest.id}` : '/diagnostics'}
      >
        진단 열기 <Icon name="arrow" size={16} />
      </Link>
    </aside>
  )
}
