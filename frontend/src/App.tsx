import {
  Route,
  Routes,
} from 'react-router-dom'

import DashboardPage from './pages/DashboardPage'
import DeviceDetailPage from './pages/DeviceDetailPage'

import './App.css'


function App() {
  return (
    <Routes>
      {/* 메인 실시간 관제 대시보드 */}
      <Route
        path="/"
        element={<DashboardPage />}
      />

      {/* 개별 장비 상세 관제 화면 */}
      <Route
        path="/devices/:deviceId"
        element={<DeviceDetailPage />}
      />
    </Routes>
  )
}

export default App