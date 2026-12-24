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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      advisor_journal: {
        Row: {
          action: string
          alerts: string[]
          closed_at: string | null
          closed_reason: string | null
          created_at: string
          entry_price: number
          expires_on: string
          id: string
          label: string
          lots: number | null
          owner_id: string
          play: Json
          side: string
          status: string
          stop_price: number
          strength: number
          symbol: string
          take_price: number
          units: number | null
        }
        Insert: {
          action: string
          alerts?: string[]
          closed_at?: string | null
          closed_reason?: string | null
          created_at?: string
          entry_price: number
          expires_on: string
          id?: string
          label: string
          lots?: number | null
          owner_id: string
          play?: Json
          side: string
          status?: string
          stop_price: number
          strength: number
          symbol: string
          take_price: number
          units?: number | null
        }
        Update: {
          action?: string
          alerts?: string[]
          closed_at?: string | null
          closed_reason?: string | null
          created_at?: string
          entry_price?: number
          expires_on?: string
          id?: string
          label?: string
          lots?: number | null
          owner_id?: string
          play?: Json
          side?: string
          status?: string
          stop_price?: number
          strength?: number
          symbol?: string
          take_price?: number
          units?: number | null
        }
        Relationships: []
      }
      advisor_settings: {
        Row: {
          owner_id: string
          settings: Json
          updated_at: string
        }
        Insert: {
          owner_id: string
          settings?: Json
          updated_at?: string
        }
        Update: {
          owner_id?: string
          settings?: Json
          updated_at?: string
        }
        Relationships: []
      }
      agent_runs: {
        Row: {
          agent_id: string
          cache_read_tokens: number | null
          cache_write_tokens: number | null
          conversation_id: string | null
          cost_usd: number | null
          created_at: string
          error: string | null
          finished_at: string | null
          id: string
          input: Json
          latency_ms: number | null
          model: string | null
          output: Json | null
          parent_run_id: string | null
          started_at: string | null
          status: string
          tokens_input: number | null
          tokens_output: number | null
          user_id: string
          variant_id: string | null
        }
        Insert: {
          agent_id: string
          cache_read_tokens?: number | null
          cache_write_tokens?: number | null
          conversation_id?: string | null
          cost_usd?: number | null
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          input?: Json
          latency_ms?: number | null
          model?: string | null
          output?: Json | null
          parent_run_id?: string | null
          started_at?: string | null
          status?: string
          tokens_input?: number | null
          tokens_output?: number | null
          user_id: string
          variant_id?: string | null
        }
        Update: {
          agent_id?: string
          cache_read_tokens?: number | null
          cache_write_tokens?: number | null
          conversation_id?: string | null
          cost_usd?: number | null
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          input?: Json
          latency_ms?: number | null
          model?: string | null
          output?: Json | null
          parent_run_id?: string | null
          started_at?: string | null
          status?: string
          tokens_input?: number | null
          tokens_output?: number | null
          user_id?: string
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_runs_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_runs_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_runs_parent_run_id_fkey"
            columns: ["parent_run_id"]
            isOneToOne: false
            referencedRelation: "agent_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_tools: {
        Row: {
          agent_id: string
          created_at: string
          is_enabled: boolean
          permissions: Json
          tool_id: string
        }
        Insert: {
          agent_id: string
          created_at?: string
          is_enabled?: boolean
          permissions?: Json
          tool_id: string
        }
        Update: {
          agent_id?: string
          created_at?: string
          is_enabled?: boolean
          permissions?: Json
          tool_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_tools_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_tools_tool_id_fkey"
            columns: ["tool_id"]
            isOneToOne: false
            referencedRelation: "tools"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_variants: {
        Row: {
          agent_slug: string
          created_at: string
          generation: number
          id: string
          mutation_note: string | null
          owner_id: string
          parent_ids: string[]
          promoted_at: string | null
          prompt: string
          retired_at: string | null
          status: string
          updated_at: string
        }
        Insert: {
          agent_slug: string
          created_at?: string
          generation?: number
          id?: string
          mutation_note?: string | null
          owner_id: string
          parent_ids?: string[]
          promoted_at?: string | null
          prompt: string
          retired_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          agent_slug?: string
          created_at?: string
          generation?: number
          id?: string
          mutation_note?: string | null
          owner_id?: string
          parent_ids?: string[]
          promoted_at?: string | null
          prompt?: string
          retired_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      agents: {
        Row: {
          busy_since: string | null
          capabilities: Json
          config: Json
          created_at: string
          current_task: string | null
          description: string | null
          id: string
          is_enabled: boolean
          model: string | null
          name: string
          owner_id: string
          progress: number
          role: string | null
          slug: string
          status: string
          time_elapsed_seconds: number
          updated_at: string
        }
        Insert: {
          busy_since?: string | null
          capabilities?: Json
          config?: Json
          created_at?: string
          current_task?: string | null
          description?: string | null
          id?: string
          is_enabled?: boolean
          model?: string | null
          name: string
          owner_id: string
          progress?: number
          role?: string | null
          slug: string
          status?: string
          time_elapsed_seconds?: number
          updated_at?: string
        }
        Update: {
          busy_since?: string | null
          capabilities?: Json
          config?: Json
          created_at?: string
          current_task?: string | null
          description?: string | null
          id?: string
          is_enabled?: boolean
          model?: string | null
          name?: string
          owner_id?: string
          progress?: number
          role?: string | null
          slug?: string
          status?: string
          time_elapsed_seconds?: number
          updated_at?: string
        }
        Relationships: []
      }
      brain_clusters: {
        Row: {
          cluster_id: number
          name: string
          named_by: string
          owner_id: string
          x: number
          y: number
          z: number
        }
        Insert: {
          cluster_id: number
          name: string
          named_by?: string
          owner_id: string
          x: number
          y: number
          z: number
        }
        Update: {
          cluster_id?: number
          name?: string
          named_by?: string
          owner_id?: string
          x?: number
          y?: number
          z?: number
        }
        Relationships: []
      }
      brain_layout_runs: {
        Row: {
          cluster_count: number
          computed_at: string
          meta: Json
          method: string
          owner_id: string
          point_count: number
        }
        Insert: {
          cluster_count: number
          computed_at?: string
          meta?: Json
          method: string
          owner_id: string
          point_count: number
        }
        Update: {
          cluster_count?: number
          computed_at?: string
          meta?: Json
          method?: string
          owner_id?: string
          point_count?: number
        }
        Relationships: []
      }
      brain_points: {
        Row: {
          cluster_id: number | null
          label: string
          owner_id: string
          placed_by: string
          source_created_at: string
          source_id: string
          source_type: string
          updated_at: string
          weight: number
          x: number
          y: number
          z: number
        }
        Insert: {
          cluster_id?: number | null
          label: string
          owner_id: string
          placed_by?: string
          source_created_at: string
          source_id: string
          source_type: string
          updated_at?: string
          weight?: number
          x: number
          y: number
          z: number
        }
        Update: {
          cluster_id?: number | null
          label?: string
          owner_id?: string
          placed_by?: string
          source_created_at?: string
          source_id?: string
          source_type?: string
          updated_at?: string
          weight?: number
          x?: number
          y?: number
          z?: number
        }
        Relationships: []
      }
      brain_traces: {
        Row: {
          created_at: string
          id: string
          items: Json
          owner_id: string
          query: string
          run_id: string | null
          tool: string
        }
        Insert: {
          created_at?: string
          id?: string
          items?: Json
          owner_id: string
          query?: string
          run_id?: string | null
          tool: string
        }
        Update: {
          created_at?: string
          id?: string
          items?: Json
          owner_id?: string
          query?: string
          run_id?: string | null
          tool?: string
        }
        Relationships: []
      }
      conversations: {
        Row: {
          agent_id: string | null
          created_at: string
          id: string
          metadata: Json
          title: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          agent_id?: string | null
          created_at?: string
          id?: string
          metadata?: Json
          title?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          id?: string
          metadata?: Json
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversations_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      commute_routes: {
        Row: {
          created_at: string
          direction: string
          id: string
          is_default: boolean
          name: string
          owner_id: string
          position: number
          via: Json
        }
        Insert: {
          created_at?: string
          direction: string
          id?: string
          is_default?: boolean
          name: string
          owner_id: string
          position?: number
          via?: Json
        }
        Update: {
          created_at?: string
          direction?: string
          id?: string
          is_default?: boolean
          name?: string
          owner_id?: string
          position?: number
          via?: Json
        }
        Relationships: []
      }
      commute_settings: {
        Row: {
          alert_delay_min: number
          alert_enabled: boolean
          alert_state: Json
          arrive_by_min: number | null
          depart_back_min: number
          depart_to_min: number
          home_label: string | null
          home_lat: number | null
          home_lon: number | null
          owner_id: string
          updated_at: string
          work_label: string | null
          work_lat: number | null
          work_lon: number | null
        }
        Insert: {
          alert_delay_min?: number
          alert_enabled?: boolean
          alert_state?: Json
          arrive_by_min?: number | null
          depart_back_min?: number
          depart_to_min?: number
          home_label?: string | null
          home_lat?: number | null
          home_lon?: number | null
          owner_id: string
          updated_at?: string
          work_label?: string | null
          work_lat?: number | null
          work_lon?: number | null
        }
        Update: {
          alert_delay_min?: number
          alert_enabled?: boolean
          alert_state?: Json
          arrive_by_min?: number | null
          depart_back_min?: number
          depart_to_min?: number
          home_label?: string | null
          home_lat?: number | null
          home_lon?: number | null
          owner_id?: string
          updated_at?: string
          work_label?: string | null
          work_lat?: number | null
          work_lon?: number | null
        }
        Relationships: []
      }
      daily_briefs: {
        Row: {
          brief_date: string
          created_at: string
          facts: Json
          generated_by: string
          greeting: string
          id: string
          owner_id: string
          sections: Json
          spoken: string
          updated_at: string
        }
        Insert: {
          brief_date: string
          created_at?: string
          facts?: Json
          generated_by?: string
          greeting: string
          id?: string
          owner_id: string
          sections?: Json
          spoken: string
          updated_at?: string
        }
        Update: {
          brief_date?: string
          created_at?: string
          facts?: Json
          generated_by?: string
          greeting?: string
          id?: string
          owner_id?: string
          sections?: Json
          spoken?: string
          updated_at?: string
        }
        Relationships: []
      }
      dev_sessions: {
        Row: {
          created_at: string
          finished_at: string | null
          id: string
          issue_number: number | null
          issue_url: string | null
          owner_id: string
          pr_number: number | null
          pr_url: string | null
          project_id: string
          started_at: string
          status: string
          summary: string | null
          task_id: string
        }
        Insert: {
          created_at?: string
          finished_at?: string | null
          id?: string
          issue_number?: number | null
          issue_url?: string | null
          owner_id: string
          pr_number?: number | null
          pr_url?: string | null
          project_id: string
          started_at?: string
          status?: string
          summary?: string | null
          task_id: string
        }
        Update: {
          created_at?: string
          finished_at?: string | null
          id?: string
          issue_number?: number | null
          issue_url?: string | null
          owner_id?: string
          pr_number?: number | null
          pr_url?: string | null
          project_id?: string
          started_at?: string
          status?: string
          summary?: string | null
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dev_sessions_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dev_sessions_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      device_commands: {
        Row: {
          command: string
          completed_at: string | null
          created_at: string
          delivered_at: string | null
          device_id: string
          direction: string
          id: string
          payload: Json
          result: Json | null
          status: string
          user_id: string
        }
        Insert: {
          command: string
          completed_at?: string | null
          created_at?: string
          delivered_at?: string | null
          device_id: string
          direction: string
          id?: string
          payload?: Json
          result?: Json | null
          status?: string
          user_id: string
        }
        Update: {
          command?: string
          completed_at?: string | null
          created_at?: string
          delivered_at?: string | null
          device_id?: string
          direction?: string
          id?: string
          payload?: Json
          result?: Json | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "device_commands_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
        ]
      }
      devices: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          kind: string
          last_seen_at: string | null
          metadata: Json
          name: string
          pairing_code: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          kind: string
          last_seen_at?: string | null
          metadata?: Json
          name: string
          pairing_code?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          kind?: string
          last_seen_at?: string | null
          metadata?: Json
          name?: string
          pairing_code?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      document_chunks: {
        Row: {
          chunk_index: number
          content: string
          created_at: string
          document_id: string
          embedding: string | null
          id: string
          user_id: string
        }
        Insert: {
          chunk_index: number
          content: string
          created_at?: string
          document_id: string
          embedding?: string | null
          id?: string
          user_id: string
        }
        Update: {
          chunk_index?: number
          content?: string
          created_at?: string
          document_id?: string
          embedding?: string | null
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_chunks_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      document_jobs: {
        Row: {
          attempts: number
          brief: string
          created_at: string
          error: string | null
          finished_at: string | null
          id: string
          owner_id: string
          result: Json | null
          run_id: string | null
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          attempts?: number
          brief: string
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          owner_id: string
          result?: Json | null
          run_id?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          brief?: string
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          owner_id?: string
          result?: Json | null
          run_id?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_jobs_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "agent_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      document_tables: {
        Row: {
          col_count: number
          created_at: string
          document_id: string
          id: string
          name: string
          row_count: number
          rows: Json
          sheet_index: number
          user_id: string
        }
        Insert: {
          col_count: number
          created_at?: string
          document_id: string
          id?: string
          name: string
          row_count: number
          rows: Json
          sheet_index: number
          user_id: string
        }
        Update: {
          col_count?: number
          created_at?: string
          document_id?: string
          id?: string
          name?: string
          row_count?: number
          rows?: Json
          sheet_index?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_tables_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          char_count: number | null
          chunk_count: number | null
          created_at: string
          error_message: string | null
          filename: string
          id: string
          mime_type: string
          size_bytes: number
          status: string
          storage_path: string
          updated_at: string
          user_id: string
        }
        Insert: {
          char_count?: number | null
          chunk_count?: number | null
          created_at?: string
          error_message?: string | null
          filename: string
          id?: string
          mime_type: string
          size_bytes: number
          status?: string
          storage_path: string
          updated_at?: string
          user_id: string
        }
        Update: {
          char_count?: number | null
          chunk_count?: number | null
          created_at?: string
          error_message?: string | null
          filename?: string
          id?: string
          mime_type?: string
          size_bytes?: number
          status?: string
          storage_path?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      event_log: {
        Row: {
          created_at: string
          id: string
          level: string
          message: string
          metadata: Json
          source: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          level?: string
          message: string
          metadata?: Json
          source: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          level?: string
          message?: string
          metadata?: Json
          source?: string
          user_id?: string | null
        }
        Relationships: []
      }
      fuel_news_items: {
        Row: {
          classified_by: string | null
          feed_tag: string | null
          fetched_at: string
          guid: string
          id: string
          impact: string | null
          impact_score: number | null
          link: string
          published_at: string | null
          source: string | null
          summary_pl: string | null
          title: string
        }
        Insert: {
          classified_by?: string | null
          feed_tag?: string | null
          fetched_at?: string
          guid: string
          id?: string
          impact?: string | null
          impact_score?: number | null
          link: string
          published_at?: string | null
          source?: string | null
          summary_pl?: string | null
          title: string
        }
        Update: {
          classified_by?: string | null
          feed_tag?: string | null
          fetched_at?: string
          guid?: string
          id?: string
          impact?: string | null
          impact_score?: number | null
          link?: string
          published_at?: string | null
          source?: string | null
          summary_pl?: string | null
          title?: string
        }
        Relationships: []
      }
      fuel_price_alerts: {
        Row: {
          created_at: string
          id: string
          is_enabled: boolean
          kind: string
          last_triggered_at: string | null
          owner_id: string
          product_id: number
          threshold: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_enabled?: boolean
          kind: string
          last_triggered_at?: string | null
          owner_id: string
          product_id: number
          threshold: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_enabled?: boolean
          kind?: string
          last_triggered_at?: string | null
          owner_id?: string
          product_id?: number
          threshold?: number
          updated_at?: string
        }
        Relationships: []
      }
      fund_nav_daily: {
        Row: {
          cash_pln: number
          invested_pln: number
          nav_date: string
          nav_pln: number
          owner_id: string
          portfolio_id: string
        }
        Insert: {
          cash_pln: number
          invested_pln: number
          nav_date: string
          nav_pln: number
          owner_id: string
          portfolio_id: string
        }
        Update: {
          cash_pln?: number
          invested_pln?: number
          nav_date?: string
          nav_pln?: number
          owner_id?: string
          portfolio_id?: string
        }
        Relationships: []
      }
      fund_orders: {
        Row: {
          confidence: number
          direction: string
          executed_on: string
          fee_pln: number
          fx_rate: number
          id: string
          notional_pln: number
          owner_id: string
          portfolio_id: string
          prediction_id: string | null
          price: number
          realized_pln: number | null
          reason: string | null
          side: string
          signal_on: string
          symbol: string
          units: number
        }
        Insert: {
          confidence: number
          direction: string
          executed_on: string
          fee_pln: number
          fx_rate: number
          id?: string
          notional_pln: number
          owner_id: string
          portfolio_id: string
          prediction_id?: string | null
          price: number
          realized_pln?: number | null
          reason?: string | null
          side: string
          signal_on: string
          symbol: string
          units: number
        }
        Update: {
          confidence?: number
          direction?: string
          executed_on?: string
          fee_pln?: number
          fx_rate?: number
          id?: string
          notional_pln?: number
          owner_id?: string
          portfolio_id?: string
          prediction_id?: string | null
          price?: number
          realized_pln?: number | null
          reason?: string | null
          side?: string
          signal_on?: string
          symbol?: string
          units?: number
        }
        Relationships: []
      }
      expense_items: {
        Row: {
          category: string
          expense_id: string
          id: string
          name: string
          owner_id: string
          position: number
          price: number
          qty: number
        }
        Insert: {
          category: string
          expense_id: string
          id?: string
          name: string
          owner_id: string
          position: number
          price: number
          qty: number
        }
        Update: {
          category?: string
          expense_id?: string
          id?: string
          name?: string
          owner_id?: string
          position?: number
          price?: number
          qty?: number
        }
        Relationships: [
          {
            foreignKeyName: "expense_items_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          created_at: string
          currency: string
          id: string
          merchant: string
          owner_id: string
          scan_id: string | null
          spent_on: string
          total: number
        }
        Insert: {
          created_at?: string
          currency?: string
          id?: string
          merchant: string
          owner_id: string
          scan_id?: string | null
          spent_on: string
          total: number
        }
        Update: {
          created_at?: string
          currency?: string
          id?: string
          merchant?: string
          owner_id?: string
          scan_id?: string | null
          spent_on?: string
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "expenses_scan_id_fkey"
            columns: ["scan_id"]
            isOneToOne: false
            referencedRelation: "vision_scans"
            referencedColumns: ["id"]
          },
        ]
      }
      fund_portfolios: {
        Row: {
          cash_pln: number
          computed_at: string | null
          created_at: string
          id: string
          kind: string
          label: string
          metrics: Json
          owner_id: string
          player: string
          start_cash_pln: number
          started_on: string | null
        }
        Insert: {
          cash_pln?: number
          computed_at?: string | null
          created_at?: string
          id?: string
          kind: string
          label: string
          metrics?: Json
          owner_id: string
          player: string
          start_cash_pln?: number
          started_on?: string | null
        }
        Update: {
          cash_pln?: number
          computed_at?: string | null
          created_at?: string
          id?: string
          kind?: string
          label?: string
          metrics?: Json
          owner_id?: string
          player?: string
          start_cash_pln?: number
          started_on?: string | null
        }
        Relationships: []
      }
      fund_positions: {
        Row: {
          as_of: string
          cost_pln: number
          expires_on: string | null
          owner_id: string
          portfolio_id: string
          ref_px: number | null
          stop_pct: number | null
          symbol: string
          take_pct: number | null
          units: number
          value_pln: number
        }
        Insert: {
          as_of: string
          cost_pln: number
          expires_on?: string | null
          owner_id: string
          portfolio_id: string
          ref_px?: number | null
          stop_pct?: number | null
          symbol: string
          take_pct?: number | null
          units: number
          value_pln: number
        }
        Update: {
          as_of?: string
          cost_pln?: number
          expires_on?: string | null
          owner_id?: string
          portfolio_id?: string
          ref_px?: number | null
          stop_pct?: number | null
          symbol?: string
          take_pct?: number | null
          units?: number
          value_pln?: number
        }
        Relationships: []
      }
      fund_settings: {
        Row: {
          owner_id: string
          settings: Json
          updated_at: string
        }
        Insert: {
          owner_id: string
          settings?: Json
          updated_at?: string
        }
        Update: {
          owner_id?: string
          settings?: Json
          updated_at?: string
        }
        Relationships: []
      }
      generated_files: {
        Row: {
          created_at: string
          filename: string
          format: string
          id: string
          image_claimed_at: string | null
          image_count: number | null
          image_status: string
          preview_path: string | null
          run_id: string | null
          section_count: number | null
          size_bytes: number
          spec: Json | null
          storage_path: string
          title: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          filename: string
          format: string
          id?: string
          image_claimed_at?: string | null
          image_count?: number | null
          image_status?: string
          preview_path?: string | null
          run_id?: string | null
          section_count?: number | null
          size_bytes: number
          spec?: Json | null
          storage_path: string
          title?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          filename?: string
          format?: string
          id?: string
          image_claimed_at?: string | null
          image_count?: number | null
          image_status?: string
          preview_path?: string | null
          run_id?: string | null
          section_count?: number | null
          size_bytes?: number
          spec?: Json | null
          storage_path?: string
          title?: string | null
          user_id?: string
        }
        Relationships: []
      }
      job_dispatches: {
        Row: {
          created_at: string
          id: number
          owner_id: string
          reason: string
          request_id: number | null
          workflow: string
        }
        Insert: {
          created_at?: string
          id?: number
          owner_id: string
          reason: string
          request_id?: number | null
          workflow: string
        }
        Update: {
          created_at?: string
          id?: number
          owner_id?: string
          reason?: string
          request_id?: number | null
          workflow?: string
        }
        Relationships: []
      }
      job_runs: {
        Row: {
          failures: number
          finished_at: string
          id: number
          owner_id: string
          started_at: string
          trigger: string | null
          workflow: string
        }
        Insert: {
          failures?: number
          finished_at?: string
          id?: number
          owner_id: string
          started_at: string
          trigger?: string | null
          workflow: string
        }
        Update: {
          failures?: number
          finished_at?: string
          id?: number
          owner_id?: string
          started_at?: string
          trigger?: string | null
          workflow?: string
        }
        Relationships: []
      }
      llm_usage: {
        Row: {
          cache_read: number
          cache_write: number
          cost_usd: number | null
          created_at: string
          estimated: boolean
          id: string
          model: string
          module: string
          owner_id: string
          provider: string
          purpose: string
          run_id: string | null
          tokens_input: number
          tokens_output: number
          tokens_thinking: number
        }
        Insert: {
          cache_read?: number
          cache_write?: number
          cost_usd?: number | null
          created_at?: string
          estimated?: boolean
          id?: string
          model: string
          module: string
          owner_id: string
          provider: string
          purpose: string
          run_id?: string | null
          tokens_input?: number
          tokens_output?: number
          tokens_thinking?: number
        }
        Update: {
          cache_read?: number
          cache_write?: number
          cost_usd?: number | null
          created_at?: string
          estimated?: boolean
          id?: string
          model?: string
          module?: string
          owner_id?: string
          provider?: string
          purpose?: string
          run_id?: string | null
          tokens_input?: number
          tokens_output?: number
          tokens_thinking?: number
        }
        Relationships: [
          {
            foreignKeyName: "llm_usage_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "agent_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      local_jobs: {
        Row: {
          args: Json
          claimed_at: string | null
          created_at: string
          error: string | null
          finished_at: string | null
          id: string
          owner_id: string
          result: Json | null
          status: string
          type: string
          updated_at: string
        }
        Insert: {
          args?: Json
          claimed_at?: string | null
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          owner_id: string
          result?: Json | null
          status?: string
          type: string
          updated_at?: string
        }
        Update: {
          args?: Json
          claimed_at?: string | null
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          owner_id?: string
          result?: Json | null
          status?: string
          type?: string
          updated_at?: string
        }
        Relationships: []
      }
      market_diagnoses: {
        Row: {
          as_of: string
          generated_at: string
          id: string
          owner_id: string
          report: Json
          summary_md: string
          trigger: string
          version: number
        }
        Insert: {
          as_of: string
          generated_at?: string
          id?: string
          owner_id: string
          report: Json
          summary_md: string
          trigger?: string
          version: number
        }
        Update: {
          as_of?: string
          generated_at?: string
          id?: string
          owner_id?: string
          report?: Json
          summary_md?: string
          trigger?: string
          version?: number
        }
        Relationships: []
      }
      market_live_events: {
        Row: {
          at: string
          created_at: string
          id: number
          kind: string
          model: string | null
          owner_id: string
          player: string
          price: number
          reason: string | null
          side: string | null
          signal_on: string | null
          symbol: string
        }
        Insert: {
          at: string
          created_at?: string
          id?: number
          kind: string
          model?: string | null
          owner_id: string
          player: string
          price: number
          reason?: string | null
          side?: string | null
          signal_on?: string | null
          symbol: string
        }
        Update: {
          at?: string
          created_at?: string
          id?: number
          kind?: string
          model?: string | null
          owner_id?: string
          player?: string
          price?: number
          reason?: string | null
          side?: string | null
          signal_on?: string | null
          symbol?: string
        }
        Relationships: []
      }
      market_model_usage: {
        Row: {
          estimated: boolean
          id: string
          model: string | null
          owner_id: string
          purpose: string
          tokens_in: number
          tokens_out: number
          used_at: string
          used_on: string
        }
        Insert: {
          estimated?: boolean
          id?: string
          model?: string | null
          owner_id: string
          purpose: string
          tokens_in?: number
          tokens_out?: number
          used_at?: string
          used_on: string
        }
        Update: {
          estimated?: boolean
          id?: string
          model?: string | null
          owner_id?: string
          purpose?: string
          tokens_in?: number
          tokens_out?: number
          used_at?: string
          used_on?: string
        }
        Relationships: []
      }
      market_news_items: {
        Row: {
          classified_by: string | null
          feed_tag: string | null
          fetched_at: string
          guid: string
          id: string
          impact: string | null
          impact_score: number | null
          link: string
          published_at: string | null
          source: string | null
          summary_pl: string | null
          symbols: string[]
          title: string
        }
        Insert: {
          classified_by?: string | null
          feed_tag?: string | null
          fetched_at?: string
          guid: string
          id?: string
          impact?: string | null
          impact_score?: number | null
          link: string
          published_at?: string | null
          source?: string | null
          summary_pl?: string | null
          symbols?: string[]
          title: string
        }
        Update: {
          classified_by?: string | null
          feed_tag?: string | null
          fetched_at?: string
          guid?: string
          id?: string
          impact?: string | null
          impact_score?: number | null
          link?: string
          published_at?: string | null
          source?: string | null
          summary_pl?: string | null
          symbols?: string[]
          title?: string
        }
        Relationships: []
      }
      market_predictions: {
        Row: {
          actual_change_pct: number | null
          confidence: number
          context_version: number | null
          direction: string
          due_at: string
          flat_band_pct: number | null
          horizon_days: number
          id: string
          features: Json | null
          lesson_version: number | null
          lessons: Json | null
          lessons_meta: Json | null
          lessons_off: Json | null
          made_at: string
          made_on: string | null
          model: string | null
          outcome: string | null
          outcome_fixed_band: string | null
          owner_id: string
          price_at_prediction: number
          price_at_resolution: number | null
          rationale_pl: string | null
          regime: string | null
          resolved_at: string | null
          sentiment_score: number | null
          source: string
          stale: boolean
          symbol: string
          technical_score: number | null
          variant_id: string | null
        }
        Insert: {
          actual_change_pct?: number | null
          confidence: number
          context_version?: number | null
          direction: string
          due_at: string
          flat_band_pct?: number | null
          horizon_days: number
          id?: string
          features?: Json | null
          lesson_version?: number | null
          lessons?: Json | null
          lessons_meta?: Json | null
          lessons_off?: Json | null
          made_at?: string
          made_on?: string | null
          model?: string | null
          outcome?: string | null
          outcome_fixed_band?: string | null
          owner_id: string
          price_at_prediction: number
          price_at_resolution?: number | null
          rationale_pl?: string | null
          regime?: string | null
          resolved_at?: string | null
          sentiment_score?: number | null
          source: string
          stale?: boolean
          symbol: string
          technical_score?: number | null
          variant_id?: string | null
        }
        Update: {
          actual_change_pct?: number | null
          confidence?: number
          context_version?: number | null
          direction?: string
          due_at?: string
          flat_band_pct?: number | null
          horizon_days?: number
          id?: string
          features?: Json | null
          lesson_version?: number | null
          lessons?: Json | null
          lessons_meta?: Json | null
          lessons_off?: Json | null
          made_at?: string
          made_on?: string | null
          model?: string | null
          outcome?: string | null
          outcome_fixed_band?: string | null
          owner_id?: string
          price_at_prediction?: number
          price_at_resolution?: number | null
          rationale_pl?: string | null
          regime?: string | null
          resolved_at?: string | null
          sentiment_score?: number | null
          source?: string
          stale?: boolean
          symbol?: string
          technical_score?: number | null
          variant_id?: string | null
        }
        Relationships: []
      }
      market_quotes: {
        Row: {
          close: number
          created_at: string
          currency: string
          id: string
          quote_date: string
          source: string
          symbol: string
          updated_at: string
        }
        Insert: {
          close: number
          created_at?: string
          currency: string
          id?: string
          quote_date: string
          source: string
          symbol: string
          updated_at?: string
        }
        Update: {
          close?: number
          created_at?: string
          currency?: string
          id?: string
          quote_date?: string
          source?: string
          symbol?: string
          updated_at?: string
        }
        Relationships: []
      }
      market_watchlist: {
        Row: {
          created_at: string
          id: string
          owner_id: string
          position: number
          symbol: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          owner_id: string
          position?: number
          symbol: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          owner_id?: string
          position?: number
          symbol?: string
          updated_at?: string
        }
        Relationships: []
      }
      memories: {
        Row: {
          agent_id: string | null
          created_at: string
          embedding: string | null
          id: string
          importance: number
          key: string | null
          kind: string
          origin: string
          source: string | null
          tags: string[]
          updated_at: string
          user_id: string
          value: string
        }
        Insert: {
          agent_id?: string | null
          created_at?: string
          embedding?: string | null
          id?: string
          importance?: number
          key?: string | null
          kind?: string
          origin?: string
          source?: string | null
          tags?: string[]
          updated_at?: string
          user_id: string
          value: string
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          embedding?: string | null
          id?: string
          importance?: number
          key?: string | null
          kind?: string
          origin?: string
          source?: string | null
          tags?: string[]
          updated_at?: string
          user_id?: string
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "memories_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          id: string
          metadata: Json
          role: string
          run_id: string | null
          user_id: string
        }
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          metadata?: Json
          role: string
          run_id?: string | null
          user_id: string
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          metadata?: Json
          role?: string
          run_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "agent_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      notes: {
        Row: {
          body: string
          created_at: string
          embedding: string | null
          id: string
          owner_id: string
          source: string
          tags: string[]
          title: string
          updated_at: string
        }
        Insert: {
          body?: string
          created_at?: string
          embedding?: string | null
          id?: string
          owner_id: string
          source?: string
          tags?: string[]
          title: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          embedding?: string | null
          id?: string
          owner_id?: string
          source?: string
          tags?: string[]
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          id: string
          kind: string
          owner_id: string
          payload: Json
          read: boolean
          title: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          kind: string
          owner_id: string
          payload?: Json
          read?: boolean
          title: string
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          kind?: string
          owner_id?: string
          payload?: Json
          read?: boolean
          title?: string
        }
        Relationships: []
      }
      orlen_fuel_prices: {
        Row: {
          created_at: string
          id: string
          is_gap_fill: boolean
          price_date: string
          price_per_m3: number
          product_code: string
          product_id: number
          source: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_gap_fill?: boolean
          price_date: string
          price_per_m3: number
          product_code: string
          product_id: number
          source?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_gap_fill?: boolean
          price_date?: string
          price_per_m3?: number
          product_code?: string
          product_id?: number
          source?: string
          updated_at?: string
        }
        Relationships: []
      }
      orlen_market_series: {
        Row: {
          created_at: string
          id: string
          series_date: string
          symbol: string
          updated_at: string
          value: number
        }
        Insert: {
          created_at?: string
          id?: string
          series_date: string
          symbol: string
          updated_at?: string
          value: number
        }
        Update: {
          created_at?: string
          id?: string
          series_date?: string
          symbol?: string
          updated_at?: string
          value?: number
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string | null
          id: string
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          id: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      projects: {
        Row: {
          context_doc: string | null
          created_at: string
          description: string | null
          id: string
          name: string
          owner_id: string
          repo_name: string | null
          repo_owner: string | null
          status: string
          updated_at: string
        }
        Insert: {
          context_doc?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name: string
          owner_id: string
          repo_name?: string | null
          repo_owner?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          context_doc?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          owner_id?: string
          repo_name?: string | null
          repo_owner?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          failure_count: number
          id: string
          last_success_at: string | null
          owner_id: string
          p256dh: string
          updated_at: string
          user_agent: string | null
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          failure_count?: number
          id?: string
          last_success_at?: string | null
          owner_id: string
          p256dh: string
          updated_at?: string
          user_agent?: string | null
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          failure_count?: number
          id?: string
          last_success_at?: string | null
          owner_id?: string
          p256dh?: string
          updated_at?: string
          user_agent?: string | null
        }
        Relationships: []
      }
      push_tests: {
        Row: {
          done_at: string | null
          failed: number | null
          id: string
          owner_id: string
          pruned: number | null
          requested_at: string
          sent: number | null
          skipped: string | null
        }
        Insert: {
          done_at?: string | null
          failed?: number | null
          id?: string
          owner_id: string
          pruned?: number | null
          requested_at?: string
          sent?: number | null
          skipped?: string | null
        }
        Update: {
          done_at?: string | null
          failed?: number | null
          id?: string
          owner_id?: string
          pruned?: number | null
          requested_at?: string
          sent?: number | null
          skipped?: string | null
        }
        Relationships: []
      }
      standing_orders: {
        Row: {
          condition: string
          cooldown_hours: number
          created_at: string
          expires_at: string | null
          id: string
          is_enabled: boolean
          last_triggered_at: string | null
          owner_id: string
          phrase: string | null
          subject: string
          subject_kind: string
          threshold: number
          trigger_count: number
          updated_at: string
          window_days: number
        }
        Insert: {
          condition: string
          cooldown_hours?: number
          created_at?: string
          expires_at?: string | null
          id?: string
          is_enabled?: boolean
          last_triggered_at?: string | null
          owner_id: string
          phrase?: string | null
          subject: string
          subject_kind: string
          threshold: number
          trigger_count?: number
          updated_at?: string
          window_days?: number
        }
        Update: {
          condition?: string
          cooldown_hours?: number
          created_at?: string
          expires_at?: string | null
          id?: string
          is_enabled?: boolean
          last_triggered_at?: string | null
          owner_id?: string
          phrase?: string | null
          subject?: string
          subject_kind?: string
          threshold?: number
          trigger_count?: number
          updated_at?: string
          window_days?: number
        }
        Relationships: []
      }
      system_events: {
        Row: {
          created_at: string
          id: string
          level: string
          message: string
          meta: Json
          owner_id: string
          source: string
        }
        Insert: {
          created_at?: string
          id?: string
          level?: string
          message: string
          meta?: Json
          owner_id: string
          source: string
        }
        Update: {
          created_at?: string
          id?: string
          level?: string
          message?: string
          meta?: Json
          owner_id?: string
          source?: string
        }
        Relationships: []
      }
      tasks: {
        Row: {
          assignee_slug: string | null
          completed_at: string | null
          created_at: string
          created_by_agent: string | null
          details: string | null
          due_at: string | null
          id: string
          priority: number
          project_id: string | null
          result: string | null
          status: string
          tags: string[]
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          assignee_slug?: string | null
          completed_at?: string | null
          created_at?: string
          created_by_agent?: string | null
          details?: string | null
          due_at?: string | null
          id?: string
          priority?: number
          project_id?: string | null
          result?: string | null
          status?: string
          tags?: string[]
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          assignee_slug?: string | null
          completed_at?: string | null
          created_at?: string
          created_by_agent?: string | null
          details?: string | null
          due_at?: string | null
          id?: string
          priority?: number
          project_id?: string | null
          result?: string | null
          status?: string
          tags?: string[]
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_created_by_agent_fkey"
            columns: ["created_by_agent"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      tools: {
        Row: {
          created_at: string
          description: string | null
          handler_kind: string
          id: string
          input_schema: Json
          is_enabled: boolean
          name: string
          slug: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          handler_kind?: string
          id?: string
          input_schema?: Json
          is_enabled?: boolean
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          handler_kind?: string
          id?: string
          input_schema?: Json
          is_enabled?: boolean
          name?: string
          slug?: string
          updated_at?: string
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
          role: Database["public"]["Enums"]["app_role"]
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
      user_secrets: {
        Row: {
          anthropic_api_key: string | null
          created_at: string
          gemini_api_key: string | null
          github_token: string | null
          google_cse_api_key: string | null
          google_cse_cx: string | null
          groq_api_key: string | null
          owner_id: string
          tomtom_api_key: string | null
          updated_at: string
          vapid_private_key: string | null
          vapid_public_key: string | null
          vapid_subject: string | null
        }
        Insert: {
          anthropic_api_key?: string | null
          created_at?: string
          gemini_api_key?: string | null
          github_token?: string | null
          google_cse_api_key?: string | null
          google_cse_cx?: string | null
          groq_api_key?: string | null
          owner_id: string
          tomtom_api_key?: string | null
          updated_at?: string
          vapid_private_key?: string | null
          vapid_public_key?: string | null
          vapid_subject?: string | null
        }
        Update: {
          anthropic_api_key?: string | null
          created_at?: string
          gemini_api_key?: string | null
          github_token?: string | null
          google_cse_api_key?: string | null
          google_cse_cx?: string | null
          groq_api_key?: string | null
          owner_id?: string
          tomtom_api_key?: string | null
          updated_at?: string
          vapid_private_key?: string | null
          vapid_public_key?: string | null
          vapid_subject?: string | null
        }
        Relationships: []
      }
      user_settings: {
        Row: {
          active_agent_slug: string
          brief_hour: number
          brief_push: boolean
          chat_routing: string
          created_at: string
          default_model: string
          home_lat: number | null
          home_lon: number | null
          monthly_budget_usd: number
          owner_id: string
          updated_at: string
          voice_language: string
          wake_word_enabled: boolean
        }
        Insert: {
          active_agent_slug?: string
          brief_hour?: number
          brief_push?: boolean
          chat_routing?: string
          created_at?: string
          default_model?: string
          home_lat?: number | null
          home_lon?: number | null
          monthly_budget_usd?: number
          owner_id: string
          updated_at?: string
          voice_language?: string
          wake_word_enabled?: boolean
        }
        Update: {
          active_agent_slug?: string
          brief_hour?: number
          brief_push?: boolean
          chat_routing?: string
          created_at?: string
          default_model?: string
          home_lat?: number | null
          home_lon?: number | null
          monthly_budget_usd?: number
          owner_id?: string
          updated_at?: string
          voice_language?: string
          wake_word_enabled?: boolean
        }
        Relationships: []
      }
      variant_scores: {
        Row: {
          created_at: string
          id: string
          owner_id: string
          prediction_id: string | null
          run_id: string | null
          score: number
          scorer: string
          variant_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          owner_id: string
          prediction_id?: string | null
          run_id?: string | null
          score: number
          scorer: string
          variant_id: string
        }
        Update: {
          created_at?: string
          id?: string
          owner_id?: string
          prediction_id?: string | null
          run_id?: string | null
          score?: number
          scorer?: string
          variant_id?: string
        }
        Relationships: []
      }
      vehicle_log: {
        Row: {
          amount_pln: number | null
          created_at: string
          fuel_liters: number | null
          id: string
          logged_on: string
          note: string | null
          odometer_km: number
          owner_id: string
          scan_id: string | null
        }
        Insert: {
          amount_pln?: number | null
          created_at?: string
          fuel_liters?: number | null
          id?: string
          logged_on: string
          note?: string | null
          odometer_km: number
          owner_id: string
          scan_id?: string | null
        }
        Update: {
          amount_pln?: number | null
          created_at?: string
          fuel_liters?: number | null
          id?: string
          logged_on?: string
          note?: string | null
          odometer_km?: number
          owner_id?: string
          scan_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_log_scan_id_fkey"
            columns: ["scan_id"]
            isOneToOne: false
            referencedRelation: "vision_scans"
            referencedColumns: ["id"]
          },
        ]
      }
      vision_scans: {
        Row: {
          created_at: string
          data: Json
          edited_fields: number
          id: string
          mode: string
          model: string | null
          owner_id: string
          photo_expires_at: string | null
          photo_path: string | null
        }
        Insert: {
          created_at?: string
          data: Json
          edited_fields?: number
          id?: string
          mode: string
          model?: string | null
          owner_id: string
          photo_expires_at?: string | null
          photo_path?: string | null
        }
        Update: {
          created_at?: string
          data?: Json
          edited_fields?: number
          id?: string
          mode?: string
          model?: string | null
          owner_id?: string
          photo_expires_at?: string | null
          photo_path?: string | null
        }
        Relationships: []
      }
      widget_feeds: {
        Row: {
          data: Json
          name: string
          owner_id: string
          updated_at: string
        }
        Insert: {
          data: Json
          name: string
          owner_id: string
          updated_at?: string
        }
        Update: {
          data?: Json
          name?: string
          owner_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      widget_keys: {
        Row: {
          created_at: string
          key_hash: string
          owner_id: string
        }
        Insert: {
          created_at?: string
          key_hash: string
          owner_id: string
        }
        Update: {
          created_at?: string
          key_hash?: string
          owner_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      widget_feed: {
        Args: { p_key: string; p_name: string }
        Returns: Json
      }
      job_dispatch_status: {
        Args: never
        Returns: {
          created_at: string
          error: string
          reason: string
          status_code: number
        }[]
      }
      agent_variant_stats: {
        Args: { p_owner: string; p_slug: string }
        Returns: {
          n: number
          total: number
          variant_id: string
        }[]
      }
      brain_apply_layout: {
        Args: {
          p_clusters: Json
          p_meta?: Json
          p_method: string
          p_owner: string
          p_points: Json
        }
        Returns: number
      }
      brain_schema_map: { Args: never; Returns: Json }
      brain_source_rows: {
        Args: { p_owner: string }
        Returns: {
          embedding: string
          label: string
          source_created_at: string
          source_id: string
          source_type: string
          weight: number
        }[]
      }
      brain_sources: {
        Args: never
        Returns: {
          embedding: string
          label: string
          source_created_at: string
          source_id: string
          source_type: string
          weight: number
        }[]
      }
      brain_sync: { Args: never; Returns: number }
      get_public_schema_snapshot: { Args: never; Returns: Json }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      match_document_chunks: {
        Args: {
          match_count?: number
          min_similarity?: number
          query_embedding: string
        }
        Returns: {
          chunk_id: string
          chunk_index: number
          content: string
          document_id: string
          filename: string
          similarity: number
        }[]
      }
      match_notes: {
        Args: {
          match_count?: number
          min_similarity?: number
          query_embedding: string
        }
        Returns: {
          body: string
          id: string
          similarity: number
          tags: string[]
          title: string
          updated_at: string
        }[]
      }
      llm_spend_by_module: {
        Args: { p_owner: string; p_since: string }
        Returns: {
          calls: number
          cost_usd: number
          model: string
          module: string
          today_usd: number
          unpriced: number
        }[]
      }
      match_memories: {
        Args: {
          match_count?: number
          min_similarity?: number
          query_embedding: string
        }
        Returns: {
          id: string
          importance: number
          key: string
          similarity: number
          tags: string[]
          updated_at: string
          value: string
        }[]
      }
    }
    Enums: {
      app_role: "admin" | "user"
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
      app_role: ["admin", "user"],
    },
  },
} as const
