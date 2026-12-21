import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { viaBoot } from '@/lib/storefrontBoot';

export interface FooterSettings {
  id: string;
  contact_phone: string | null;
  contact_email: string | null;
  contact_address: string | null;
  facebook_url: string | null;
  instagram_url: string | null;
  youtube_url: string | null;
  tiktok_url: string | null;
  whatsapp_number: string | null;
  copyright_text_en: string | null;
  about_text_en: string | null;
  payment_methods: string | null;
  whatsapp_message: string | null;
  payment_image_url: string | null;
  /** JSON text; read it with parseFooterDesign. */
  design: string | null;
}

export interface FooterLink {
  id: string;
  group_name_en: string;
  title_en: string;
  url: string;
  sort_order: number;
  is_active: boolean;
}

export const useFooterSettings = () => {
  return useQuery({
    queryKey: ['footer-settings'],
    queryFn: () => viaBoot('footer_settings', async () => {
      const { data, error } = await supabase
        .from('footer_settings')
        .select('id, contact_phone, contact_email, contact_address, facebook_url, instagram_url, youtube_url, tiktok_url, whatsapp_number, copyright_text_en, about_text_en, payment_methods, whatsapp_message, payment_image_url, design')
        .maybeSingle();
      
      if (error) throw error;
      return data as FooterSettings | null;
    }),
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
    refetchOnWindowFocus: false,
  });
};

export const useUpdateFooterSettings = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (updates: Partial<FooterSettings>) => {
      const { data: existing } = await supabase
        .from('footer_settings')
        .select('id')
        .maybeSingle();
      
      if (existing) {
        const { error } = await supabase
          .from('footer_settings')
          .update(updates)
          .eq('id', existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('footer_settings')
          .insert([updates]);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['footer-settings'] });
    },
  });
};

export const useFooterLinks = () => {
  return useQuery({
    queryKey: ['footer-links'],
    queryFn: () => viaBoot('footer_links', async () => {
      const { data, error } = await supabase
        .from('footer_links')
        .select('id, group_name_en, title_en, url, sort_order, is_active')
        .eq('is_active', true)
        .order('group_name_en', { ascending: true })
        .order('sort_order', { ascending: true });
      
      if (error) throw error;
      return data as FooterLink[];
    }),
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
    refetchOnWindowFocus: false,
  });
};

export const useCreateFooterLink = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (link: Omit<FooterLink, 'id'>) => {
      const { error } = await supabase
        .from('footer_links')
        .insert([link]);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['footer-links'] });
    },
  });
};

export const useUpdateFooterLink = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: Partial<FooterLink> }) => {
      const { error } = await supabase
        .from('footer_links')
        .update(updates)
        .eq('id', id);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['footer-links'] });
    },
  });
};

export const useDeleteFooterLink = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('footer_links')
        .delete()
        .eq('id', id);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['footer-links'] });
    },
  });
};

export const useReorderFooterLinks = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (links: { id: string; sort_order: number }[]) => {
      const updates = links.map(({ id, sort_order }) => 
        supabase
          .from('footer_links')
          .update({ sort_order })
          .eq('id', id)
      );
      
      const results = await Promise.all(updates);
      const error = results.find(r => r.error)?.error;
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['footer-links'] });
    },
  });
};
