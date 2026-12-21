import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, ExternalLink, LogOut, Search, ShoppingCart, PackageX, Clock, UserRound, UsersRound, Settings, PhoneCall } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { usePendingOrdersCount } from '@/hooks/usePendingOrdersCount';
import { useAdminAlerts } from '@/hooks/useAdminAlerts';
import { useAdminProfile } from '@/hooks/useAdminProfile';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

/** Finds orders by number, customer name or phone (opens Orders with the search filled in). */
export function AdminSearch({ className, autoFocus, onDone }: { className?: string; autoFocus?: boolean; onDone?: () => void }) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const term = q.trim();
    if (!term) return;
    navigate(`/admin/orders?q=${encodeURIComponent(term)}`);
    setQ('');
    onDone?.();
  };
  return (
    <form role="search" onSubmit={submit} className={cn('relative', className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search orders by number, name or phone…"
        aria-label="Search orders"
        autoFocus={autoFocus}
        className="h-10 rounded-lg border-0 bg-muted/60 pl-9 focus-visible:ring-1"
      />
    </form>
  );
}

/** Bell with what needs attention now: pending orders, recent incomplete checkouts, low stock. */
export function AdminNotifications() {
  const { data: pending = 0 } = usePendingOrdersCount();
  const { data: alerts } = useAdminAlerts();
  const incomplete = alerts?.incomplete24h ?? 0;
  const low = alerts?.lowStock ?? 0;
  const due = alerts?.followUpDue ?? 0;
  const total = pending + incomplete + low + due;
  const [open, setOpen] = useState(false);

  const rows = [
    { show: pending > 0, icon: ShoppingCart, tone: 'bg-primary/10 text-primary', to: '/admin/orders?stage=new',
      title: `${pending} new order${pending === 1 ? '' : 's'} waiting`, hint: 'Call and confirm' },
    { show: due > 0, icon: PhoneCall, tone: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300', to: '/admin/orders?stage=follow_up',
      title: `${due} follow-up call${due === 1 ? '' : 's'} due`, hint: 'Time to call these customers again' },
    { show: incomplete > 0, icon: Clock, tone: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-950 dark:text-cyan-300', to: '/admin/orders?tab=abandoned',
      title: `${incomplete} incomplete checkout${incomplete === 1 ? '' : 's'}`, hint: 'In the last 24 hours' },
    { show: low > 0, icon: PackageX, tone: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300', to: '/admin/inventory',
      title: `${low}${alerts?.lowStockCapped ? '+' : ''} variant${low === 1 ? '' : 's'} low on stock`, hint: 'Stock 5 or less' },
  ].filter((r) => r.show);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative shrink-0" aria-label={total ? `Notifications: ${total}` : 'Notifications'}>
          <Bell className="h-5 w-5" />
          {total > 0 && (
            <span className="absolute right-1 top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-none text-destructive-foreground">
              {total > 99 ? '99+' : total}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="border-b px-4 py-3 text-sm font-semibold">Notifications</div>
        {rows.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-muted-foreground">All caught up.</p>
        ) : (
          <ul className="divide-y">
            {rows.map((r) => (
              <li key={r.to}>
                <Link to={r.to} onClick={() => setOpen(false)} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/60">
                  <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full', r.tone)}><r.icon className="h-4 w-4" /></span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{r.title}</span>
                    <span className="block text-xs text-muted-foreground">{r.hint}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** Avatar with name and role; menu with profile, store and sign-out. */
export function AdminUserMenu({ compact = false }: { compact?: boolean }) {
  const { signOut, hasPermission } = useAuth();
  const { name, email, role, initials, avatarUrl } = useAdminProfile();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="flex items-center gap-2.5 rounded-lg p-1 pr-2 text-left hover:bg-muted" aria-label="Account menu">
          <Avatar className="h-9 w-9">
            {avatarUrl && <AvatarImage src={avatarUrl} alt="" className="object-cover" />}
            <AvatarFallback className="bg-primary text-xs font-semibold text-primary-foreground">{initials}</AvatarFallback>
          </Avatar>
          {!compact && (
            <span className="hidden min-w-0 leading-tight lg:block">
              <span className="block max-w-[160px] truncate text-sm font-medium">{name}</span>
              <span className="block text-xs text-muted-foreground">{role}</span>
            </span>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <span className="block truncate text-sm font-medium">{name}</span>
          <span className="block truncate text-xs text-muted-foreground">{email}</span>
          <span className="mt-1 inline-block rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary">{role}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/admin/profile"><UserRound className="mr-2 h-4 w-4" />My Profile</Link>
        </DropdownMenuItem>
        {hasPermission('team.manage') && (
          <DropdownMenuItem asChild>
            <Link to="/admin/team"><UsersRound className="mr-2 h-4 w-4" />Team</Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link to="/admin/settings"><Settings className="mr-2 h-4 w-4" />Settings</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href="/" target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-2 h-4 w-4" />View Store</a>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={signOut} className="text-destructive focus:text-destructive">
          <LogOut className="mr-2 h-4 w-4" />Sign Out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
