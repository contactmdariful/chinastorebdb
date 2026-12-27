import { Link } from 'react-router-dom';
import { safeLink, type SectionSettings } from '@/lib/homepageSections';

interface Props {
  title?: string | null;
  subtitle?: string | null;
  settings: SectionSettings | null;
}

/** A home-page text block: heading, short text (plain text, line breaks kept) and an optional button. */
export default function HomeRichText({ title, subtitle, settings }: Props) {
  const body = (settings?.body || '').trim();
  const href = safeLink(settings?.button_url);
  const label = (settings?.button_label || '').trim();
  if (!title && !subtitle && !body) return null;
  const button = href && label
    ? href.startsWith('/')
      ? <Link to={href} className="mt-4 inline-flex h-10 items-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90">{label}</Link>
      : <a href={href} rel="noopener noreferrer" className="mt-4 inline-flex h-10 items-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90">{label}</a>
    : null;
  return (
    <section className="section-container" data-home-section="text">
      <div className="mx-auto max-w-3xl text-center">
        {title && <h2 className="text-lg font-bold text-foreground sm:text-xl lg:text-2xl">{title}</h2>}
        {subtitle && <p className="mt-1 text-xs text-muted-foreground sm:text-sm">{subtitle}</p>}
        {body && <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-foreground/80 sm:text-base">{body}</p>}
        {button}
      </div>
    </section>
  );
}
