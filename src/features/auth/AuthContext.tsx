import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import type { Database } from '@/lib/database.types';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase';

export type ShopRow = Database['public']['Tables']['shops']['Row'];
export type ShopRole = Database['public']['Enums']['shop_role'];

export interface MembershipInfo {
  shopId: string;
  role: ShopRole;
}

interface AuthContextValue {
  configured: boolean;
  loading: boolean;
  session: Session | null;
  user: User | null;
  membership: MembershipInfo | null;
  shop: ShopRow | null;
  isOwner: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<{ session: Session | null; user: User | null }>;
  signOut: () => Promise<void>;
  refreshShop: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [membership, setMembership] = useState<MembershipInfo | null>(null);
  const [shop, setShop] = useState<ShopRow | null>(null);

  const loadMembership = useCallback(async (userId: string | null) => {
    if (!isSupabaseConfigured || !userId) {
      setMembership(null);
      setShop(null);
      return;
    }

    const supabase = getSupabaseClient();
    const { data: memberRow, error: memErr } = await supabase
      .from('members')
      .select('shop_id, role')
      .eq('user_id', userId)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (memErr || !memberRow) {
      setMembership(null);
      setShop(null);
      return;
    }

    setMembership({ shopId: memberRow.shop_id, role: memberRow.role });

    const { data: shopRow } = await supabase
      .from('shops')
      .select('*')
      .eq('id', memberRow.shop_id)
      .maybeSingle();

    setShop(shopRow ?? null);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let active = true;
    const supabase = getSupabaseClient();

    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      setSession(data.session);
      await loadMembership(data.session?.user.id ?? null);
      if (active) setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'SIGNED_IN' && nextSession) {
        // Keep loading=true until membership resolves so LoginPage/AuthGuard
        // never briefly redirect to /setup (mobile-width un-shelled card).
        setLoading(true);
        setSession(nextSession);
        void loadMembership(nextSession.user.id).finally(() => {
          if (active) setLoading(false);
        });
        return;
      }
      setSession(nextSession);
      void loadMembership(nextSession?.user.id ?? null);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [loadMembership]);

  const signIn = useCallback(async (email: string, password: string) => {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw error;
  }, []);

  const signUp = useCallback(async (email: string, password: string) => {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
    });
    if (error) throw error;
    if (data.session) {
      setSession(data.session);
    }
    return { session: data.session ?? null, user: data.user ?? null };
  }, []);

  const signOut = useCallback(async () => {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    setMembership(null);
    setShop(null);
  }, []);

  const refreshShop = useCallback(async () => {
    await loadMembership(session?.user.id ?? null);
  }, [loadMembership, session?.user.id]);

  const value = useMemo<AuthContextValue>(
    () => ({
      configured: isSupabaseConfigured,
      loading,
      session,
      user: session?.user ?? null,
      membership,
      shop,
      isOwner: membership?.role === 'owner',
      signIn,
      signUp,
      signOut,
      refreshShop,
    }),
    [loading, session, membership, shop, signIn, signUp, signOut, refreshShop]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
