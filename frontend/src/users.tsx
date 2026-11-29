/**
 * Console users — a light multi-user system for attribution.
 *
 * The backend stores operators (POST /users) with unique names; this
 * provider loads them, tracks which one is currently operating the console
 * (persisted in localStorage), and exposes switching and creation. It is
 * deliberately NOT authentication: the product is read-only shadow mode,
 * so identity exists to prefill "confirmed by" / "approved by" fields and
 * put a real name on every human action.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { createUser, listUsers, type UserRecord } from './api'

const CURRENT_USER_KEY = 'uptimetwin.currentUser'

interface UsersContextValue {
  users: UserRecord[]
  loading: boolean
  error: string | null
  currentUser: UserRecord | null
  selectUser: (user: UserRecord) => void
  addUser: (name: string, role: string | null) => Promise<UserRecord>
  reload: () => void
}

const UsersContext = createContext<UsersContextValue | null>(null)

function storedUserId(): number | null {
  try {
    const raw = localStorage.getItem(CURRENT_USER_KEY)
    return raw === null ? null : Number.parseInt(raw, 10)
  } catch {
    return null
  }
}

export function UsersProvider({ children }: { children: ReactNode }) {
  const [users, setUsers] = useState<UserRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [currentId, setCurrentId] = useState<number | null>(storedUserId)

  const load = useCallback(() => {
    setLoading(true)
    listUsers()
      .then((loaded) => {
        setUsers(loaded)
        setError(null)
      })
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : String(cause))
      })
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const currentUser = useMemo(
    () => users.find((user) => user.id === currentId) ?? null,
    [users, currentId],
  )

  function selectUser(user: UserRecord) {
    setCurrentId(user.id)
    try {
      localStorage.setItem(CURRENT_USER_KEY, String(user.id))
    } catch {
      // Storage unavailable — the selection still holds for this session.
    }
  }

  async function addUser(name: string, role: string | null): Promise<UserRecord> {
    const created = await createUser({ name, role })
    setUsers((existing) => [...existing, created])
    selectUser(created)
    return created
  }

  return (
    <UsersContext.Provider
      value={{
        users,
        loading,
        error,
        currentUser,
        selectUser,
        addUser,
        reload: load,
      }}
    >
      {children}
    </UsersContext.Provider>
  )
}

export function useUsers(): UsersContextValue {
  const context = useContext(UsersContext)
  if (context === null) {
    throw new Error('useUsers must be used inside UsersProvider')
  }
  return context
}
