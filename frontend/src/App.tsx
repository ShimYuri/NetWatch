import { lazy } from 'react'
import { Link, Route, Routes } from 'react-router-dom'
import { AppLayout } from './components/layout/AppLayout'
import { MonitoringProvider } from './context/MonitoringProvider'
import { TrafficProvider } from './context/TrafficProvider'
import { ConnectedProvider } from './context/ConnectedProvider'
import './App.css'

const DashboardPage = lazy(() => import('./pages/DashboardPage'))
const DevicesPage = lazy(() => import('./pages/DevicesPage'))
const DeviceDetailPage = lazy(() => import('./pages/DeviceDetailPage'))
const AlertsPage = lazy(() => import('./pages/AlertsPage'))
const DiscoveryPage = lazy(() => import('./pages/DiscoveryPage'))
const ConnectedDevicesPage = lazy(() => import('./pages/ConnectedDevicesPage'))
const DiagnosticsPage = lazy(() => import('./pages/DiagnosticsPage'))

function App() {
  return (
    <MonitoringProvider>
      <ConnectedProvider>
        <TrafficProvider>
          <Routes>
            <Route element={<AppLayout />}>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/devices" element={<DevicesPage />} />
              <Route path="/devices/:deviceId" element={<DeviceDetailPage />} />
              <Route path="/alerts" element={<AlertsPage />} />
              <Route path="/diagnostics" element={<DiagnosticsPage />} />
              <Route path="/discovery" element={<DiscoveryPage />} />
              <Route path="/connected-devices" element={<ConnectedDevicesPage />} />
              <Route
                path="*"
                element={
                  <div className="empty-state">
                    <h1>페이지를 찾을 수 없습니다</h1>
                    <Link className="button primary" to="/">
                      대시보드로 이동
                    </Link>
                  </div>
                }
              />
            </Route>
          </Routes>
        </TrafficProvider>
      </ConnectedProvider>
    </MonitoringProvider>
  )
}
export default App
