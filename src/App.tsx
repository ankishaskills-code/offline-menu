import { useEffect } from 'react'
import { useApp } from './store/appStore'
import { BootScreen, ErrorScreen } from './system/SystemScreens'
import { CustomerApp } from './customer/CustomerApp'

export default function App() {
  const status = useApp((s) => s.status)
  const boot = useApp((s) => s.boot)

  useEffect(() => {
    void boot()
  }, [boot])

  if (status === 'booting') return <BootScreen />
  if (status === 'error') return <ErrorScreen />
  return <CustomerApp />
}
