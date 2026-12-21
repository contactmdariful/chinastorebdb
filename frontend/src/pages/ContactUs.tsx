import { useState } from 'react';
import Layout from '@/components/layout/Layout';
import SEOHead from '@/components/common/SEOHead';
import BreadcrumbSchema from '@/components/common/BreadcrumbSchema';
import { useStaticPage } from '@/hooks/useStaticPages';
import { useFooterSettings } from '@/hooks/useFooterSettings';
import { useSiteInfo } from '@/hooks/useSettings';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { Phone, Mail, MapPin, Clock, MessageCircle, Send } from 'lucide-react';
import DOMPurify from 'dompurify';

const ContactUs = () => {
  const { data: page, isLoading } = useStaticPage('contact-us');
  const { data: footerSettings } = useFooterSettings();
  const { data: siteInfo } = useSiteInfo();
  const { toast } = useToast();

  const [formData, setFormData] = useState({ name: '', email: '', subject: '', message: '' });
  const [submitting, setSubmitting] = useState(false);

  const siteName = siteInfo?.name_en || 'ChinaStoreBD';
  const title = page?.title_en || 'Contact Us';
  const content = page?.content_en ? DOMPurify.sanitize(page.content_en) : '';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setTimeout(() => {
      toast({
        title: 'Message Sent!',
        description: 'Thank you for contacting us. We will get back to you soon.',
      });
      setFormData({ name: '', email: '', subject: '', message: '' });
      setSubmitting(false);
    }, 800);
  };

  if (isLoading) {
    return (
      <Layout>
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
          <Skeleton className="h-48 w-full rounded-2xl" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Skeleton className="h-80" />
            <Skeleton className="h-80" />
          </div>
        </div>
      </Layout>
    );
  }

  const contactItems = [
    {
      icon: Phone,
      label: 'Phone',
      value: footerSettings?.contact_phone,
      href: footerSettings?.contact_phone ? `tel:${footerSettings.contact_phone}` : undefined,
    },
    {
      icon: MessageCircle,
      label: 'WhatsApp',
      value: footerSettings?.whatsapp_number,
      href: footerSettings?.whatsapp_number ? `https://wa.me/${footerSettings.whatsapp_number.replace(/\D/g, '')}` : undefined,
    },
    {
      icon: Mail,
      label: 'Email',
      value: footerSettings?.contact_email,
      href: footerSettings?.contact_email ? `mailto:${footerSettings.contact_email}` : undefined,
    },
    {
      icon: MapPin,
      label: 'Address',
      value: footerSettings?.contact_address,
    },
  ].filter(item => item.value);

  return (
    <Layout>
      <SEOHead
        title={`${page?.meta_title_en || title} - ${siteName}`}
        description={page?.meta_description_en || `Contact ${siteName} for any queries`}
        canonicalPath="/page/contact-us"
      />
      <BreadcrumbSchema
        items={[
          { name: 'Home', path: '/' },
          { name: 'Contact Us', path: '/page/contact-us' },
        ]}
      />

      <div className="page-header-minimal">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 text-center max-w-3xl">
          <h1 className="font-bold text-foreground">Get in Touch</h1>
          <p className="text-muted-foreground mt-2">We'd love to hear from you. Reach out anytime!</p>
        </div>
      </div>

      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-12 max-w-5xl space-y-10">
        {/* DB content */}
        {content && (
          <Card>
            <CardContent className="p-6 md:p-8">
              <div
                className="prose prose-lg dark:prose-invert max-w-none"
                dangerouslySetInnerHTML={{ __html: content }}
              />
            </CardContent>
          </Card>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 md:gap-8">
          {/* Contact Info + Business Hours */}
          <div className="space-y-6">
            {/* Contact Cards */}
            {contactItems.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {contactItems.map((item) => (
                  <Card key={item.label} className="hover:shadow-lg transition-shadow">
                    <CardContent className="p-5 flex items-start gap-4">
                      <div className="w-11 h-11 rounded-full bg-secondary/10 flex items-center justify-center shrink-0">
                        <item.icon className="w-5 h-5 text-primary" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm text-muted-foreground">{item.label}</p>
                        {item.href ? (
                          <a
                            href={item.href}
                            target={item.label === 'WhatsApp' ? '_blank' : undefined}
                            rel={item.label === 'WhatsApp' ? 'noopener noreferrer' : undefined}
                            className="text-foreground font-medium hover:text-primary transition-colors text-sm break-all"
                          >
                            {item.value}
                          </a>
                        ) : (
                          <p className="text-foreground font-medium text-sm">{item.value}</p>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            {/* Business Hours */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Clock className="w-5 h-5 text-primary" />
                  Business Hours
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Saturday - Thursday</span>
                  <span className="font-medium text-foreground">10:00 AM - 8:00 PM</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Friday</span>
                  <span className="font-medium text-foreground">Closed</span>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Contact Form */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Send className="w-5 h-5 text-primary" />
                Send us a Message
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="name">Name</Label>
                  <Input
                    id="name"
                    placeholder="Your name"
                    required
                    value={formData.name}
                    onChange={e => setFormData(prev => ({ ...prev, name: e.target.value }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="your@email.com"
                    required
                    value={formData.email}
                    onChange={e => setFormData(prev => ({ ...prev, email: e.target.value }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="subject">Subject</Label>
                  <Input
                    id="subject"
                    placeholder="How can we help?"
                    required
                    value={formData.subject}
                    onChange={e => setFormData(prev => ({ ...prev, subject: e.target.value }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="message">Message</Label>
                  <Textarea
                    id="message"
                    placeholder="Write your message here..."
                    rows={4}
                    required
                    value={formData.message}
                    onChange={e => setFormData(prev => ({ ...prev, message: e.target.value }))}
                  />
                </div>
                <Button type="submit" className="w-full" disabled={submitting}>
                  {submitting ? 'Sending...' : 'Send Message'}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </Layout>
  );
};

export default ContactUs;
