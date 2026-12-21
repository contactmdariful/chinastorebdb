import { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Search, Menu, MapPin, User, X, ChevronRight, ChevronDown, Home, Flame, ShoppingBag, LayoutGrid, Compass, Phone, Info, Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { useSiteInfo } from '@/hooks/useSettings';
import { useHeaderMenu } from '@/hooks/useMenus';
import { useAnnouncementBar } from '@/hooks/useAnnouncementBar';
import { useCategoryTree } from '@/hooks/useCategoryTree';
import CartPopover from './CartPopover';
import { cn } from '@/lib/utils';
import logoFallback from '@/assets/logo.png';
import { getOptimizedImageUrl } from '@/lib/imageUtils';
import SearchSuggestions, { useSuggestions } from '@/components/layout/SearchSuggestions';
import type { Suggestion } from '@/lib/searchSuggest';

const Header = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
  const [expandedMobileCategory, setExpandedMobileCategory] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<'categories' | 'menu'>('categories');
  const { t } = useLanguage();
  const { user, isAdmin, isStaff } = useAuth();
  const { data: siteInfo, isLoading: siteInfoLoading } = useSiteInfo();
  const { data: menuData } = useHeaderMenu();
  const { data: announcementConfig, isLoading: announcementLoading } = useAnnouncementBar();
  const { data: categoryTree } = useCategoryTree();
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => { setSearchOpen(false); }, [location.pathname]);

  // Suggestions: which of the three search boxes has focus, and the highlighted row (-1 = none).
  const [focused, setFocused] = useState<'' | 'desktop' | 'mobile' | 'drawer'>('');
  const [activeIdx, setActiveIdx] = useState(-1);
  const sugg = useSuggestions(searchQuery);
  useEffect(() => { setActiveIdx(-1); }, [searchQuery]);

  const finishSearch = () => { setSearchQuery(''); setSearchOpen(false); setMobileMenuOpen(false); setFocused(''); };
  const goAll = () => {
    if (!searchQuery.trim()) return;
    navigate(`/shop?search=${encodeURIComponent(searchQuery.trim())}`);
    finishSearch();
  };
  const pick = (s: Suggestion) => { navigate(`/product/${s.slug}`); finishSearch(); };
  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (focused && activeIdx >= 0 && activeIdx < sugg.items.length) { pick(sugg.items[activeIdx]); return; }
    goAll();
  };
  const onSearchKey = (e: React.KeyboardEvent) => {
    const rows = sugg.items.length + 1;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIdx((i) => (i + 1) % rows); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIdx((i) => (i <= 0 ? rows - 1 : i - 1)); }
    else if (e.key === 'Escape') { setFocused(''); if (searchOpen) setSearchOpen(false); }
  };
  const box = (which: 'desktop' | 'mobile' | 'drawer', className?: string) => focused === which && sugg.enough && (
    <SearchSuggestions items={sugg.items} pending={sugg.pending} text={searchQuery} active={activeIdx} onActive={setActiveIdx} onPick={pick} onAll={goAll} className={className} />
  );
  const inputProps = (which: 'desktop' | 'mobile' | 'drawer') => ({
    value: searchQuery, autoComplete: 'off', onKeyDown: onSearchKey,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setSearchQuery(e.target.value),
    onFocus: () => setFocused(which), onBlur: () => setFocused((f) => (f === which ? '' : f)),
  });

  const siteName = siteInfo?.name_en || 'ChinaStoreBD';
  const logoUrl = siteInfo?.header_logo_url || siteInfo?.logo_url || logoFallback;
  const menuItems = menuData?.items || [];
  const hasCustomMenu = menuItems.length > 0;

  const defaultMenuItems = [
    { id: '1', title_en: 'Home', url: '/', icon: 'home' },
    { id: '2', title_en: 'Hot Deals', url: '/shop?featured=true', icon: 'flame' },
    { id: '3', title_en: 'Shop', url: '/shop' },
    { id: '4', title_en: 'About', url: '/about' },
    { id: '5', title_en: 'Contact', url: '/contact' },
  ];

  const navItems = hasCustomMenu ? menuItems : defaultMenuItems;

  const isNavActive = (url: string) => {
    if (url === '/') return location.pathname === '/';
    const [urlPath, urlSearch] = url.split('?');
    if (location.pathname !== urlPath && !location.pathname.startsWith(urlPath + '/')) return false;
    if (urlSearch) {
      const urlParams = new URLSearchParams(urlSearch);
      const currentParams = new URLSearchParams(location.search);
      for (const [key, value] of urlParams.entries()) {
        if (currentParams.get(key) !== value) return false;
      }
      return true;
    }
    return !location.search;
  };

  const getNavIcon = (item: any) => {
    const iconKey = item.icon || '';
    const cls = 'h-[1.15em] w-[1.15em] shrink-0';
    const url = String(item.url || '');
    if (iconKey === 'home' || item.title_en === 'Home') return <Home className={cls} />;
    if (iconKey === 'flame' || item.title_en === 'Hot Deals') return <Flame className={cls} />;
    if (item.title_en === 'Track Order') return <MapPin className={cls} />;
    if (item.title_en === 'Shop' || url === '/shop') return <ShoppingBag className={cls} />;
    if (item.title_en === 'About' || url === '/about') return <Info className={cls} />;
    if (item.title_en === 'Contact' || url === '/contact') return <Mail className={cls} />;
    return null;
  };

  return (
    <header className="sticky top-0 z-50 w-full">
      {/* ═══ Announcement — thin strip ═══ */}
      {!announcementLoading && announcementConfig?.is_active && announcementConfig?.text ? (
        <div className="bg-secondary text-secondary-foreground text-xs overflow-hidden">
          <div className="container mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between h-8">
            <div className="flex-1 overflow-hidden">
              <div className="whitespace-nowrap" style={{ animation: `scroll-left ${announcementConfig.scroll_speed ?? 8}s linear infinite` }}>
                <span className="inline-flex items-center gap-2">
                  <span>🚚</span>
                  <span className="font-medium tracking-wide text-white/80">{announcementConfig.text}</span>
                </span>
              </div>
            </div>
            <Link to="/track-order" className="hidden sm:flex items-center gap-1 text-xs text-white/60 hover:text-primary transition-colors ml-4 shrink-0">
              <MapPin className="h-3 w-3" />
              Track Order
            </Link>
          </div>
        </div>
      ) : null}

      {/* ═══ Main bar — mobile: one glass row. Desktop (lg+): a floating rounded bar that scales with the screen:
          every size inside it is in em, and --hb (the bar's font size) follows the viewport width, so a 1024px
          laptop and a 2560px monitor get the same proportions. ═══ */}
      <div className="px-2.5 pt-2 sm:px-4 lg:px-[clamp(8px,1.1vw,24px)]">
        <div
          className="mx-auto w-full max-w-[min(96vw,2400px)] rounded-[1.35rem] border border-border/60 bg-background/90 px-2.5 backdrop-blur-xl shadow-[0_10px_26px_-14px_hsl(var(--primary)/0.45)] sm:px-4 lg:px-[1.1em] lg:text-[length:var(--hb)] lg:rounded-[1.7em] lg:shadow-[0_14px_34px_-16px_hsl(var(--primary)/0.4)]"
          style={{ ['--hb' as string]: 'clamp(12.5px, 0.42vw + 8.2px, 21px)' }}
        >
          <div className="flex items-center h-[3.25rem] sm:h-16 lg:h-[4.6em] gap-2 sm:gap-4 lg:gap-[1em]">
            {/* Mobile hamburger */}
            <Button
              variant="ghost"
              size="icon"
              aria-label="Open menu"
              className="lg:hidden shrink-0 h-10 w-10 rounded-xl bg-muted/70 hover:bg-muted"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </Button>

            {/* Logo */}
            <Link to="/" className="shrink-0">
              <img
                src={getOptimizedImageUrl(logoUrl, 180, 80)}
                srcSet={`${getOptimizedImageUrl(logoUrl, 180, 80)} 1x, ${getOptimizedImageUrl(logoUrl, 360, 80)} 2x`}
                alt={siteName}
                width={180}
                height={50}
                decoding="async"
                style={{ height: `${siteInfo?.header_logo_height || 36}px` }}
                className={cn("w-auto max-w-[120px] lg:!h-[2.5em] lg:max-w-[12em] object-contain max-h-8 sm:max-h-none lg:max-h-[2.9em]", siteInfoLoading && !siteInfo && "invisible")}
              />
            </Link>

            <span aria-hidden className="hidden lg:block h-[2.6em] w-px shrink-0 bg-border/80" />

            {/* Categories dropdown (outside the scrolling link list, so the menu is never clipped) */}
            <div
              className="relative hidden lg:block shrink-0"
              onMouseEnter={() => setCategoryDropdownOpen(true)}
              onMouseLeave={() => setCategoryDropdownOpen(false)}
            >
              <button className={cn(
                "flex items-center gap-[0.45em] px-[0.9em] h-[2.7em] text-[1em] font-semibold rounded-full transition-all whitespace-nowrap",
                categoryDropdownOpen
                  ? "bg-primary text-primary-foreground"
                  : "text-foreground hover:bg-muted"
              )}>
                <LayoutGrid className="h-[1.2em] w-[1.2em]" />
                Categories
                <ChevronDown className={cn("h-[1em] w-[1em] transition-transform duration-200", categoryDropdownOpen && "rotate-180")} />
              </button>

              {/* Mega dropdown */}
              {categoryDropdownOpen && (
                <div className="absolute left-0 top-full pt-2 z-50 text-sm">
                  <div className="w-[320px] bg-card border border-border/60 rounded-2xl shadow-2xl py-2 animate-in fade-in slide-in-from-top-2 duration-150">
                    {categoryTree?.map((cat) => (
                      <div key={cat.id} className="relative group/cat">
                        <Link
                          to={`/category/${cat.slug}`}
                          className="flex items-center justify-between px-4 py-2.5 text-sm text-foreground hover:bg-primary/5 hover:text-primary transition-colors rounded-lg mx-1"
                          onClick={() => setCategoryDropdownOpen(false)}
                        >
                          <div className="flex items-center gap-3">
                            {cat.image_url ? (
                              <img src={getOptimizedImageUrl(cat.image_url, 64)} alt={cat.name_en} className="h-8 w-8 rounded-xl object-cover border border-border/50" loading="lazy" decoding="async" width={32} height={32} />
                            ) : (
                              <span className="h-8 w-8 rounded-xl bg-primary/10 flex items-center justify-center text-xs font-bold text-primary">{cat.name_en.charAt(0)}</span>
                            )}
                            <span className="font-medium">{cat.name_en}</span>
                          </div>
                          {cat.children.length > 0 && <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                        </Link>
                        {cat.children.length > 0 && (
                          <div className="hidden group-hover/cat:block absolute left-full top-0 min-w-[220px] bg-card border border-border rounded-2xl shadow-xl py-2 ml-1">
                            {cat.children.map((child) => (
                              <Link
                                key={child.id}
                                to={`/category/${child.slug}`}
                                className="block px-4 py-2.5 text-sm text-foreground hover:bg-primary/5 hover:text-primary transition-colors rounded-lg mx-1"
                                onClick={() => setCategoryDropdownOpen(false)}
                              >
                                {child.name_en}
                              </Link>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                    <div className="border-t border-border mt-1 pt-1 mx-1">
                      <Link
                        to="/shop"
                        className="block px-4 py-2.5 text-sm font-semibold text-primary hover:bg-primary/5 transition-colors rounded-lg"
                        onClick={() => setCategoryDropdownOpen(false)}
                      >
                        View All Products →
                      </Link>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Desktop nav — links with an orange underline on the current page */}
            <nav aria-label="Main" className="hidden lg:flex items-center gap-[0.2em] min-w-0 py-[0.9em] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:mx-auto">
              {navItems.map((item) => {
                const active = isNavActive(item.url);
                const icon = getNavIcon(item);
                return (
                  <Link
                    key={item.id}
                    to={item.url}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      "relative flex shrink-0 items-center gap-[0.4em] px-[0.9em] h-[2.7em] text-[1em] font-semibold whitespace-nowrap rounded-full transition-all",
                      active
                        ? "text-primary bg-primary/10 after:absolute after:left-[18%] after:right-[18%] after:-bottom-[0.55em] after:h-[0.25em] after:rounded-full after:bg-primary"
                        : "text-foreground/80 hover:text-foreground hover:bg-muted"
                    )}
                  >
                    {icon && <span className="hidden min-[1120px]:contents">{icon}</span>}
                    {item.title_en}
                  </Link>
                );
              })}
            </nav>

            <span aria-hidden className="hidden lg:block h-[2.6em] w-px shrink-0 bg-border/80" />

            {/* Desktop search — always visible, shrinks and grows with the space left */}
            <form onSubmit={handleSearch} role="search" className="relative hidden lg:flex items-center flex-1 basis-[9em] min-w-[8em] max-w-[27em] h-[2.9em] rounded-full border border-border/70 bg-background shadow-sm pl-[0.9em] pr-[0.2em] focus-within:ring-2 focus-within:ring-primary/40">
              <Search className="h-[1.3em] w-[1.3em] shrink-0 text-foreground/70" />
              <input
                type="search"
                aria-label="Search products"
                placeholder="Search products..."
                {...inputProps('desktop')}
                className="min-w-0 flex-1 bg-transparent px-[0.7em] text-[1em] text-foreground placeholder:text-muted-foreground outline-none [&::-webkit-search-cancel-button]:hidden"
              />
              <button type="submit" aria-label="Search" className="flex h-[2.45em] shrink-0 items-center justify-center rounded-full bg-primary px-[1.1em] text-primary-foreground shadow transition-colors hover:bg-primary/90">
                <Search className="h-[1.3em] w-[1.3em]" />
              </button>
              {box('desktop', 'min-w-[22rem]')}
            </form>

            {/* Actions — right side */}
            <div className="flex items-center gap-1.5 lg:gap-[0.6em] ml-auto lg:ml-0 shrink-0">
              {/* Mobile: search icon opens the search box under the bar */}
              <Button
                variant="ghost"
                size="icon"
                className={cn("lg:hidden h-10 w-10 rounded-xl hover:bg-muted", searchOpen ? "bg-primary text-primary-foreground hover:bg-primary/90" : "bg-muted/70")}
                aria-label={searchOpen ? "Close search" : "Search"}
                aria-expanded={searchOpen}
                onClick={() => setSearchOpen((o) => !o)}
              >
                {searchOpen ? <X className="h-5 w-5" /> : <Search className="h-5 w-5" />}
              </Button>

              {/* Phone (very wide screens only) */}
              {siteInfo?.phone && (
                <a href={`tel:${siteInfo.phone}`} className="hidden min-[1700px]:flex items-center gap-1.5 text-[0.95em] text-muted-foreground hover:text-primary transition-colors px-2 whitespace-nowrap">
                  <Phone className="h-[1.1em] w-[1.1em]" />
                  <span className="font-medium">{siteInfo.phone}</span>
                </a>
              )}

              {/* Account */}
              <Link
                to={user && !isAdmin && !isStaff ? "/account" : "/customer/login"}
                aria-label={user && !isAdmin && !isStaff ? "My account" : "Login"}
                className="hidden lg:flex h-[2.9em] w-[2.9em] items-center justify-center rounded-[0.9em] border border-border/70 bg-background text-foreground shadow-sm transition-all hover:border-primary/50 hover:text-primary"
              >
                <User className="h-[1.45em] w-[1.45em]" />
              </Link>

              {/* Cart */}
              <div className="flex items-center">
                <CartPopover />
              </div>
            </div>
          </div>
          {/* Mobile and tablet: slides open under the bar when the search icon is tapped */}
          {searchOpen && (
            <form onSubmit={handleSearch} className="relative pb-2.5 animate-in fade-in slide-in-from-top-1 duration-150 lg:hidden">
              <Search className="pointer-events-none absolute left-3.5 top-[calc(50%-0.3125rem)] h-[18px] w-[18px] -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                enterKeyHint="search"
                placeholder="Search products, brands…"
                aria-label="Search products"
                {...inputProps('mobile')}
                className="h-11 rounded-full border-border/70 bg-muted/60 pl-10 pr-4 text-base focus-visible:ring-1 focus-visible:ring-primary"
                autoFocus
              />
              {box('mobile', 'top-[calc(100%-0.25rem)]')}
            </form>
          )}
        </div>
      </div>

      {/* ═══ Mobile menu — full screen overlay ═══ */}
      {mobileMenuOpen && (
        <>
          <div
            className="lg:hidden fixed inset-0 z-[55] bg-foreground/40 backdrop-blur-sm animate-in fade-in duration-200"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="lg:hidden fixed inset-y-0 left-0 z-[60] w-[300px] bg-background animate-in slide-in-from-left duration-300 shadow-2xl flex flex-col">
            {/* Drawer header */}
            <div className="flex items-center justify-between h-16 px-4 border-b border-border">
              <img src={getOptimizedImageUrl(logoUrl, 240, 80)} alt={siteName} width={180} height={50} className="h-8 w-auto max-w-[120px] object-contain" loading="lazy" decoding="async" />
              <Button variant="ghost" size="icon" className="h-9 w-9" aria-label="Close menu" onClick={() => setMobileMenuOpen(false)}>
                <X className="h-5 w-5" />
              </Button>
            </div>

            {/* Mobile search */}
            <div className="p-3 border-b border-border">
              <form onSubmit={handleSearch} className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="search"
                  placeholder="Search products..."
                  {...inputProps('drawer')}
                  className="pl-10 h-10 rounded-xl"
                />
                {box('drawer')}
              </form>
            </div>

            {/* Tab switcher */}
            <div className="flex border-b border-border">
              <button
                className={cn("flex-1 py-2.5 text-sm font-semibold transition-colors",
                  mobileTab === 'categories' ? "text-primary border-b-2 border-primary" : "text-muted-foreground"
                )}
                onClick={() => setMobileTab('categories')}
              >
                Categories
              </button>
              <button
                className={cn("flex-1 py-2.5 text-sm font-semibold transition-colors",
                  mobileTab === 'menu' ? "text-primary border-b-2 border-primary" : "text-muted-foreground"
                )}
                onClick={() => setMobileTab('menu')}
              >
                Menu
              </button>
            </div>

            {/* Tab content */}
            <div className="flex-1 overflow-y-auto overscroll-contain">
              {mobileTab === 'categories' ? (
                <div className="py-2">
                <Link
                  to="/shop"
                  className="flex items-center gap-3 px-4 py-3 text-sm font-medium hover:bg-muted/50 transition-colors"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <span className="h-8 w-8 rounded-xl bg-primary/10 flex items-center justify-center">
                    <LayoutGrid className="h-4 w-4 text-primary" />
                  </span>
                  All Products
                  <ChevronRight className="h-4 w-4 text-muted-foreground ml-auto" />
                </Link>

                {categoryTree?.map((cat) => (
                  <div key={cat.id}>
                    <button
                      className="flex items-center justify-between w-full px-4 py-3 text-sm font-medium hover:bg-muted/50 transition-colors text-left"
                      onClick={() => {
                        if (cat.children.length > 0) {
                          setExpandedMobileCategory(expandedMobileCategory === cat.id ? null : cat.id);
                        } else {
                          navigate(`/category/${cat.slug}`);
                          setMobileMenuOpen(false);
                        }
                      }}
                    >
                      <div className="flex items-center gap-3">
                        {cat.image_url ? (
                          <img src={getOptimizedImageUrl(cat.image_url, 64)} alt={cat.name_en} className="h-8 w-8 rounded-xl object-cover border border-border/50" loading="lazy" decoding="async" width={32} height={32} />
                        ) : (
                          <span className="h-8 w-8 rounded-xl bg-muted flex items-center justify-center text-xs font-bold text-muted-foreground">{cat.name_en.charAt(0)}</span>
                        )}
                        <span>{cat.name_en}</span>
                      </div>
                      {cat.children.length > 0 ? (
                        <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", expandedMobileCategory === cat.id && "rotate-180")} />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      )}
                    </button>
                    {expandedMobileCategory === cat.id && cat.children.length > 0 && (
                      <div className="bg-muted/30">
                        {cat.children.map((child) => (
                          <Link
                            key={child.id}
                            to={`/category/${child.slug}`}
                            className="block px-4 pl-14 py-2.5 text-sm text-muted-foreground hover:text-primary transition-colors"
                            onClick={() => setMobileMenuOpen(false)}
                          >
                            {child.name_en}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
                </div>
              ) : (
                <div className="py-2">
                {navItems.map((item) => {
                  const active = isNavActive(item.url);
                  const icon = getNavIcon(item);
                  return (
                    <Link
                      key={item.id}
                      to={item.url}
                      className={cn(
                        "flex items-center gap-3 px-4 py-3 text-sm font-medium transition-all",
                        active ? "text-primary bg-primary/5" : "hover:bg-muted/50"
                      )}
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      {icon ? (
                        <span className="h-8 w-8 rounded-xl bg-muted flex items-center justify-center">{icon}</span>
                      ) : (
                        <span className="h-8 w-8 rounded-xl bg-muted flex items-center justify-center text-xs font-bold text-muted-foreground">{item.title_en.charAt(0)}</span>
                      )}
                      <span>{item.title_en}</span>
                    </Link>
                  );
                })}
                <div className="my-2 mx-4 border-t border-border" />
                <Link
                  to="/track-order"
                  className="flex items-center gap-3 px-4 py-3 text-sm font-medium hover:bg-muted/50 transition-colors"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <span className="h-8 w-8 rounded-xl bg-muted flex items-center justify-center">
                    <MapPin className="h-4 w-4 text-muted-foreground" />
                  </span>
                  Track Order
                </Link>
                <Link
                  to={user && !isAdmin && !isStaff ? "/account" : "/customer/login"}
                  className="flex items-center gap-3 px-4 py-3 text-sm font-medium hover:bg-muted/50 transition-colors"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <span className="h-8 w-8 rounded-xl bg-muted flex items-center justify-center">
                    <User className="h-4 w-4 text-muted-foreground" />
                  </span>
                  {user && !isAdmin && !isStaff ? 'My Account' : 'Login'}
                </Link>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </header>
  );
};

export default Header;
