import { Link } from 'react-router-dom';
import { Phone, MessageCircle, Mail, MapPin, Truck, RotateCcw } from 'lucide-react';
import { PageTitle, Panel } from '@/components/account/shared';
import { useSiteInfo } from '@/hooks/useSettings';

export default function Support() {
  const { data: info } = useSiteInfo();
  const phone = (info?.phone ?? '').trim();
  const wa = phone.replace(/\D/g, '').replace(/^0/, '88');
  const rows = [
    phone && { icon: Phone, title: 'Call us', sub: phone, href: `tel:${phone}` },
    phone && { icon: MessageCircle, title: 'WhatsApp', sub: 'Chat with our team', href: `https://wa.me/${wa}` },
    info?.email && { icon: Mail, title: 'Email', sub: info.email, href: `mailto:${info.email}` },
  ].filter(Boolean) as { icon: typeof Phone; title: string; sub: string; href: string }[];
  return (
    <div>
      <PageTitle title="Help & Support" hint="Tell us your order number and we will sort it out" />
      <div className="grid gap-3 md:grid-cols-2">
        {rows.map(({ icon: Icon, title, sub, href }) => (
          <a key={title} href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noreferrer"><Panel className="flex items-center gap-3 transition-shadow hover:shadow-md">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary"><Icon className="h-5 w-5" /></span>
            <span><span className="block font-semibold">{title}</span><span className="block text-sm text-muted-foreground">{sub}</span></span></Panel></a>
        ))}
        {info?.address && <Panel className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary"><MapPin className="h-5 w-5" /></span><span className="text-sm">{info.address}</span></Panel>}
        <Link to="/account/track"><Panel className="flex items-center gap-3 hover:shadow-md"><Truck className="h-5 w-5 text-primary" /><span className="font-semibold">Where is my order?</span></Panel></Link>
        <Link to="/account/returns"><Panel className="flex items-center gap-3 hover:shadow-md"><RotateCcw className="h-5 w-5 text-primary" /><span className="font-semibold">Returns & refunds</span></Panel></Link>
      </div>
    </div>
  );
}
