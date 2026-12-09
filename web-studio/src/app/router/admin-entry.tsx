import { Navigate } from '@tanstack/react-router'

export function AdminIndex() {
  return <Navigate replace to="/admin/users" />
}
