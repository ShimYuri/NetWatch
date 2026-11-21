import { Icon } from './Icon'

export function EmptyState({
  title = '표시할 데이터가 없습니다',
  description = '새로운 데이터가 수집되면 여기에 표시됩니다.',
}: {
  title?: string
  description?: string
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Icon name="pulse" size={26} />
      </span>
      <strong>{title}</strong>
      <p>{description}</p>
    </div>
  )
}
export function LoadingState() {
  return (
    <div className="loading-state" role="status">
      <span className="loading-ring" />
      관제 데이터를 불러오고 있습니다.
    </div>
  )
}
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="error-state" role="alert">
      <strong>데이터를 불러오지 못했습니다</strong>
      <p>{message}</p>
      {onRetry && (
        <button className="button secondary" onClick={onRetry}>
          다시 시도
        </button>
      )}
    </div>
  )
}
