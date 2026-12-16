export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type DbPricingModel = 'per_page' | 'per_experiment' | 'per_record' | 'custom_quote';

export type DbBookingStatus =
  | 'negotiating'
  | 'confirmed'
  | 'in_progress'
  | 'submitted'
  | 'revision_requested'
  | 'completed'
  | 'cancelled';

export type DbOfferStatus = 'pending' | 'accepted' | 'rejected' | 'withdrawn' | 'superseded';

export type DbMessageType = 'text' | 'system' | 'offer' | 'attachment';

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string | null;
          avatar_url: string | null;
          email: string | null;
          role: 'user' | 'admin';
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          full_name?: string | null;
          avatar_url?: string | null;
          email?: string | null;
          role?: 'user' | 'admin';
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          full_name?: string | null;
          avatar_url?: string | null;
        };
        Relationships: [];
      };
      writer_profiles: {
        Row: {
          user_id: string;
          display_name: string;
          headline: string | null;
          bio: string | null;
          location: string | null;
          is_published: boolean;
          created_at: string;
          updated_at: string;
          photo_url: string | null;
          college: string;
          department: string;
          subjects: string[];
          turnaround: string;
          available: boolean;
          rating_average: number;
          review_count: number;
          completed_count: number;
        };
        Insert: {
          user_id: string;
          display_name: string;
          headline?: string | null;
          bio?: string | null;
          location?: string | null;
          is_published?: boolean;
          photo_url?: string | null;
          college?: string;
          department?: string;
          subjects?: string[];
          turnaround?: string;
          available?: boolean;
        };
        Update: {
          user_id?: string;
          display_name?: string;
          headline?: string | null;
          bio?: string | null;
          location?: string | null;
          is_published?: boolean;
          photo_url?: string | null;
          college?: string;
          department?: string;
          subjects?: string[];
          turnaround?: string;
          available?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: 'writer_profiles_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      service_categories: {
        Row: {
          id: string;
          name: string;
          slug: string;
          is_active: boolean;
          sort_order: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          is_active?: boolean;
          sort_order?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
          is_active?: boolean;
          sort_order?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      writer_services: {
        Row: {
          id: string;
          writer_id: string;
          category_id: string | null;
          title: string;
          description: string;
          pricing_model: DbPricingModel;
          listed_price_paise: number;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          writer_id: string;
          category_id?: string | null;
          title: string;
          description?: string;
          pricing_model: DbPricingModel;
          listed_price_paise: number;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          writer_id?: string;
          category_id?: string | null;
          title?: string;
          description?: string;
          pricing_model?: DbPricingModel;
          listed_price_paise?: number;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'writer_services_category_id_fkey';
            columns: ['category_id'];
            isOneToOne: false;
            referencedRelation: 'service_categories';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'writer_services_writer_id_fkey';
            columns: ['writer_id'];
            isOneToOne: false;
            referencedRelation: 'writer_profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
      portfolio_samples: {
        Row: {
          id: string;
          writer_id: string;
          storage_path: string;
          caption: string;
          sort_order: number;
          is_published: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          writer_id: string;
          storage_path: string;
          caption?: string;
          sort_order?: number;
          is_published?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          writer_id?: string;
          storage_path?: string;
          caption?: string;
          sort_order?: number;
          is_published?: boolean;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'portfolio_samples_writer_id_fkey';
            columns: ['writer_id'];
            isOneToOne: false;
            referencedRelation: 'writer_profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
      favorites: {
        Row: {
          customer_id: string;
          writer_id: string;
          created_at: string;
        };
        Insert: {
          customer_id: string;
          writer_id: string;
          created_at?: string;
        };
        Update: {
          customer_id?: string;
          writer_id?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'favorites_customer_id_fkey';
            columns: ['customer_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'favorites_writer_id_fkey';
            columns: ['writer_id'];
            isOneToOne: false;
            referencedRelation: 'writer_profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
      bookings: {
        Row: {
          id: string;
          customer_id: string;
          writer_id: string;
          service_id: string | null;
          service_title_snapshot: string;
          category_label: string;
          subject: string;
          quantity: number;
          deadline: string | null;
          instructions: string;
          requirements_text: string;
          requirements_version: number;
          customer_accepted_scope_version: number | null;
          writer_accepted_scope_version: number | null;
          listed_price_snapshot_paise: number;
          agreed_price_paise: number | null;
          status: DbBookingStatus;
          confirmed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'bookings_customer_id_fkey';
            columns: ['customer_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'bookings_writer_id_fkey';
            columns: ['writer_id'];
            isOneToOne: false;
            referencedRelation: 'writer_profiles';
            referencedColumns: ['user_id'];
          },
          {
            foreignKeyName: 'bookings_service_id_fkey';
            columns: ['service_id'];
            isOneToOne: false;
            referencedRelation: 'writer_services';
            referencedColumns: ['id'];
          },
        ];
      };
      booking_offers: {
        Row: {
          id: string;
          booking_id: string;
          proposed_by: string;
          amount_paise: number;
          requirements_version: number;
          status: DbOfferStatus;
          accepted_by: string | null;
          accepted_at: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'booking_offers_booking_id_fkey';
            columns: ['booking_id'];
            isOneToOne: false;
            referencedRelation: 'bookings';
            referencedColumns: ['id'];
          },
        ];
      };
      booking_messages: {
        Row: {
          id: string;
          booking_id: string;
          sender_id: string;
          message_type: DbMessageType;
          body: string;
          metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          booking_id: string;
          sender_id: string;
          message_type?: 'text';
          body: string;
          metadata?: Json;
          created_at?: string;
        };
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'booking_messages_booking_id_fkey';
            columns: ['booking_id'];
            isOneToOne: false;
            referencedRelation: 'bookings';
            referencedColumns: ['id'];
          },
        ];
      };
      booking_attachments: {
        Row: {
          id: string;
          booking_id: string;
          uploader_id: string;
          storage_path: string;
          file_name: string;
          mime_type: string;
          file_size_bytes: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          booking_id: string;
          uploader_id: string;
          storage_path: string;
          file_name: string;
          mime_type: string;
          file_size_bytes: number;
          created_at?: string;
        };
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'booking_attachments_booking_id_fkey';
            columns: ['booking_id'];
            isOneToOne: false;
            referencedRelation: 'bookings';
            referencedColumns: ['id'];
          },
        ];
      };
      booking_events: {
        Row: {
          id: string;
          booking_id: string;
          actor_id: string | null;
          event_type: string;
          payload: Json;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'booking_events_booking_id_fkey';
            columns: ['booking_id'];
            isOneToOne: false;
            referencedRelation: 'bookings';
            referencedColumns: ['id'];
          },
        ];
      };
      reviews: {
        Row: {
          id: string;
          booking_id: string;
          reviewer_id: string;
          writer_id: string;
          rating: number;
          body: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'reviews_booking_id_fkey';
            columns: ['booking_id'];
            isOneToOne: false;
            referencedRelation: 'bookings';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reviews_writer_id_fkey';
            columns: ['writer_id'];
            isOneToOne: false;
            referencedRelation: 'writer_profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
      notifications: {
        Row: {
          id: string;
          recipient_id: string;
          notification_type: string;
          title: string;
          body: string;
          data: Json;
          read_at: string | null;
          created_at: string;
        };
        Insert: never;
        Update: {
          read_at?: string | null;
        };
        Relationships: [];
      };
      reports: {
        Row: {
          id: string;
          reporter_id: string;
          target_user_id: string | null;
          booking_id: string | null;
          reason: string;
          details: string;
          status: 'open' | 'reviewing' | 'resolved' | 'dismissed';
          created_at: string;
        };
        Insert: {
          id?: string;
          reporter_id: string;
          target_user_id?: string | null;
          booking_id?: string | null;
          reason: string;
          details?: string;
          status?: 'open';
          created_at?: string;
        };
        Update: never;
        Relationships: [];
      };
      admin_audit_log: {
        Row: {
          id: string;
          admin_id: string;
          action: string;
          target_table: string;
          target_id: string | null;
          details: Json;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      create_booking_inquiry: {
        Args: {
          p_writer_id: string;
          p_service_id: string;
          p_subject?: string;
          p_quantity?: number;
          p_deadline?: string | null;
          p_instructions?: string;
          p_requirements_text?: string;
        };
        Returns: Database['public']['Tables']['bookings']['Row'];
      };
      create_booking_offer: {
        Args: {
          p_booking_id: string;
          p_amount_paise: number;
        };
        Returns: string;
      };
      accept_booking_offer: {
        Args: {
          p_offer_id: string;
        };
        Returns: Database['public']['Tables']['bookings']['Row'];
      };
      accept_booking_scope: {
        Args: {
          p_booking_id: string;
        };
        Returns: Database['public']['Tables']['bookings']['Row'];
      };
      update_booking_requirements: {
        Args: {
          p_booking_id: string;
          p_requirements_text: string;
          p_instructions?: string;
          p_deadline?: string | null;
        };
        Returns: Database['public']['Tables']['bookings']['Row'];
      };
      transition_booking_status: {
        Args: {
          p_booking_id: string;
          p_next_status: DbBookingStatus;
        };
        Returns: Database['public']['Tables']['bookings']['Row'];
      };
      create_booking_review: {
        Args: {
          p_booking_id: string;
          p_rating: number;
          p_body?: string;
        };
        Returns: Database['public']['Tables']['reviews']['Row'];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type TableRow<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row'];
