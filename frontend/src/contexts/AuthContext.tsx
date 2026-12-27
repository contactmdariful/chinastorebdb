import { createStableContext } from '@/lib/stableContext';
import { useContext, useEffect, useRef, useState, useCallback, ReactNode } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { BACKEND_PUBLIC_KEY, BACKEND_URL } from '@/integrations/supabase/backend';
import { useQueryClient } from '@tanstack/react-query';
import { isPublicKey } from '@/lib/queryPersist';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  isAdmin: boolean;
  isStaff: boolean;
  isSuperAdmin: boolean;
  isCustomer: boolean;
  customerPhone: string | null;
  isLoading: boolean;
  userRoles: string[];
  permissions: string[];
  hasPermission: (permission: string) => boolean;
  signIn: (email: string, password: string, code?: string) => Promise<{ error: Error | null; needsCode?: boolean }>;
  signOut: () => Promise<void>;
}

const AuthContext = createStableContext<AuthContextType | undefined>('AuthContext', undefined);

/** localStorage prefix for the cached roles/permissions snapshot per user. */
const AUTH_CTX_CACHE_PREFIX = 'zb_auth_ctx_';
/** How long a cached snapshot may be used for first-frame rendering. */
const AUTH_CTX_CACHE_TTL_MS = 12 * 60 * 60 * 1000;

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isStaff, setIsStaff] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [userRoles, setUserRoles] = useState<string[]>([]);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [isRolesLoading, setIsRolesLoading] = useState(false);
  const [customerPhone, setCustomerPhone] = useState<string | null>(null);

  const isLoading = isAuthLoading || isRolesLoading;
  const isCustomer = !!user && !isAdmin && !isStaff && !isSuperAdmin;

  const hasPermission = useCallback((permission: string): boolean => {
    if (isSuperAdmin) return true;
    return permissions.includes(permission);
  }, [isSuperAdmin, permissions]);

  const resetRoles = () => {
    setIsAdmin(false);
    setIsStaff(false);
    setIsSuperAdmin(false);
    setUserRoles([]);
    setPermissions([]);
    setCustomerPhone(null);
    setIsRolesLoading(false);
  };

  const applyRoles = (roleNames: string[], perms: string[]) => {
    setUserRoles(roleNames);
    setIsSuperAdmin(roleNames.includes('super_admin'));
    setIsAdmin(roleNames.includes('admin') || roleNames.includes('super_admin'));
    setIsStaff(
      roleNames.includes('admin') ||
      roleNames.includes('super_admin') || roleNames.includes('manager') ||
      roleNames.includes('support') || roleNames.includes('technical')
    );
    setPermissions(perms);
  };

  /**
   * Hydrate roles/permissions from the last known result for this user so the
   * admin panel renders on the first frame instead of waiting for a network
   * roundtrip. The authoritative value is refetched right after; every actual
   * data read is still guarded by RLS server-side, so a stale cache can never
   * grant real access.
   */
  const hydrateFromCache = (userId: string): boolean => {
    try {
      const raw = localStorage.getItem(`${AUTH_CTX_CACHE_PREFIX}${userId}`);
      if (!raw) return false;
      const parsed = JSON.parse(raw) as { roles?: string[]; permissions?: string[]; ts?: number };
      if (!Array.isArray(parsed.roles) || !Array.isArray(parsed.permissions)) return false;
      if (!parsed.ts || Date.now() - parsed.ts > AUTH_CTX_CACHE_TTL_MS) return false;
      applyRoles(parsed.roles, parsed.permissions);
      return true;
    } catch {
      return false;
    }
  };

  // getSession() and onAuthStateChange(INITIAL_SESSION) both resolve the same user on load;
  // share one in-flight request instead of calling get_admin_auth_context twice.
  const roleRequest = useRef<{ userId: string; promise: Promise<void> } | null>(null);
  const checkUserRole = (userId: string, userMeta?: Record<string, any>): Promise<void> => {
    if (roleRequest.current?.userId === userId) return roleRequest.current.promise;
    const promise = loadUserRole(userId, userMeta).finally(() => {
      if (roleRequest.current?.promise === promise) roleRequest.current = null;
    });
    roleRequest.current = { userId, promise };
    return promise;
  };

  const loadUserRole = async (userId: string, userMeta?: Record<string, any>) => {
    try {
      if (userMeta?.phone) {
        setCustomerPhone(userMeta.phone);
      }

      // Single round-trip: roles + effective permissions (role permissions with
      // user-level grant/revoke overrides already applied server-side).
      const { data, error } = await supabase.rpc('get_admin_auth_context', {
        _user_id: userId,
      });

      if (error) {
        console.error('Error fetching auth context:', error);
        resetRoles();
        return;
      }

      const ctx = (data ?? {}) as { roles?: string[]; permissions?: string[] };
      const roleNames = Array.isArray(ctx.roles) ? ctx.roles : [];
      const perms = Array.isArray(ctx.permissions) ? ctx.permissions : [];
      applyRoles(roleNames, perms);

      try {
        localStorage.setItem(
          `${AUTH_CTX_CACHE_PREFIX}${userId}`,
          JSON.stringify({ roles: roleNames, permissions: perms, ts: Date.now() })
        );
      } catch {
        /* storage full / disabled — cache is an optimization only */
      }
    } catch (error) {
      console.error('Error checking user role:', error);
      resetRoles();
    } finally {
      setIsRolesLoading(false);
    }
  };


  useEffect(() => {
    let mounted = true;
    let lastRoleUserId: string | null = null;

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (!mounted) return;
        if (lastRoleUserId && lastRoleUserId !== session?.user.id) {
          queryClient.removeQueries({ predicate: q => !isPublicKey(q.queryKey) });
        }
        
        setSession(session);
        setUser(session?.user ?? null);
        
        if (session?.user) {
          if (lastRoleUserId !== session.user.id) {
            lastRoleUserId = session.user.id;
            // Show the panel immediately when we have a fresh-enough snapshot;
            // only block on the network when we have nothing at all.
            setIsRolesLoading(!hydrateFromCache(session.user.id));
            setTimeout(() => {
              if (mounted) checkUserRole(session.user.id, session.user.user_metadata);
            }, 0);
          }
        } else {
          lastRoleUserId = null;
          resetRoles();
        }
        setIsAuthLoading(false);
      }
    );

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!mounted) return;
      
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        lastRoleUserId = session.user.id;
        setIsRolesLoading(!hydrateFromCache(session.user.id));
        checkUserRole(session.user.id, session.user.user_metadata);
      } else {
        resetRoles();
      }
      setIsAuthLoading(false);
    });


    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  /** Password sign-in. A staff member with two-step login gets `needsCode`; the second call sends the code to /auth/v1/mfa-login. */
  const signIn = async (email: string, password: string, code?: string) => {
    if (code) {
      try {
        const res = await fetch(`${BACKEND_URL}/auth/v1/mfa-login`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', apikey: BACKEND_PUBLIC_KEY },
          body: JSON.stringify({ email, password, code }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body.access_token) return { error: new Error(body.msg || 'Sign-in failed') };
        const { error } = await supabase.auth.setSession({ access_token: body.access_token, refresh_token: body.refresh_token });
        return { error: error as Error | null };
      } catch (e) {
        return { error: e as Error };
      }
    }
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    const needsCode = !!error && /two-step code required/i.test(error.message);
    return { error: error as Error | null, needsCode };
  };

  const signOut = async () => {
    await queryClient.cancelQueries({ predicate: q => !isPublicKey(q.queryKey) });
    queryClient.removeQueries({ predicate: q => !isPublicKey(q.queryKey) });
    try {
      const signedOutUserId = user?.id;
      setUser(null);
      setSession(null);
      resetRoles();
      setIsAuthLoading(false);
      if (signedOutUserId) {
        try {
          localStorage.removeItem(`${AUTH_CTX_CACHE_PREFIX}${signedOutUserId}`);
        } catch {
          /* ignore */
        }
      }

      await supabase.auth.signOut({ scope: 'local' });
    } catch (error) {
      console.error('Error signing out:', error);
      setUser(null);
      setSession(null);
      resetRoles();
      setIsAuthLoading(false);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        isAdmin,
        isStaff,
        isSuperAdmin,
        isCustomer,
        customerPhone,
        isLoading,
        userRoles,
        permissions,
        hasPermission,
        signIn,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
