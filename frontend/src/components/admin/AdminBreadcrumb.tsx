import { useLocation, Link } from 'react-router-dom';
import { ChevronRight, Home } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';

// Route configuration for breadcrumb labels (bilingual)
const routeLabels: Record<string, { en: string; bn: string }> = {
  '/admin': { en: 'Dashboard', bn: 'ড্যাশবোর্ড' },
  '/admin/orders': { en: 'Orders', bn: 'অর্ডার' },
  '/admin/products': { en: 'Products', bn: 'পণ্য' },
  '/admin/inventory': { en: 'Inventory', bn: 'ইনভেন্টরি' },
  '/admin/categories': { en: 'Categories', bn: 'ক্যাটাগরি' },
  '/admin/customers': { en: 'Customers', bn: 'গ্রাহক' },
  '/admin/reviews': { en: 'Reviews', bn: 'রিভিউ' },
  '/admin/coupons': { en: 'Coupons', bn: 'কুপন' },
  '/admin/offers': { en: 'Offers', bn: 'অফার' },
  '/admin/meta-events': { en: 'Meta events', bn: 'Meta ইভেন্ট' },
  '/admin/content': { en: 'Homepage', bn: 'হোমপেজ' },
  '/admin/pages': { en: 'Static Pages', bn: 'স্ট্যাটিক পেজ' },
  '/admin/banners': { en: 'Banners', bn: 'ব্যানার' },
  '/admin/popups': { en: 'Popups', bn: 'পপ-আপ' },
  '/admin/purchasing': { en: 'Purchasing', bn: 'ক্রয়' },
  '/admin/redirects': { en: 'Redirects', bn: 'রিডাইরেক্ট' },
  '/admin/menus': { en: 'Menus', bn: 'মেনু' },
  '/admin/settings': { en: 'Settings', bn: 'সেটিংস' },
  '/admin/couriers': { en: 'Couriers', bn: 'কুরিয়ার' },
  '/admin/sms-logs': { en: 'Notifications', bn: 'নোটিফিকেশন' },
  '/admin/webhook-logs': { en: 'Webhook Logs', bn: 'ওয়েবহুক লগ' },
  '/admin/profile': { en: 'My Profile', bn: 'আমার প্রোফাইল' },
};

// Settings tab labels (bilingual)
const settingsTabLabels: Record<string, { en: string; bn: string }> = {
  'site-info': { en: 'Site Info', bn: 'সাইট তথ্য' },
  'branding': { en: 'Branding', bn: 'ব্র্যান্ডিং' },
  'clarity': { en: 'Microsoft Clarity', bn: 'মাইক্রোসফট ক্ল্যারিটি' },
  'ga4': { en: 'Google Analytics 4', bn: 'গুগল অ্যানালিটিক্স ৪' },
  'google-ads': { en: 'Google Ads', bn: 'গুগল অ্যাডস' },
  'gtm': { en: 'Google Tag Manager', bn: 'গুগল ট্যাগ ম্যানেজার' },
  'tiktok': { en: 'TikTok Pixel & API', bn: 'টিকটক পিক্সেল ও এপিআই' },
  'utm': { en: 'Campaign tags (UTM)', bn: 'ক্যাম্পেইন ট্যাগ (UTM)' },
  'meta-tracking': { en: 'Meta Pixel & CAPI', bn: 'মেটা পিক্সেল ও CAPI' },
  'purchase-info': { en: 'Delivery & Guarantee', bn: 'ডেলিভারি ও গ্যারান্টি' },
  'theme': { en: 'Theme', bn: 'থিম' },
  'shipping': { en: 'Shipping', bn: 'শিপিং' },
  'sms': { en: 'SMS', bn: 'এসএমএস' },
  'inventory-alerts': { en: 'Inventory Alerts', bn: 'ইনভেন্টরি এলার্ট' },
  'payment': { en: 'Payment Gateway', bn: 'পেমেন্ট গেটওয়ে' },
  'advance-payment': { en: 'Advance Payment', bn: 'অগ্রিম পেমেন্ট' },
  'security': { en: 'Sign-in Security', bn: 'সাইন-ইন সিকিউরিটি' },
  'backups': { en: 'Backups', bn: 'ব্যাকআপ' },
  'risk': { en: 'Risk Advice', bn: 'ঝুঁকি পরামর্শ' },
  'recovery': { en: 'Recovery Messages', bn: 'রিকভারি মেসেজ' },
  'email': { en: 'E-mail', bn: 'ইমেইল' },
  'order-team': { en: 'Order Team', bn: 'অর্ডার টিম' },
  'order-limits': { en: 'Order Limits', bn: 'অর্ডার লিমিট' },
};

// Common labels
const commonLabels = {
  details: { en: 'Details', bn: 'বিস্তারিত' },
  new: { en: 'Add new', bn: 'নতুন যোগ' },
  edit: { en: 'Edit', bn: 'এডিট' },
};

const AdminBreadcrumb = () => {
  const location = useLocation();
  const pathname = location.pathname;
  const searchParams = new URLSearchParams(location.search);
  const { language } = useLanguage();
  
  // Helper to get label in current language
  const getLabel = (labels: { en: string; bn: string }) => labels[language];
  
  // Build breadcrumb items
  const getBreadcrumbItems = () => {
    const items: { label: string; href?: string }[] = [];
    
    // Always start with Dashboard
    if (pathname !== '/admin') {
      items.push({ 
        label: getLabel(routeLabels['/admin']), 
        href: '/admin' 
      });
    }
    
    // Handle settings with tabs
    if (pathname === '/admin/settings') {
      const tab = searchParams.get('tab');
      items.push({ 
        label: getLabel(routeLabels['/admin/settings']), 
        href: '/admin/settings?tab=site-info' 
      });
      
      if (tab && settingsTabLabels[tab]) {
        items.push({ label: getLabel(settingsTabLabels[tab]) });
      }
      return items;
    }
    
    // Handle other routes
    const routeLabel = routeLabels[pathname];
    if (routeLabel) {
      items.push({ label: getLabel(routeLabel) });
    } else {
      // Handle dynamic routes like /admin/orders/123
      const segments = pathname.split('/').filter(Boolean);
      if (segments.length > 2) {
        const parentPath = `/${segments.slice(0, 2).join('/')}`;
        const parentLabel = routeLabels[parentPath];
        if (parentLabel) {
          items.push({ label: getLabel(parentLabel), href: parentPath });
          const last = segments[segments.length - 1];
          items.push({ label: getLabel(last === 'new' ? commonLabels.new : last === 'edit' ? commonLabels.edit : commonLabels.details) });
        }
      }
    }
    
    return items;
  };
  
  const breadcrumbItems = getBreadcrumbItems();
  
  // Don't show breadcrumb on dashboard
  if (pathname === '/admin' || breadcrumbItems.length === 0) {
    return null;
  }
  
  return (
    <Breadcrumb className="mb-4">
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink asChild>
            <Link to="/admin" className="flex items-center gap-1 text-muted-foreground hover:text-foreground">
              <Home className="h-3.5 w-3.5" />
              <span className="sr-only">Dashboard</span>
            </Link>
          </BreadcrumbLink>
        </BreadcrumbItem>
        
        {breadcrumbItems.map((item, index) => (
          <BreadcrumbItem key={index}>
            <BreadcrumbSeparator>
              <ChevronRight className="h-3.5 w-3.5" />
            </BreadcrumbSeparator>
            {item.href ? (
              <BreadcrumbLink asChild>
                <Link to={item.href} className="text-muted-foreground hover:text-foreground">
                  {item.label}
                </Link>
              </BreadcrumbLink>
            ) : (
              <BreadcrumbPage className="font-medium">
                {item.label}
              </BreadcrumbPage>
            )}
          </BreadcrumbItem>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  );
};

export default AdminBreadcrumb;
