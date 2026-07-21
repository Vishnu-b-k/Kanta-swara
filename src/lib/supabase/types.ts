/**
 * Supabase Database Types
 *
 * This file is the hand-authored initial version.
 * Once your Supabase project is live, REPLACE this file with:
 *
 *   npx supabase gen types typescript --project-id YOUR_PROJECT_REF > src/lib/supabase/types.ts
 *
 * Or use the Supabase CLI local dev:
 *   npx supabase gen types typescript --local > src/lib/supabase/types.ts
 */

export type UserRole =
  | 'super_admin'
  | 'org_admin'
  | 'manager'
  | 'agent'
  | 'viewer';

export type AgentStatus = 'active' | 'inactive' | 'draft' | 'error';
export type WorkflowStatus = 'draft' | 'published' | 'archived';
export type CallDirection = 'inbound' | 'outbound';
export type CallOutcome =
  | 'completed'
  | 'transferred'
  | 'voicemail'
  | 'abandoned'
  | 'failed';
export type LeadStatus =
  | 'new'
  | 'contacted'
  | 'qualified'
  | 'converted'
  | 'lost';

export interface Database {
  public: {
    Tables: {
      organizations: {
        Row: {
          id: string;
          name: string;
          slug: string;
          logo_url: string | null;
          plan: string;
          max_agents: number;
          max_concurrent_calls: number;
          settings: Record<string, unknown>;
          is_active: boolean;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          logo_url?: string | null;
          plan?: string;
          max_agents?: number;
          max_concurrent_calls?: number;
          settings?: Record<string, unknown>;
          is_active?: boolean;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['organizations']['Insert']>;
      };

      profiles: {
        Row: {
          id: string;
          organization_id: string;
          full_name: string;
          email: string;
          avatar_url: string | null;
          role: UserRole;
          phone: string | null;
          is_active: boolean;
          last_seen_at: string | null;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          organization_id: string;
          full_name: string;
          email: string;
          avatar_url?: string | null;
          role?: UserRole;
          phone?: string | null;
          is_active?: boolean;
          last_seen_at?: string | null;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['profiles']['Insert']>;
      };

      agents: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          description: string | null;
          status: AgentStatus;
          workflow_id: string | null;
          voice_config: Record<string, unknown>;
          greeting: string;
          system_prompt: string;
          knowledge_base_ids: string[];
          active_calls: number;
          total_calls: number;
          avg_call_duration: number;
          success_rate: number;
          deployed_at: string | null;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['agents']['Row'],
          'id' | 'created_at' | 'updated_at' | 'active_calls' | 'total_calls' | 'avg_call_duration' | 'success_rate'
        > & { id?: string };
        Update: Partial<Database['public']['Tables']['agents']['Insert']>;
      };

      workflows: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          description: string | null;
          status: WorkflowStatus;
          contract: Record<string, unknown>;
          version: number;
          last_published_at: string | null;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['workflows']['Row'],
          'id' | 'created_at' | 'updated_at' | 'version'
        > & { id?: string };
        Update: Partial<Database['public']['Tables']['workflows']['Insert']>;
      };

      knowledge_bases: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          description: string | null;
          document_count: number;
          total_size_bytes: number;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['knowledge_bases']['Row'],
          'id' | 'created_at' | 'updated_at' | 'document_count' | 'total_size_bytes'
        > & { id?: string };
        Update: Partial<Database['public']['Tables']['knowledge_bases']['Insert']>;
      };

      crm_leads: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          phone: string;
          email: string | null;
          status: LeadStatus;
          source: string | null;
          notes: string | null;
          metadata: Record<string, unknown>;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['crm_leads']['Row'],
          'id' | 'created_at' | 'updated_at'
        > & { id?: string };
        Update: Partial<Database['public']['Tables']['crm_leads']['Insert']>;
      };

      conversations: {
        Row: {
          id: string;
          organization_id: string;
          agent_id: string;
          lead_id: string | null;
          direction: CallDirection;
          caller_number: string;
          caller_name: string | null;
          status: string;
          started_at: string;
          ended_at: string | null;
          duration_seconds: number;
          transcript: Record<string, unknown>[];
          sentiment: string | null;
          outcome: CallOutcome | null;
          recording_url: string | null;
          metadata: Record<string, unknown>;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['conversations']['Row'],
          'id' | 'created_at' | 'updated_at'
        > & { id?: string };
        Update: Partial<Database['public']['Tables']['conversations']['Insert']>;
      };

      analytics: {
        Row: {
          id: string;
          organization_id: string;
          agent_id: string | null;
          date: string;
          total_calls: number;
          answered_calls: number;
          avg_duration_seconds: number;
          success_rate: number;
          sentiment_positive: number;
          sentiment_neutral: number;
          sentiment_negative: number;
          metadata: Record<string, unknown>;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['analytics']['Row'],
          'id' | 'created_at' | 'updated_at'
        > & { id?: string };
        Update: Partial<Database['public']['Tables']['analytics']['Insert']>;
      };

      audit_logs: {
        Row: {
          id: string;
          organization_id: string;
          user_id: string;
          action: string;
          resource_type: string;
          resource_id: string | null;
          old_values: Record<string, unknown> | null;
          new_values: Record<string, unknown> | null;
          ip_address: string | null;
          user_agent: string | null;
          created_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['audit_logs']['Row'],
          'id' | 'created_at'
        > & { id?: string };
        Update: never;
      };
    };

    Views: {
      [_ in never]: never;
    };

    Functions: {
      get_user_organization: {
        Args: { user_id: string };
        Returns: string;
      };
      is_org_admin: {
        Args: { org_id: string };
        Returns: boolean;
      };
      is_super_admin: {
        Args: Record<string, never>;
        Returns: boolean;
      };
    };

    Enums: {
      user_role: UserRole;
      agent_status: AgentStatus;
      workflow_status: WorkflowStatus;
      call_direction: CallDirection;
      call_outcome: CallOutcome;
      lead_status: LeadStatus;
    };
  };
}
