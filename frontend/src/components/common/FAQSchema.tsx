import { useEffect } from 'react';

export interface FAQItem {
  question: string;
  answer: string;
}

interface FAQSchemaProps {
  items: FAQItem[];
  id?: string;
}

/**
 * Injects FAQPage JSON-LD only when real FAQ items are provided.
 * Renders no visible UI; safe to place anywhere in the tree.
 *
 * Do NOT pass placeholder / fabricated questions. If a page has no
 * genuine FAQ content, simply don't render this component.
 */
const FAQSchema = ({ items, id = 'faq-schema' }: FAQSchemaProps) => {
  useEffect(() => {
    const clean = (items || []).filter(
      (i) => i && i.question && i.answer && i.question.trim() && i.answer.trim()
    );

    if (clean.length === 0) return;

    const schema = {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: clean.map((i) => ({
        '@type': 'Question',
        name: i.question.trim(),
        acceptedAnswer: {
          '@type': 'Answer',
          text: i.answer.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
        },
      })),
    };

    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.dataset.faqSchemaId = id;
    script.text = JSON.stringify(schema);
    document.head.appendChild(script);

    return () => {
      const existing = document.head.querySelector(
        `script[data-faq-schema-id="${id}"]`
      );
      if (existing) existing.remove();
    };
  }, [items, id]);

  return null;
};

export default FAQSchema;
