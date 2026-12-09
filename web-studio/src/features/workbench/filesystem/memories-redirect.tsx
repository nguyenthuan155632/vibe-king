import { useAppConnection } from '#/features/connection/hooks/use-app-connection'
import { Navigate } from '@tanstack/react-router'

export function MemoriesRedirect() {
  const { connection } = useAppConnection()
  const uri = `viking://user/${connection.userId}/memories/`
  return <Navigate replace to="/filesystem" search={{ uri, upload: false }} />
}
