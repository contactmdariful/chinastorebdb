export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.4"
  }
  public: {
    Tables: {
      abandoned_checkouts: {
        Row: {
          cart_items: Json
          converted_order_id: string | null
          created_at: string
          customer_address: string | null
          customer_name: string | null
          customer_phone: string
          device_id: string | null
          expires_at: string
          id: string
          ip_address: string | null
          notified: boolean
          rating: number | null
          rating_source: string | null
          recovered: boolean
          shipping_zone: string | null
          status: string
          subtotal: number
          total: number
          updated_at: string
        }
        Insert: {
          cart_items?: Json
          converted_order_id?: string | null
          created_at?: string
          customer_address?: string | null
          customer_name?: string | null
          customer_phone: string
          device_id?: string | null
          expires_at?: string
          id?: string
          ip_address?: string | null
          notified?: boolean
          rating?: number | null
          rating_source?: string | null
          recovered?: boolean
          shipping_zone?: string | null
          status?: string
          subtotal?: number
          total?: number
          updated_at?: string
        }
        Update: {
          cart_items?: Json
          converted_order_id?: string | null
          created_at?: string
          customer_address?: string | null
          customer_name?: string | null
          customer_phone?: string
          device_id?: string | null
          expires_at?: string
          id?: string
          ip_address?: string | null
          notified?: boolean
          rating?: number | null
          rating_source?: string | null
          recovered?: boolean
          shipping_zone?: string | null
          status?: string
          subtotal?: number
          total?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "abandoned_checkouts_converted_order_id_fkey"
            columns: ["converted_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      activity_logs: {
        Row: {
          action: string
          created_at: string
          details: Json | null
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: string | null
          user_id: string | null
        }
        Insert: {
          action: string
          created_at?: string
          details?: Json | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          details?: Json | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      banners: {
        Row: {
          created_at: string
          id: string
          image_url: string
          is_active: boolean
          link_url: string | null
          mobile_image_url: string | null
          placement: string
          sort_order: number
          subtitle_en: string | null
          title_en: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          image_url: string
          is_active?: boolean
          link_url?: string | null
          mobile_image_url?: string | null
          placement?: string
          sort_order?: number
          subtitle_en?: string | null
          title_en?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          image_url?: string
          is_active?: boolean
          link_url?: string | null
          mobile_image_url?: string | null
          placement?: string
          sort_order?: number
          subtitle_en?: string | null
          title_en?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      blocked_entries: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          reason: string | null
          type: string
          value: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          reason?: string | null
          type: string
          value: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          reason?: string | null
          type?: string
          value?: string
        }
        Relationships: []
      }
      brands: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          logo_url: string | null
          name: string
          slug: string
          sort_order: number
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          logo_url?: string | null
          name: string
          slug: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          logo_url?: string | null
          name?: string
          slug?: string
          sort_order?: number
        }
        Relationships: []
      }
      categories: {
        Row: {
          created_at: string
          id: string
          image_url: string | null
          is_active: boolean
          name_en: string
          parent_id: string | null
          seo_description: string | null
          seo_title: string | null
          short_description: string | null
          slug: string
          sort_order: number
          type: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          image_url?: string | null
          is_active?: boolean
          name_en: string
          parent_id?: string | null
          seo_description?: string | null
          seo_title?: string | null
          short_description?: string | null
          slug: string
          sort_order?: number
          type?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          image_url?: string | null
          is_active?: boolean
          name_en?: string
          parent_id?: string | null
          seo_description?: string | null
          seo_title?: string | null
          short_description?: string | null
          slug?: string
          sort_order?: number
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      colors: {
        Row: {
          created_at: string
          hex_code: string
          id: string
          is_active: boolean
          name: string
        }
        Insert: {
          created_at?: string
          hex_code?: string
          id?: string
          is_active?: boolean
          name: string
        }
        Update: {
          created_at?: string
          hex_code?: string
          id?: string
          is_active?: boolean
          name?: string
        }
        Relationships: []
      }
      courier_status_events: {
        Row: {
          created_at: string
          event_key: string
          id: string
          order_id: string
          outcome: string
          previous_status: string
          provider: string
          raw_status: string
          reason: string | null
          result: string
          resulting_status: string
          source: string
          target_status: string | null
        }
        Insert: {
          created_at?: string
          event_key: string
          id?: string
          order_id: string
          outcome: string
          previous_status: string
          provider: string
          raw_status: string
          reason?: string | null
          result: string
          resulting_status: string
          source: string
          target_status?: string | null
        }
        Update: {
          created_at?: string
          event_key?: string
          id?: string
          order_id?: string
          outcome?: string
          previous_status?: string
          provider?: string
          raw_status?: string
          reason?: string | null
          result?: string
          resulting_status?: string
          source?: string
          target_status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "courier_status_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      courier_sync_leases: {
        Row: {
          lease_token: string
          lease_until: string
          order_id: string
        }
        Insert: {
          lease_token: string
          lease_until: string
          order_id: string
        }
        Update: {
          lease_token?: string
          lease_until?: string
          order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "courier_sync_leases_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      courier_tracking_messages: {
        Row: {
          consignment_id: string | null
          id: string
          message: string
          order_id: string
          provider: string
          provider_time: string | null
          received_at: string
        }
        Insert: {
          consignment_id?: string | null
          id?: string
          message: string
          order_id: string
          provider: string
          provider_time?: string | null
          received_at?: string
        }
        Update: {
          consignment_id?: string | null
          id?: string
          message?: string
          order_id?: string
          provider?: string
          provider_time?: string | null
          received_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "courier_tracking_messages_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      couriers: {
        Row: {
          api_key: string | null
          api_secret: string | null
          code: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          settings: Json | null
          updated_at: string
          webhook_token: string | null
        }
        Insert: {
          api_key?: string | null
          api_secret?: string | null
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          settings?: Json | null
          updated_at?: string
          webhook_token?: string | null
        }
        Update: {
          api_key?: string | null
          api_secret?: string | null
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          settings?: Json | null
          updated_at?: string
          webhook_token?: string | null
        }
        Relationships: []
      }
      customer_auth_tokens: {
        Row: {
          created_at: string
          customer_id: string
          expires_at: string
          id: string
          token: string
        }
        Insert: {
          created_at?: string
          customer_id: string
          expires_at: string
          id?: string
          token: string
        }
        Update: {
          created_at?: string
          customer_id?: string
          expires_at?: string
          id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_auth_tokens_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_otps: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          is_used: boolean
          otp: string
          phone: string
        }
        Insert: {
          created_at?: string
          expires_at: string
          id?: string
          is_used?: boolean
          otp: string
          phone: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          is_used?: boolean
          otp?: string
          phone?: string
        }
        Relationships: []
      }
      customers: {
        Row: {
          address: string | null
          area: string | null
          auth_user_id: string | null
          block_reason: string | null
          cancelled_orders: number
          city: string | null
          created_at: string
          deleted_at: string | null
          email: string | null
          id: string
          ip_address: string | null
          is_blocked: boolean
          is_deleted: boolean
          name: string
          notes: string | null
          phone: string
          risk_score: number
          successful_orders: number
          total_orders: number
          updated_at: string
        }
        Insert: {
          address?: string | null
          area?: string | null
          auth_user_id?: string | null
          block_reason?: string | null
          cancelled_orders?: number
          city?: string | null
          created_at?: string
          deleted_at?: string | null
          email?: string | null
          id?: string
          ip_address?: string | null
          is_blocked?: boolean
          is_deleted?: boolean
          name: string
          notes?: string | null
          phone: string
          risk_score?: number
          successful_orders?: number
          total_orders?: number
          updated_at?: string
        }
        Update: {
          address?: string | null
          area?: string | null
          auth_user_id?: string | null
          block_reason?: string | null
          cancelled_orders?: number
          city?: string | null
          created_at?: string
          deleted_at?: string | null
          email?: string | null
          id?: string
          ip_address?: string | null
          is_blocked?: boolean
          is_deleted?: boolean
          name?: string
          notes?: string | null
          phone?: string
          risk_score?: number
          successful_orders?: number
          total_orders?: number
          updated_at?: string
        }
        Relationships: []
      }
      expense_categories: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          is_recurring: boolean
          name_en: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          is_recurring?: boolean
          name_en: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          is_recurring?: boolean
          name_en?: string
        }
        Relationships: []
      }
      expenses: {
        Row: {
          amount: number
          category_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          expense_date: string
          id: string
          is_paid: boolean
          payment_method: string
          reference: string | null
          updated_at: string
        }
        Insert: {
          amount?: number
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          expense_date?: string
          id?: string
          is_paid?: boolean
          payment_method?: string
          reference?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          expense_date?: string
          id?: string
          is_paid?: boolean
          payment_method?: string
          reference?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "expenses_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      fb_purchase_events: {
        Row: {
          created_at: string
          error_message: string | null
          event_id: string
          event_name: string
          id: string
          last_retry_at: string | null
          order_id: string
          payload: Json | null
          response: Json | null
          retry_count: number
          sent_at: string | null
          status: string
        }
        Insert: {
          created_at?: string
          error_message?: string | null
          event_id: string
          event_name?: string
          id?: string
          last_retry_at?: string | null
          order_id: string
          payload?: Json | null
          response?: Json | null
          retry_count?: number
          sent_at?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          event_id?: string
          event_name?: string
          id?: string
          last_retry_at?: string | null
          order_id?: string
          payload?: Json | null
          response?: Json | null
          retry_count?: number
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "fb_purchase_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      footer_links: {
        Row: {
          created_at: string
          group_name_en: string
          id: string
          is_active: boolean
          sort_order: number
          title_en: string
          url: string
        }
        Insert: {
          created_at?: string
          group_name_en: string
          id?: string
          is_active?: boolean
          sort_order?: number
          title_en: string
          url?: string
        }
        Update: {
          created_at?: string
          group_name_en?: string
          id?: string
          is_active?: boolean
          sort_order?: number
          title_en?: string
          url?: string
        }
        Relationships: []
      }
      footer_settings: {
        Row: {
          about_text_en: string | null
          contact_address: string | null
          contact_email: string | null
          contact_phone: string | null
          copyright_text: string | null
          copyright_text_en: string | null
          created_at: string
          facebook_url: string | null
          id: string
          instagram_url: string | null
          payment_methods: string | null
          show_newsletter: boolean
          show_payment_icons: boolean
          show_social_links: boolean
          tiktok_url: string | null
          updated_at: string
          whatsapp_message: string | null
          payment_image_url: string | null
          design: string | null
          whatsapp_number: string | null
          youtube_url: string | null
        }
        Insert: {
          about_text_en?: string | null
          contact_address?: string | null
          contact_email?: string | null
          contact_phone?: string | null
          copyright_text?: string | null
          copyright_text_en?: string | null
          created_at?: string
          facebook_url?: string | null
          id?: string
          instagram_url?: string | null
          payment_methods?: string | null
          show_newsletter?: boolean
          show_payment_icons?: boolean
          show_social_links?: boolean
          tiktok_url?: string | null
          updated_at?: string
          whatsapp_message?: string | null
          payment_image_url?: string | null
          design?: string | null
          whatsapp_number?: string | null
          youtube_url?: string | null
        }
        Update: {
          about_text_en?: string | null
          contact_address?: string | null
          contact_email?: string | null
          contact_phone?: string | null
          copyright_text?: string | null
          copyright_text_en?: string | null
          created_at?: string
          facebook_url?: string | null
          id?: string
          instagram_url?: string | null
          payment_methods?: string | null
          show_newsletter?: boolean
          show_payment_icons?: boolean
          show_social_links?: boolean
          tiktok_url?: string | null
          updated_at?: string
          whatsapp_message?: string | null
          payment_image_url?: string | null
          design?: string | null
          whatsapp_number?: string | null
          youtube_url?: string | null
        }
        Relationships: []
      }
      fraud_check_cache: {
        Row: {
          cached_at: string | null
          checked_at: string
          courier_data: Json | null
          expires_at: string | null
          failed_deliveries: number | null
          id: string
          is_fallback: boolean | null
          phone: string
          rating: number | null
          result: Json | null
          source: string | null
          successful_deliveries: number | null
          total_deliveries: number | null
          updated_at: string | null
        }
        Insert: {
          cached_at?: string | null
          checked_at?: string
          courier_data?: Json | null
          expires_at?: string | null
          failed_deliveries?: number | null
          id?: string
          is_fallback?: boolean | null
          phone: string
          rating?: number | null
          result?: Json | null
          source?: string | null
          successful_deliveries?: number | null
          total_deliveries?: number | null
          updated_at?: string | null
        }
        Update: {
          cached_at?: string | null
          checked_at?: string
          courier_data?: Json | null
          expires_at?: string | null
          failed_deliveries?: number | null
          id?: string
          is_fallback?: boolean | null
          phone?: string
          rating?: number | null
          result?: Json | null
          source?: string | null
          successful_deliveries?: number | null
          total_deliveries?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      homepage_sections: {
        Row: {
          config: Json
          created_at: string
          id: string
          is_visible: boolean
          section_key: string
          settings: Json
          sort_order: number
          subtitle_en: string | null
          title_en: string
          updated_at: string
        }
        Insert: {
          config?: Json
          created_at?: string
          id?: string
          is_visible?: boolean
          section_key: string
          settings?: Json
          sort_order?: number
          subtitle_en?: string | null
          title_en: string
          updated_at?: string
        }
        Update: {
          config?: Json
          created_at?: string
          id?: string
          is_visible?: boolean
          section_key?: string
          settings?: Json
          sort_order?: number
          subtitle_en?: string | null
          title_en?: string
          updated_at?: string
        }
        Relationships: []
      }
      income_categories: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          name_en: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name_en: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name_en?: string
        }
        Relationships: []
      }
      incomes: {
        Row: {
          amount: number
          category_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          income_date: string
          reference: string | null
          updated_at: string
        }
        Insert: {
          amount?: number
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          income_date?: string
          reference?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          income_date?: string
          reference?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "incomes_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "income_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_items: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          menu_id: string
          parent_id: string | null
          sort_order: number
          title_en: string
          url: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          menu_id: string
          parent_id?: string | null
          sort_order?: number
          title_en: string
          url?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          menu_id?: string
          parent_id?: string | null
          sort_order?: number
          title_en?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_items_menu_id_fkey"
            columns: ["menu_id"]
            isOneToOne: false
            referencedRelation: "menus"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_items_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
        ]
      }
      menus: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          location: string
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          location: string
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          location?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      meta_event_log: {
        Row: {
          created_at: string
          event_id: string | null
          event_name: string
          http_status: number | null
          id: string
          meta_response: Json | null
          order_id: string | null
          retry_count: number
          skip_reason: string | null
          source: string
          status_after: string | null
          status_before: string | null
          success: boolean | null
          test_mode: boolean
        }
        Insert: {
          created_at?: string
          event_id?: string | null
          event_name: string
          http_status?: number | null
          id?: string
          meta_response?: Json | null
          order_id?: string | null
          retry_count?: number
          skip_reason?: string | null
          source: string
          status_after?: string | null
          status_before?: string | null
          success?: boolean | null
          test_mode?: boolean
        }
        Update: {
          created_at?: string
          event_id?: string | null
          event_name?: string
          http_status?: number | null
          id?: string
          meta_response?: Json | null
          order_id?: string | null
          retry_count?: number
          skip_reason?: string | null
          source?: string
          status_after?: string | null
          status_before?: string | null
          success?: boolean | null
          test_mode?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "meta_event_log_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_outbox: {
        Row: {
          attempts: number
          created_at: string
          event_id: string
          event_name: string
          event_time: string
          http_status: number | null
          id: string
          last_error: string | null
          lease_token: string | null
          lease_until: string | null
          next_attempt_at: string
          order_id: string
          sent_at: string | null
          state: string
          updated_at: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          event_id: string
          event_name: string
          event_time: string
          http_status?: number | null
          id?: string
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          next_attempt_at?: string
          order_id: string
          sent_at?: string | null
          state?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          event_id?: string
          event_name?: string
          event_time?: string
          http_status?: number | null
          id?: string
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          next_attempt_at?: string
          order_id?: string
          sent_at?: string | null
          state?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "meta_outbox_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      newsletter_subscribers: {
        Row: {
          created_at: string
          email: string
          id: string
          is_active: boolean
          subscribed_at: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          is_active?: boolean
          subscribed_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          is_active?: boolean
          subscribed_at?: string
        }
        Relationships: []
      }
      order_advance_payments: {
        Row: {
          admin_note: string | null
          created_at: string
          customer_id: string | null
          customer_note: string | null
          id: string
          order_id: string
          rejection_reason: string | null
          required_amount: number
          screenshot_url: string | null
          selected_payment_method_id: string | null
          sender_mobile: string | null
          submitted_at: string | null
          transaction_id: string | null
          updated_at: string
          verification_status: string
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          admin_note?: string | null
          created_at?: string
          customer_id?: string | null
          customer_note?: string | null
          id?: string
          order_id: string
          rejection_reason?: string | null
          required_amount?: number
          screenshot_url?: string | null
          selected_payment_method_id?: string | null
          sender_mobile?: string | null
          submitted_at?: string | null
          transaction_id?: string | null
          updated_at?: string
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          admin_note?: string | null
          created_at?: string
          customer_id?: string | null
          customer_note?: string | null
          id?: string
          order_id?: string
          rejection_reason?: string | null
          required_amount?: number
          screenshot_url?: string | null
          selected_payment_method_id?: string | null
          sender_mobile?: string | null
          submitted_at?: string | null
          transaction_id?: string | null
          updated_at?: string
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_advance_payments_selected_payment_method_id_fkey"
            columns: ["selected_payment_method_id"]
            isOneToOne: false
            referencedRelation: "payment_methods"
            referencedColumns: ["id"]
          },
        ]
      }
      order_events: {
        Row: {
          actor_id: string | null
          created_at: string
          details: Json | null
          event_type: string
          field: string | null
          id: string
          new_value: string | null
          old_value: string | null
          order_id: string
          source: string
        }
        Insert: {
          actor_id?: string | null
          created_at?: string
          details?: Json | null
          event_type: string
          field?: string | null
          id?: string
          new_value?: string | null
          old_value?: string | null
          order_id: string
          source?: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          details?: Json | null
          event_type?: string
          field?: string | null
          id?: string
          new_value?: string | null
          old_value?: string | null
          order_id?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          color: string | null
          cost_price: number | null
          extra_cost: number | null
          created_at: string
          id: string
          order_id: string
          product_id: string
          product_name: string
          product_price: number
          quantity: number
          size: string
          total: number
        }
        Insert: {
          color?: string | null
          cost_price?: number | null
          extra_cost?: number | null
          created_at?: string
          id?: string
          order_id: string
          product_id: string
          product_name: string
          product_price: number
          quantity?: number
          size?: string
          total?: number
        }
        Update: {
          color?: string | null
          cost_price?: number | null
          extra_cost?: number | null
          created_at?: string
          id?: string
          order_id?: string
          product_id?: string
          product_name?: string
          product_price?: number
          quantity?: number
          size?: string
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      order_limit_notifications: {
        Row: {
          device_id: string | null
          id: string
          ip_address: string | null
          is_sent: boolean
          notified_at: string
          phone: string
        }
        Insert: {
          device_id?: string | null
          id?: string
          ip_address?: string | null
          is_sent?: boolean
          notified_at?: string
          phone: string
        }
        Update: {
          device_id?: string | null
          id?: string
          ip_address?: string | null
          is_sent?: boolean
          notified_at?: string
          phone?: string
        }
        Relationships: []
      }
      order_sms_dispatch_config: {
        Row: {
          callback_url: string
          id: number
          publishable_key: string
        }
        Insert: {
          callback_url: string
          id?: number
          publishable_key: string
        }
        Update: {
          callback_url?: string
          id?: number
          publishable_key?: string
        }
        Relationships: []
      }
      order_sms_jobs: {
        Row: {
          attempts: number
          created_at: string
          due_at: string
          id: string
          last_error: string | null
          lease_token: string | null
          lease_until: string | null
          order_created: boolean
          order_id: string
          order_status: string
          state: string
          updated_at: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          due_at: string
          id?: string
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          order_created?: boolean
          order_id: string
          order_status: string
          state?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          due_at?: string
          id?: string
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          order_created?: boolean
          order_id?: string
          order_status?: string
          state?: string
          updated_at?: string
        }
        Relationships: []
      }
      orders: {
        Row: {
          admin_notes: string | null
          advance_payment_amount: number | null
          advance_payment_method: string | null
          advance_payment_status: string
          advance_payment_zone: string | null
          booking_status: string
          checkout_request_id: string | null
          confirmed_at: string | null
          consignment_id: string | null
          courier_id: string | null
          created_at: string
          customer_address: string
          customer_id: string
          customer_name: string
          customer_phone: string
          deleted_at: string | null
          device_id: string | null
          discount_amount: number | null
          discount_note: string | null
          exception_reason: string | null
          fb_click_id: string | null
          fb_source: string | null
          fbc: string | null
          fbp: string | null
          id: string
          ip_address: string | null
          is_deleted: boolean
          is_flagged: boolean
          meta_checkout_url: string | null
          meta_click_time: string | null
          meta_client_user_agent: string | null
          landing_slug: string | null
          meta_landing_url: string | null
          notes: string | null
          order_number: string | null
          packing_status: string
          payment_status: string
          payment_transaction_id: string | null
          pickup_status: string
          recovery_metadata: Json | null
          requires_advance_payment: boolean
          return_status: string
          risk_score: number
          shipping_cost: number
          shipping_zone: string
          status: string
          subtotal: number
          total: number
          tracking_code: string | null
          updated_at: string
        }
        Insert: {
          admin_notes?: string | null
          advance_payment_amount?: number | null
          advance_payment_method?: string | null
          advance_payment_status?: string
          advance_payment_zone?: string | null
          booking_status?: string
          checkout_request_id?: string | null
          confirmed_at?: string | null
          consignment_id?: string | null
          courier_id?: string | null
          created_at?: string
          customer_address: string
          customer_id: string
          customer_name: string
          customer_phone: string
          deleted_at?: string | null
          device_id?: string | null
          discount_amount?: number | null
          discount_note?: string | null
          exception_reason?: string | null
          fb_click_id?: string | null
          fb_source?: string | null
          fbc?: string | null
          fbp?: string | null
          id?: string
          ip_address?: string | null
          is_deleted?: boolean
          is_flagged?: boolean
          meta_checkout_url?: string | null
          meta_click_time?: string | null
          meta_client_user_agent?: string | null
          landing_slug?: string | null
          meta_landing_url?: string | null
          notes?: string | null
          order_number?: string | null
          packing_status?: string
          payment_status?: string
          payment_transaction_id?: string | null
          pickup_status?: string
          recovery_metadata?: Json | null
          requires_advance_payment?: boolean
          return_status?: string
          risk_score?: number
          shipping_cost?: number
          shipping_zone?: string
          status?: string
          subtotal?: number
          total?: number
          tracking_code?: string | null
          updated_at?: string
        }
        Update: {
          admin_notes?: string | null
          advance_payment_amount?: number | null
          advance_payment_method?: string | null
          advance_payment_status?: string
          advance_payment_zone?: string | null
          booking_status?: string
          checkout_request_id?: string | null
          confirmed_at?: string | null
          consignment_id?: string | null
          courier_id?: string | null
          created_at?: string
          customer_address?: string
          customer_id?: string
          customer_name?: string
          customer_phone?: string
          deleted_at?: string | null
          device_id?: string | null
          discount_amount?: number | null
          discount_note?: string | null
          exception_reason?: string | null
          fb_click_id?: string | null
          fb_source?: string | null
          fbc?: string | null
          fbp?: string | null
          id?: string
          ip_address?: string | null
          is_deleted?: boolean
          is_flagged?: boolean
          meta_checkout_url?: string | null
          meta_click_time?: string | null
          meta_client_user_agent?: string | null
          landing_slug?: string | null
          meta_landing_url?: string | null
          notes?: string | null
          order_number?: string | null
          packing_status?: string
          payment_status?: string
          payment_transaction_id?: string | null
          pickup_status?: string
          recovery_metadata?: Json | null
          requires_advance_payment?: boolean
          return_status?: string
          risk_score?: number
          shipping_cost?: number
          shipping_zone?: string
          status?: string
          subtotal?: number
          total?: number
          tracking_code?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_courier_id_fkey"
            columns: ["courier_id"]
            isOneToOne: false
            referencedRelation: "couriers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_courier_id_fkey"
            columns: ["courier_id"]
            isOneToOne: false
            referencedRelation: "couriers_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_methods: {
        Row: {
          account_type: string | null
          allow_screenshot: boolean
          created_at: string
          id: string
          instructions_bn: string | null
          is_enabled: boolean
          logo_url: string | null
          name: string
          payment_number: string | null
          require_sender_number: boolean
          require_transaction_id: boolean
          slug: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          account_type?: string | null
          allow_screenshot?: boolean
          created_at?: string
          id?: string
          instructions_bn?: string | null
          is_enabled?: boolean
          logo_url?: string | null
          name: string
          payment_number?: string | null
          require_sender_number?: boolean
          require_transaction_id?: boolean
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          account_type?: string | null
          allow_screenshot?: boolean
          created_at?: string
          id?: string
          instructions_bn?: string | null
          is_enabled?: boolean
          logo_url?: string | null
          name?: string
          payment_number?: string | null
          require_sender_number?: boolean
          require_transaction_id?: boolean
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount: number
          created_at: string
          customer_id: string | null
          gateway_response: Json | null
          id: string
          method: string
          order_id: string
          status: string
          transaction_id: string | null
        }
        Insert: {
          amount: number
          created_at?: string
          customer_id?: string | null
          gateway_response?: Json | null
          id?: string
          method?: string
          order_id: string
          status?: string
          transaction_id?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          customer_id?: string | null
          gateway_response?: Json | null
          id?: string
          method?: string
          order_id?: string
          status?: string
          transaction_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      permissions: {
        Row: {
          created_at: string
          description: string | null
          group_name: string
          id: string
          key: string
          label: string | null
        }
        Insert: {
          created_at?: string
          description?: string | null
          group_name?: string
          id?: string
          key: string
          label?: string | null
        }
        Update: {
          created_at?: string
          description?: string | null
          group_name?: string
          id?: string
          key?: string
          label?: string | null
        }
        Relationships: []
      }
      product_categories: {
        Row: {
          category_id: string
          id: string
          product_id: string
        }
        Insert: {
          category_id: string
          id?: string
          product_id: string
        }
        Update: {
          category_id?: string
          id?: string
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_categories_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_categories_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_images: {
        Row: {
          alt_text: string | null
          created_at: string
          id: string
          image_url: string
          product_id: string
          sort_order: number
        }
        Insert: {
          alt_text?: string | null
          created_at?: string
          id?: string
          image_url: string
          product_id: string
          sort_order?: number
        }
        Update: {
          alt_text?: string | null
          created_at?: string
          id?: string
          image_url?: string
          product_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_images_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_reviews: {
        Row: {
          is_verified: boolean
          district: string | null
          image_url: string | null
          comment: string | null
          created_at: string
          customer_name: string
          customer_phone: string | null
          id: string
          is_approved: boolean
          product_id: string
          rating: number
          review_text: string | null
          updated_at: string
        }
        Insert: {
          is_verified?: boolean
          district?: string | null
          image_url?: string | null
          comment?: string | null
          created_at?: string
          customer_name: string
          customer_phone?: string | null
          id?: string
          is_approved?: boolean
          product_id: string
          rating?: number
          review_text?: string | null
          updated_at?: string
        }
        Update: {
          is_verified?: boolean
          district?: string | null
          image_url?: string | null
          comment?: string | null
          created_at?: string
          customer_name?: string
          customer_phone?: string | null
          id?: string
          is_approved?: boolean
          product_id?: string
          rating?: number
          review_text?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_reviews_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_specifications: {
        Row: {
          created_at: string
          id: string
          product_id: string
          sort_order: number
          spec_key: string
          spec_value: string
        }
        Insert: {
          created_at?: string
          id?: string
          product_id: string
          sort_order?: number
          spec_key: string
          spec_value: string
        }
        Update: {
          created_at?: string
          id?: string
          product_id?: string
          sort_order?: number
          spec_key?: string
          spec_value?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_specifications_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_variants: {
        Row: {
          color_id: string | null
          compare_price: number | null
          created_at: string
          id: string
          image_url: string | null
          price: number | null
          product_id: string
          size_id: string | null
          sku_suffix: string | null
          stock: number
          weight_g: number | null
        }
        Insert: {
          color_id?: string | null
          compare_price?: number | null
          created_at?: string
          id?: string
          image_url?: string | null
          price?: number | null
          product_id: string
          size_id?: string | null
          sku_suffix?: string | null
          stock?: number
          weight_g?: number | null
        }
        Update: {
          color_id?: string | null
          compare_price?: number | null
          created_at?: string
          id?: string
          image_url?: string | null
          price?: number | null
          product_id?: string
          size_id?: string | null
          sku_suffix?: string | null
          stock?: number
          weight_g?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "product_variants_color_id_fkey"
            columns: ["color_id"]
            isOneToOne: false
            referencedRelation: "colors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_variants_size_id_fkey"
            columns: ["size_id"]
            isOneToOne: false
            referencedRelation: "sizes"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          faqs: Json | null
          highlights: Json | null
          quantity_tiers: Json | null
          cross_sell_ids: Json | null
          offer_ends_at: string | null
          warranty_terms: string | null
          warranty_text: string | null
          brand_id: string | null
          compare_price: number | null
          cost_price: number | null
          extra_cost: number | null
          created_at: string
          description_en: string | null
          description_html: string | null
          free_shipping: boolean
          id: string
          is_active: boolean
          is_featured: boolean
          name_en: string
          price: number
          short_description: string | null
          sku: string | null
          slug: string
          updated_at: string
          video_url: string | null
        }
        Insert: {
          faqs?: Json | null
          highlights?: Json | null
          quantity_tiers?: Json | null
          cross_sell_ids?: Json | null
          offer_ends_at?: string | null
          warranty_terms?: string | null
          warranty_text?: string | null
          brand_id?: string | null
          compare_price?: number | null
          cost_price?: number | null
          extra_cost?: number | null
          created_at?: string
          description_en?: string | null
          description_html?: string | null
          free_shipping?: boolean
          id?: string
          is_active?: boolean
          is_featured?: boolean
          name_en: string
          price?: number
          short_description?: string | null
          sku?: string | null
          slug: string
          updated_at?: string
          video_url?: string | null
        }
        Update: {
          faqs?: Json | null
          highlights?: Json | null
          quantity_tiers?: Json | null
          cross_sell_ids?: Json | null
          offer_ends_at?: string | null
          warranty_terms?: string | null
          warranty_text?: string | null
          brand_id?: string | null
          compare_price?: number | null
          cost_price?: number | null
          extra_cost?: number | null
          created_at?: string
          description_en?: string | null
          description_html?: string | null
          free_shipping?: boolean
          id?: string
          is_active?: boolean
          is_featured?: boolean
          name_en?: string
          price?: number
          short_description?: string | null
          sku?: string | null
          slug?: string
          updated_at?: string
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "products_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: false
            referencedRelation: "brands"
            referencedColumns: ["id"]
          },
        ]
      }
      return_inspections: {
        Row: {
          created_at: string
          damaged_qty: number
          good_qty: number
          id: string
          inspected_by: string | null
          note: string | null
          order_id: string
          order_item_id: string
          restocked: boolean
        }
        Insert: {
          created_at?: string
          damaged_qty?: number
          good_qty?: number
          id?: string
          inspected_by?: string | null
          note?: string | null
          order_id: string
          order_item_id: string
          restocked?: boolean
        }
        Update: {
          created_at?: string
          damaged_qty?: number
          good_qty?: number
          id?: string
          inspected_by?: string | null
          note?: string | null
          order_id?: string
          order_item_id?: string
          restocked?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "return_inspections_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "return_inspections_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: true
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          created_at: string
          id: string
          permission_key: string | null
          role: Database["public"]["Enums"]["app_role"]
        }
        Insert: {
          created_at?: string
          id?: string
          permission_key?: string | null
          role: Database["public"]["Enums"]["app_role"]
        }
        Update: {
          created_at?: string
          id?: string
          permission_key?: string | null
          role?: Database["public"]["Enums"]["app_role"]
        }
        Relationships: []
      }
      site_settings: {
        Row: {
          id: string
          key: string
          updated_at: string
          value: Json
        }
        Insert: {
          id?: string
          key: string
          updated_at?: string
          value?: Json
        }
        Update: {
          id?: string
          key?: string
          updated_at?: string
          value?: Json
        }
        Relationships: []
      }
      sizes: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          sort_order: number
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
        }
        Relationships: []
      }
      sms_logs: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message: string
          order_id: string | null
          order_number: string | null
          phone: string
          phone_number: string | null
          provider_response: Json | null
          response: Json | null
          sent_at: string | null
          sms_type: string | null
          status: string
          type: string | null
        }
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message: string
          order_id?: string | null
          order_number?: string | null
          phone: string
          phone_number?: string | null
          provider_response?: Json | null
          response?: Json | null
          sent_at?: string | null
          sms_type?: string | null
          status?: string
          type?: string | null
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message?: string
          order_id?: string | null
          order_number?: string | null
          phone?: string
          phone_number?: string | null
          provider_response?: Json | null
          response?: Json | null
          sent_at?: string | null
          sms_type?: string | null
          status?: string
          type?: string | null
        }
        Relationships: []
      }
      static_pages: {
        Row: {
          content_en: string | null
          created_at: string
          id: string
          is_active: boolean
          is_published: boolean
          meta_description_en: string | null
          meta_title_en: string | null
          slug: string
          title_en: string
          updated_at: string
        }
        Insert: {
          content_en?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          is_published?: boolean
          meta_description_en?: string | null
          meta_title_en?: string | null
          slug: string
          title_en: string
          updated_at?: string
        }
        Update: {
          content_en?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          is_published?: boolean
          meta_description_en?: string | null
          meta_title_en?: string | null
          slug?: string
          title_en?: string
          updated_at?: string
        }
        Relationships: []
      }
      stock_adjustments: {
        Row: {
          adjusted_by: string | null
          adjustment: number | null
          created_at: string
          id: string
          new_stock: number
          notes: string | null
          previous_stock: number
          product_id: string | null
          product_size_id: string | null
          reason: string | null
          size: string | null
          variant_id: string
        }
        Insert: {
          adjusted_by?: string | null
          adjustment?: number | null
          created_at?: string
          id?: string
          new_stock?: number
          notes?: string | null
          previous_stock?: number
          product_id?: string | null
          product_size_id?: string | null
          reason?: string | null
          size?: string | null
          variant_id: string
        }
        Update: {
          adjusted_by?: string | null
          adjustment?: number | null
          created_at?: string
          id?: string
          new_stock?: number
          notes?: string | null
          previous_stock?: number
          product_id?: string | null
          product_size_id?: string | null
          reason?: string | null
          size?: string | null
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_adjustments_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_adjustments_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      storefront_revision: {
        Row: {
          id: number
          rev: number
          updated_at: string
        }
        Insert: {
          id?: number
          rev?: number
          updated_at?: string
        }
        Update: {
          id?: number
          rev?: number
          updated_at?: string
        }
        Relationships: []
      }
      team_profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string | null
          full_name: string
          id: string
          is_active: boolean
          phone: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          full_name: string
          id?: string
          is_active?: boolean
          phone?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          full_name?: string
          id?: string
          is_active?: boolean
          phone?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      theme_settings: {
        Row: {
          config: Json
          created_at: string
          id: string
          is_active: boolean
          name: string
          updated_at: string
        }
        Insert: {
          config?: Json
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          config?: Json
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_permissions: {
        Row: {
          created_at: string
          id: string
          override_type: string
          permission: string | null
          permission_key: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          override_type?: string
          permission?: string | null
          permission_key?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          override_type?: string
          permission?: string | null
          permission_key?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      webhook_logs: {
        Row: {
          consignment_id: string | null
          courier_code: string | null
          created_at: string
          error_message: string | null
          event: string | null
          id: string
          ip_address: string | null
          order_id: string | null
          order_number: string | null
          payload: Json | null
          processed_at: string | null
          processing_result: string
          raw_status: string | null
          request_headers: Json | null
          response_sent: Json | null
          source: string
          status: string
          status_mapped: string | null
          status_received: string | null
        }
        Insert: {
          consignment_id?: string | null
          courier_code?: string | null
          created_at?: string
          error_message?: string | null
          event?: string | null
          id?: string
          ip_address?: string | null
          order_id?: string | null
          order_number?: string | null
          payload?: Json | null
          processed_at?: string | null
          processing_result?: string
          raw_status?: string | null
          request_headers?: Json | null
          response_sent?: Json | null
          source: string
          status?: string
          status_mapped?: string | null
          status_received?: string | null
        }
        Update: {
          consignment_id?: string | null
          courier_code?: string | null
          created_at?: string
          error_message?: string | null
          event?: string | null
          id?: string
          ip_address?: string | null
          order_id?: string | null
          order_number?: string | null
          payload?: Json | null
          processed_at?: string | null
          processing_result?: string
          raw_status?: string | null
          request_headers?: Json | null
          response_sent?: Json | null
          source?: string
          status?: string
          status_mapped?: string | null
          status_received?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      couriers_public: {
        Row: {
          code: string | null
          created_at: string | null
          id: string | null
          is_active: boolean | null
          name: string | null
          updated_at: string | null
        }
        Insert: {
          code?: string | null
          created_at?: string | null
          id?: string | null
          is_active?: boolean | null
          name?: string | null
          updated_at?: string | null
        }
        Update: {
          code?: string | null
          created_at?: string | null
          id?: string | null
          is_active?: boolean | null
          name?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      admin_dashboard_summary: { Args: { _today_start: string }; Returns: Json }
      admin_list_review_phones: {
        Args: never
        Returns: {
          customer_phone: string
          id: string
        }[]
      }
      admin_update_order_item_quantity: {
        Args: { _item_key: string; _order_id: string; _quantity: number }
        Returns: Json
      }
      apply_courier_status: {
        Args: {
          _expected_status: string
          _expected_version: string
          _lease_token?: string
          _order_id: string
          _outcome: string
          _provider: string
          _raw_status: string
          _source: string
          _target: string
        }
        Returns: Json
      }
      bulk_decrement_variant_stock: { Args: { _items: Json }; Returns: Json }
      claim_courier_sync_orders: {
        Args: { _lease_seconds?: number; _limit: number; _order_ids?: string[] }
        Returns: {
          consignment_id: string
          courier_id: string
          id: string
          lease_token: string
          order_number: string
          status: string
          status_version: string
          tracking_code: string
        }[]
      }
      claim_meta_outbox: {
        Args: { _lease_seconds?: number; _limit?: number }
        Returns: {
          attempts: number
          created_at: string
          event_id: string
          event_name: string
          event_time: string
          http_status: number | null
          id: string
          last_error: string | null
          lease_token: string | null
          lease_until: string | null
          next_attempt_at: string
          order_id: string
          sent_at: string | null
          state: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "meta_outbox"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_order_sms_jobs: {
        Args: never
        Returns: {
          attempts: number
          created_at: string
          due_at: string
          id: string
          last_error: string | null
          lease_token: string | null
          lease_until: string | null
          order_created: boolean
          order_id: string
          order_status: string
          state: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "order_sms_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      confirm_incomplete_order: { Args: { _order_id: string }; Returns: Json }
      courier_status_snapshot: { Args: { _order_id: string }; Returns: Json }
      courier_status_version: { Args: { _order_id: string }; Returns: string }
      decrement_variant_stock: {
        Args: { _color_name: string; _product_id: string; _quantity: number }
        Returns: {
          new_stock: number
          variant_id: string
        }[]
      }
      finish_order_sms_job: {
        Args: { p_error: string; p_id: string; p_lease: string }
        Returns: undefined
      }
      get_admin_auth_context: { Args: { _user_id: string }; Returns: Json }
      has_any_role: { Args: { _user_id: string }; Returns: boolean }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_entry_blocked: {
        Args: { _type: string; _value: string }
        Returns: boolean
      }
      order_free_shipping: { Args: { _order_id: string }; Returns: boolean }
      place_storefront_order: { Args: { _request: Json }; Returns: Json }
      public_order_lookup_secure: {
        Args: { _access_key: string; _order_number: string }
        Returns: Json
      }
      public_order_number: { Args: { _order_id: string }; Returns: string }
      reconcile_order_sms_schedule: { Args: never; Returns: undefined }
      record_return_inspection: {
        Args: { _items: Json; _order_id: string }
        Returns: Json
      }
      release_courier_sync_lease: {
        Args: { _lease_token: string; _order_id: string }
        Returns: undefined
      }
    }
    Enums: {
      app_role:
        | "super_admin"
        | "admin"
        | "manager"
        | "staff"
        | "support"
        | "technical"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: [
        "super_admin",
        "admin",
        "manager",
        "staff",
        "support",
        "technical",
      ],
    },
  },
} as const
