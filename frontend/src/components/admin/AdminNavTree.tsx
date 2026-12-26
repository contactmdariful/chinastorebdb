import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown, ExternalLink, LogOut, Store } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { usePendingOrdersCount } from '@/hooks/usePendingOrdersCount';
import { useSiteInfo } from '@/hooks/useSettings';
import { useAdminAlerts } from '@/hooks/useAdminAlerts';
import { useAdminProfile } from '@/hooks/useAdminProfile';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { visibleNav, isGroupActive, isNavItemActive, type AdminNavGroup } from './adminNav';

type BrandInfo = { name_en?: string; logo_url?: string; header_logo_url?: string; square_logo_url?: string; favicon_url?: string };

/** Store logo and name from Admin → Settings → Branding. */
export function AdminBrand({ collapsed = false }: { collapsed?: boolean }) {
  const { data } = useSiteInfo();
  const info = (data || {}) as BrandInfo;
  const name = info.name_en || 'Store';
  const square = info.square_logo_url || info.favicon_url;
  const wide = info.header_logo_url || info.logo_url;
  const [broken, setBroken] = useState(false);

  if (collapsed) {
    return (
      <Link to="/admin" className="mx-auto flex h-9 w-9 items-center justify-center overflow-hidden rounded-lg bg-primary/10" aria-label={`${name} admin`}>
        {square && !broken ? <img src={square} alt="" className="h-full w-full object-contain" onError={() => setBroken(true)} />
          : <Store className="h-4 w-4 text-primary" />}
      </Link>
    );
  }
  return (
    <Link to="/admin" className="flex min-w-0 items-center gap-2.5" aria-label={`${name} admin`}>
      {wide && !broken ? (
        <img src={wide} alt={name} className="h-9 max-w-[150px] object-contain object-left" onError={() => setBroken(true)} />
      ) : (
        <>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Store className="h-4 w-4" />
          </span>
          <span className="truncate font-semibold">{name}</span>
        </>
      )}
    </Link>
  );
}

/** Name, role and avatar of the signed-in team member. */
export function AdminProfileCard({ collapsed = false, onSignOut, onNavigateProfile }: { collapsed?: boolean; onSignOut?: () => void; onNavigateProfile?: () => void }) {
  const { signOut } = useAuth();
  const { name, role, initials, avatarUrl } = useAdminProfile();
  const out = () => { onSignOut?.(); signOut(); };
  if (collapsed) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" onClick={out} className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label="Sign out">
            <LogOut className="h-4 w-4" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="right">Sign out ({name})</TooltipContent>
      </Tooltip>
    );
  }
  return (
    <div className="flex items-center gap-1 rounded-lg p-1">
      <Link to="/admin/profile" onClick={onNavigateProfile} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md p-0.5 hover:bg-muted" title="My Profile">
      <Avatar className="h-9 w-9">
        {avatarUrl && <AvatarImage src={avatarUrl} alt="" className="object-cover" />}
        <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">{initials}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate text-sm font-medium">{name}</p>
        <p className="truncate text-xs text-muted-foreground">{role}</p>
      </div>
      </Link>
      <button type="button" onClick={out} className="rounded-md p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label="Sign out" title="Sign out">
        <LogOut className="h-4 w-4" />
      </button>
    </div>
  );
}

interface AdminNavTreeProps {
  /** Desktop sidebar in icon-only mode. */
  collapsed?: boolean;
  /** Called after a link is followed (closes the mobile drawer). */
  onNavigate?: () => void;
  /** Icon-only mode: clicking a group widens the sidebar first. */
  onExpandRequest?: () => void;
}

const PendingBadge = ({ count, tone = 'red' }: { count: number; tone?: 'red' | 'cyan' }) =>
  count > 0 ? (
    <span className={cn('ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-semibold',
      tone === 'red' ? 'bg-destructive text-destructive-foreground' : 'bg-cyan-600 text-white')}>
      {count > 99 ? '99+' : count}
    </span>
  ) : null;

/** Grouped menu: a group opens to show its pages; the group holding the current page opens by itself. */
export default function AdminNavTree({ collapsed = false, onNavigate, onExpandRequest }: AdminNavTreeProps) {
  const { pathname, search } = useLocation();
  const { hasPermission } = useAuth();
  const { data: pending = 0 } = usePendingOrdersCount();
  const { data: alerts } = useAdminAlerts();
  const groups = useMemo(() => visibleNav(hasPermission), [hasPermission]);
  const activeKey = groups.find((g) => isGroupActive(g, pathname, search))?.key;
  const [open, setOpen] = useState<Record<string, boolean>>(() => (activeKey ? { [activeKey]: true } : {}));

  // Moving to a page in another group opens that group (others stay as the user left them).
  useEffect(() => {
    if (activeKey) setOpen((o) => (o[activeKey] ? o : { ...o, [activeKey]: true }));
  }, [activeKey]);

  const groupButton = (g: AdminNavGroup, active: boolean) => {
    const Icon = g.icon;
    const body = (
      <>
        <Icon className={cn('h-[18px] w-[18px] shrink-0', active ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground')} />
        {!collapsed && <span className="flex-1 truncate text-left">{g.title}</span>}
        {!collapsed && g.pendingBadge && <PendingBadge count={pending} />}
        {!collapsed && g.items && (
          <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open[g.key] && 'rotate-180')} />
        )}
        {collapsed && g.pendingBadge && pending > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-destructive" />}
      </>
    );
    const cls = cn(
      'group relative flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
      collapsed && 'justify-center px-0',
      active ? 'bg-primary/10 text-primary' : 'text-foreground/80 hover:bg-muted hover:text-foreground',
    );
    const el = g.url ? (
      <Link to={g.url} className={cls} onClick={onNavigate} aria-current={active ? 'page' : undefined}>{body}</Link>
    ) : (
      <button
        type="button"
        className={cls}
        aria-expanded={!!open[g.key]}
        onClick={() => {
          if (collapsed) { setOpen((o) => ({ ...o, [g.key]: true })); onExpandRequest?.(); return; }
          setOpen((o) => ({ ...o, [g.key]: !o[g.key] }));
        }}
      >
        {body}
      </button>
    );
    if (!collapsed) return el;
    return (
      <Tooltip>
        <TooltipTrigger asChild>{el}</TooltipTrigger>
        <TooltipContent side="right">{g.title}</TooltipContent>
      </Tooltip>
    );
  };

  return (
    <nav aria-label="Admin menu" className="space-y-0.5">
      {groups.map((g) => {
        const active = isGroupActive(g, pathname, search);
        return (
          <div key={g.key}>
            {groupButton(g, active)}
            {!collapsed && g.items && open[g.key] && (
              <ul className="relative ml-[21px] mt-0.5 space-y-0.5 border-l pl-3">
                {g.items.map((i) => {
                  const on = !i.external && isNavItemActive(i.url, pathname, search, g.items);
                  const cls = cn(
                    'flex items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] transition-colors',
                    on ? 'bg-primary/10 font-medium text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  );
                  return (
                    <li key={i.url}>
                      {i.section && (
                        <p className="px-2.5 pb-1 pt-2.5 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">{i.section}</p>
                      )}
                      {i.external ? (
                        <a href={i.url} target="_blank" rel="noopener noreferrer" className={cls} onClick={onNavigate}>
                          <span className="truncate">{i.title}</span>
                          <ExternalLink className="ml-auto h-3.5 w-3.5" />
                        </a>
                      ) : (
                        <Link to={i.url} className={cls} onClick={onNavigate} aria-current={on ? 'page' : undefined}>
                          <span className="truncate">{i.title}</span>
                          {i.pendingBadge && <PendingBadge count={pending} />}
                          {i.badge === 'incomplete' && <PendingBadge count={alerts?.incompleteTotal ?? 0} tone="cyan" />}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </nav>
  );
}
