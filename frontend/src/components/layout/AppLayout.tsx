import { Suspense } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useMonitoring } from '../../context/MonitoringContext'
import { Icon } from '../ui/Icon'
import { LoadingState } from '../ui/PageState'
import { formatDate } from '../../utils/format'
import { LocalNetworkPanel } from '../monitoring/LocalNetworkPanel'
import { DiagnosticSummary } from '../diagnostics/DiagnosticSummary'
import { ConnectedSummary } from '../connected/ConnectedSummary'

const links = [
  { to: '/', label: '대시보드', sub: 'Overview', icon: 'grid' as const },
  { to: '/devices', label: '장비 관리', sub: 'Devices', icon: 'server' as const },
  { to: '/alerts', label: '알림 · 이벤트', sub: 'Alerts', icon: 'bell' as const },
  { to: '/discovery', label: '네트워크 탐색', sub: 'Discovery', icon: 'search' as const },
  {
    to: '/connected-devices',
    label: 'Connected Devices',
    sub: 'Observed devices',
    icon: 'network' as const,
  },
  { to: '/diagnostics', label: '네트워크 진단', sub: 'Diagnostics', icon: 'pulse' as const },
]
export function AppLayout() {
  const { connectionStatus, error, refresh, invalidMessages, lastMessageAt, lastSyncAt } =
    useMonitoring()
  const location = useLocation()
  const title =
    location.pathname === '/'
      ? '대시보드'
      : location.pathname === '/alerts'
        ? '알림 · 이벤트'
        : location.pathname === '/diagnostics'
          ? '네트워크 진단'
          : location.pathname === '/discovery'
            ? '네트워크 탐색'
            : location.pathname === '/connected-devices'
              ? 'Connected Devices'
              : '장비 관리'
  const connected = connectionStatus === 'CONNECTED'
  const connectionLabel = {
    CONNECTED: '실시간 연결됨',
    CONNECTING: '연결 중',
    RECONNECTING: '재연결 중',
    DISCONNECTED: '연결 해제',
  }[connectionStatus]
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        본문으로 이동
      </a>
      <aside className="sidebar">
        <NavLink to="/" className="brand">
          <span className="brand-mark">
            <Icon name="network" size={23} />
          </span>
          <span>
            netwatch<span className="brand-period">.</span>
            <small>NETWORK OBSERVATORY</small>
          </span>
        </NavLink>
        <div className="workspace-label">
          <span className="workspace-dot" />
          <span>로컬 워크스페이스</span>
          <span className="local-tag">LOCAL</span>
        </div>
        <p className="nav-caption">워크스페이스</p>
        <nav aria-label="주 메뉴">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.to === '/'}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              <Icon name={link.icon} />
              <span>{link.label}</span>
              <Icon name="chevron" size={14} />
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-note">
          <Icon name="pulse" />
          <strong>네트워크를 한눈에.</strong>
          <p>
            작은 변화부터 중요한 장애까지,
            <br />
            실시간으로 살펴보세요.
          </p>
        </div>
        <div className="sidebar-footer">
          <span className="avatar">N</span>
          <div>
            <strong>NetWatch Local</strong>
            <small>내 기기의 관제 공간</small>
          </div>
          <span className="status-dot" />
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            워크스페이스 <span>/</span> <strong>{title}</strong>
          </div>
          <div className="topbar-actions">
            <span className={`connection ${connected ? 'connected' : ''}`} role="status">
              <span className="status-dot" />
              {connectionLabel}
            </span>
            <button
              className="icon-button"
              aria-label="데이터 새로고침"
              title="데이터 새로고침"
              onClick={() => void refresh()}
            >
              <Icon name="refresh" size={17} />
            </button>
          </div>
        </header>
        <main id="main-content" className="page-content">
          <div className="stream-timestamps">
            <span>
              소켓 데이터 수신{' '}
              {lastMessageAt ? formatDate(new Date(lastMessageAt).toISOString()) : '수신 대기'}
            </span>
            <span>
              REST 동기화 {lastSyncAt ? formatDate(new Date(lastSyncAt).toISOString()) : '대기 중'}
            </span>
            <span>장비별 30초 미갱신 시 중단 표시</span>
          </div>
          {!connected && (
            <div className="notice warning" role="status">
              서버 연결을 확인하고 있습니다. 표시된 값은 마지막 수신 데이터이며, 연결되면 자동으로
              동기화합니다.
            </div>
          )}
          {error && (
            <div className="notice danger" role="alert">
              {error} <button onClick={() => void refresh()}>다시 시도</button>
            </div>
          )}
          {invalidMessages > 0 && (
            <div className="notice warning">
              형식이 올바르지 않은 실시간 메시지 {invalidMessages}개를 제외했습니다.
            </div>
          )}
          {(location.pathname === '/' || location.pathname === '/devices') && <LocalNetworkPanel />}
          {location.pathname === '/' && <DiagnosticSummary />}
          {location.pathname === '/' && <ConnectedSummary />}
          <Suspense fallback={<LoadingState />}>
            <Outlet />
          </Suspense>
          <footer className="page-footer">
            <span>NETWATCH · LOCAL FIRST</span>
            <span>실제 측정과 시뮬레이션을 구분하여 표시합니다.</span>
          </footer>
        </main>
      </div>
    </div>
  )
}
