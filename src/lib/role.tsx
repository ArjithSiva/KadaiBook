import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type ShopRole = 'owner' | 'staff';

interface RoleContextValue {
  role: ShopRole;
  isOwner: boolean;
  setRole: (role: ShopRole) => void;
}

const RoleContext = createContext<RoleContextValue | null>(null);

export function RoleProvider({
  initialRole = 'owner',
  children,
}: {
  initialRole?: ShopRole;
  children: ReactNode;
}) {
  const [role, setRole] = useState<ShopRole>(initialRole);

  const value = useMemo<RoleContextValue>(
    () => ({
      role,
      isOwner: role === 'owner',
      setRole,
    }),
    [role]
  );

  return <RoleContext.Provider value={value}>{children}</RoleContext.Provider>;
}

export function useRole(): RoleContextValue {
  const ctx = useContext(RoleContext);
  if (!ctx) {
    throw new Error('useRole must be used within RoleProvider');
  }
  return ctx;
}
