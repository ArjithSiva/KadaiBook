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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      bill_items: {
        Row: {
          bill_id: string
          id: string
          line_total_paise: number
          name_snapshot: string
          price_paise: number
          product_id: string
          qty: number
          shop_id: string
          unit_snapshot: string
        }
        ComputedFields: never
        Insert: {
          bill_id: string
          id: string
          line_total_paise: number
          name_snapshot: string
          price_paise: number
          product_id: string
          qty: number
          shop_id: string
          unit_snapshot?: string
        }
        Update: {
          bill_id?: string
          id?: string
          line_total_paise?: number
          name_snapshot?: string
          price_paise?: number
          product_id?: string
          qty?: number
          shop_id?: string
          unit_snapshot?: string
        }
        Relationships: [
          {
            foreignKeyName: "bill_items_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "product_stock_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "bill_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_items_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      bills: {
        Row: {
          billed_at: string
          created_at: string
          created_by: string
          customer_id: string | null
          device_code: string
          discount_paise: number
          id: string
          number: string
          shop_id: string
          status: Database["public"]["Enums"]["bill_status"]
          subtotal_paise: number
          total_paise: number
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        ComputedFields: never
        Insert: {
          billed_at?: string
          created_at?: string
          created_by: string
          customer_id?: string | null
          device_code: string
          discount_paise?: number
          id: string
          number: string
          shop_id: string
          status?: Database["public"]["Enums"]["bill_status"]
          subtotal_paise: number
          total_paise: number
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          billed_at?: string
          created_at?: string
          created_by?: string
          customer_id?: string | null
          device_code?: string
          discount_paise?: number
          id?: string
          number?: string
          shop_id?: string
          status?: Database["public"]["Enums"]["bill_status"]
          subtotal_paise?: number
          total_paise?: number
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bills_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customer_credit_summary"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "bills_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bills_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_entries: {
        Row: {
          amount_paise: number
          created_at: string
          created_by: string | null
          customer_id: string
          id: string
          note: string | null
          ref_id: string | null
          shop_id: string
        }
        ComputedFields: never
        Insert: {
          amount_paise: number
          created_at?: string
          created_by?: string | null
          customer_id: string
          id: string
          note?: string | null
          ref_id?: string | null
          shop_id: string
        }
        Update: {
          amount_paise?: number
          created_at?: string
          created_by?: string | null
          customer_id?: string
          id?: string
          note?: string | null
          ref_id?: string | null
          shop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_entries_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customer_credit_summary"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "credit_entries_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "credit_entries_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          created_at: string
          credit_limit_paise: number
          id: string
          name: string
          phone: string | null
          shop_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          credit_limit_paise?: number
          id?: string
          name: string
          phone?: string | null
          shop_id: string
        }
        Update: {
          created_at?: string
          credit_limit_paise?: number
          id?: string
          name?: string
          phone?: string | null
          shop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      members: {
        Row: {
          created_at: string
          role: Database["public"]["Enums"]["shop_role"]
          shop_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          role: Database["public"]["Enums"]["shop_role"]
          shop_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          role?: Database["public"]["Enums"]["shop_role"]
          shop_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "members_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount_paise: number
          bill_id: string | null
          created_by: string
          customer_id: string | null
          id: string
          mode: Database["public"]["Enums"]["payment_mode"]
          paid_at: string
          shop_id: string
        }
        ComputedFields: never
        Insert: {
          amount_paise: number
          bill_id?: string | null
          created_by: string
          customer_id?: string | null
          id: string
          mode: Database["public"]["Enums"]["payment_mode"]
          paid_at?: string
          shop_id: string
        }
        Update: {
          amount_paise?: number
          bill_id?: string | null
          created_by?: string
          customer_id?: string | null
          id?: string
          mode?: Database["public"]["Enums"]["payment_mode"]
          paid_at?: string
          shop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customer_credit_summary"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "payments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      product_costs: {
        Row: {
          cost_paise: number
          product_id: string
          shop_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cost_paise: number
          product_id: string
          shop_id: string
          updated_at?: string
        }
        Update: {
          cost_paise?: number
          product_id?: string
          shop_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_costs_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "product_stock_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "product_costs_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_costs_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          barcode: string | null
          created_at: string
          id: string
          image_url: string | null
          is_active: boolean
          is_favorite: boolean
          is_public: boolean
          low_stock: number
          name: string
          name_ta: string
          price_paise: number
          shop_id: string
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          barcode?: string | null
          created_at?: string
          id?: string
          image_url?: string | null
          is_active?: boolean
          is_favorite?: boolean
          is_public?: boolean
          low_stock?: number
          name: string
          name_ta?: string
          price_paise: number
          shop_id: string
          unit?: string
          updated_at?: string
        }
        Update: {
          barcode?: string | null
          created_at?: string
          id?: string
          image_url?: string | null
          is_active?: boolean
          is_favorite?: boolean
          is_public?: boolean
          low_stock?: number
          name?: string
          name_ta?: string
          price_paise?: number
          shop_id?: string
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_items: {
        Row: {
          id: string
          name_snapshot: string
          product_id: string
          purchase_id: string
          qty: number
          shop_id: string
          unit_cost_paise: number
        }
        ComputedFields: never
        Insert: {
          id: string
          name_snapshot: string
          product_id: string
          purchase_id: string
          qty: number
          shop_id: string
          unit_cost_paise: number
        }
        Update: {
          id?: string
          name_snapshot?: string
          product_id?: string
          purchase_id?: string
          qty?: number
          shop_id?: string
          unit_cost_paise?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchase_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "product_stock_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "purchase_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_items_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "purchases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_items_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      purchases: {
        Row: {
          created_at: string
          created_by: string
          id: string
          invoice_no: string | null
          paid_paise: number
          purchased_at: string
          shop_id: string
          status: string
          supplier_id: string
          total_paise: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id: string
          invoice_no?: string | null
          paid_paise?: number
          purchased_at?: string
          shop_id: string
          status?: string
          supplier_id: string
          total_paise: number
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          invoice_no?: string | null
          paid_paise?: number
          purchased_at?: string
          shop_id?: string
          status?: string
          supplier_id?: string
          total_paise?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchases_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchases_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "supplier_due_summary"
            referencedColumns: ["supplier_id"]
          },
          {
            foreignKeyName: "purchases_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      shops: {
        Row: {
          address: string | null
          created_at: string
          hours: string | null
          id: string
          language: string
          name: string
          phone: string | null
          public_page_on: boolean
          slug: string
          upi_id: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          created_at?: string
          hours?: string | null
          id?: string
          language?: string
          name: string
          phone?: string | null
          public_page_on?: boolean
          slug: string
          upi_id?: string | null
        }
        Update: {
          address?: string | null
          created_at?: string
          hours?: string | null
          id?: string
          language?: string
          name?: string
          phone?: string | null
          public_page_on?: boolean
          slug?: string
          upi_id?: string | null
        }
        Relationships: []
      }
      stock_moves: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          product_id: string
          qty_change: number
          reason: Database["public"]["Enums"]["stock_reason"]
          ref_id: string | null
          shop_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id: string
          note?: string | null
          product_id: string
          qty_change: number
          reason: Database["public"]["Enums"]["stock_reason"]
          ref_id?: string | null
          shop_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          product_id?: string
          qty_change?: number
          reason?: Database["public"]["Enums"]["stock_reason"]
          ref_id?: string | null
          shop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_moves_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "product_stock_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "stock_moves_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_moves_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_payments: {
        Row: {
          amount_paise: number
          created_at: string
          created_by: string
          id: string
          mode: string
          note: string | null
          paid_at: string
          purchase_id: string | null
          shop_id: string
          supplier_id: string
        }
        ComputedFields: never
        Insert: {
          amount_paise: number
          created_at?: string
          created_by: string
          id: string
          mode: string
          note?: string | null
          paid_at?: string
          purchase_id?: string | null
          shop_id: string
          supplier_id: string
        }
        Update: {
          amount_paise?: number
          created_at?: string
          created_by?: string
          id?: string
          mode?: string
          note?: string | null
          paid_at?: string
          purchase_id?: string | null
          shop_id?: string
          supplier_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_payments_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "purchases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_payments_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_payments_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "supplier_due_summary"
            referencedColumns: ["supplier_id"]
          },
          {
            foreignKeyName: "supplier_payments_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      suppliers: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          note: string | null
          phone: string | null
          shop_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          note?: string | null
          phone?: string | null
          shop_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          note?: string | null
          phone?: string | null
          shop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "suppliers_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      customer_credit_summary: {
        Row: {
          credit_limit_paise: number | null
          customer_id: string | null
          due_paise: number | null
          name: string | null
          phone: string | null
          shop_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "customers_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      product_stock_summary: {
        Row: {
          is_low_stock: boolean | null
          is_negative_stock: boolean | null
          low_stock: number | null
          name: string | null
          name_ta: string | null
          price_paise: number | null
          product_id: string | null
          shop_id: string | null
          stock_qty: number | null
          unit: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "products_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_due_summary: {
        Row: {
          due_paise: number | null
          is_active: boolean | null
          name: string | null
          note: string | null
          phone: string | null
          shop_id: string | null
          supplier_id: string | null
          total_paid_paise: number | null
          total_purchased_paise: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "suppliers_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      adjust_stock: {
        Args: {
          p_id: string
          p_note?: string
          p_product_id: string
          p_qty_change: number
          p_reason: Database["public"]["Enums"]["stock_reason"]
          p_shop_id: string
        }
        Returns: {
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          product_id: string
          qty_change: number
          reason: Database["public"]["Enums"]["stock_reason"]
          ref_id: string | null
          shop_id: string
        }
        SetofOptions: {
          from: "*"
          to: "stock_moves"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      compare_item_sales: {
        Args: {
          p_period_a_from: string
          p_period_a_to: string
          p_period_b_from: string
          p_period_b_to: string
          p_shop_id: string
        }
        Returns: Json
      }
      create_shop_with_owner: {
        Args: {
          p_language?: string
          p_name: string
          p_slug: string
          p_upi_id?: string
        }
        Returns: {
          address: string | null
          created_at: string
          hours: string | null
          id: string
          language: string
          name: string
          phone: string | null
          public_page_on: boolean
          slug: string
          upi_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "shops"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      get_day_close_summary: {
        Args: { p_date: string; p_shop_id: string }
        Returns: Json
      }
      get_public_shop: { Args: { p_slug: string }; Returns: Json }
      get_sales_insights_comparison: {
        Args: {
          p_mode?: string
          p_period_a_from: string
          p_period_a_to: string
          p_period_b_from: string
          p_period_b_to: string
          p_shop_id: string
        }
        Returns: Json
      }
      get_shop_report: {
        Args: { p_from: string; p_shop_id: string; p_to: string }
        Returns: Json
      }
      is_shop_member: { Args: { p_shop_id: string }; Returns: boolean }
      is_shop_owner: { Args: { p_shop_id: string }; Returns: boolean }
      post_bill: {
        Args: { payload: Json }
        Returns: {
          billed_at: string
          created_at: string
          created_by: string
          customer_id: string | null
          device_code: string
          discount_paise: number
          id: string
          number: string
          shop_id: string
          status: Database["public"]["Enums"]["bill_status"]
          subtotal_paise: number
          total_paise: number
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "bills"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      post_purchase: {
        Args: { payload: Json }
        Returns: {
          created_at: string
          created_by: string
          id: string
          invoice_no: string | null
          paid_paise: number
          purchased_at: string
          shop_id: string
          status: string
          supplier_id: string
          total_paise: number
        }
        SetofOptions: {
          from: "*"
          to: "purchases"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      record_credit_payment: {
        Args: {
          p_amount_paise: number
          p_customer_id: string
          p_id: string
          p_mode: string
          p_note?: string
          p_shop_id: string
        }
        Returns: Json
      }
      record_supplier_payment: {
        Args: {
          p_amount_paise: number
          p_id: string
          p_mode: string
          p_note?: string
          p_purchase_id?: string
          p_shop_id: string
          p_supplier_id: string
        }
        Returns: Json
      }
      void_bill: {
        Args: { p_bill_id: string; p_reason?: string }
        Returns: {
          billed_at: string
          created_at: string
          created_by: string
          customer_id: string | null
          device_code: string
          discount_paise: number
          id: string
          number: string
          shop_id: string
          status: Database["public"]["Enums"]["bill_status"]
          subtotal_paise: number
          total_paise: number
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "bills"
          isOneToOne: true
          isSetofReturn: false
        }
      }
    }
    Enums: {
      bill_status: "posted" | "void"
      payment_mode: "cash" | "upi" | "credit"
      shop_role: "owner" | "staff"
      stock_reason: "opening" | "purchase" | "sale" | "void" | "adjust"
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
      bill_status: ["posted", "void"],
      payment_mode: ["cash", "upi", "credit"],
      shop_role: ["owner", "staff"],
      stock_reason: ["opening", "purchase", "sale", "void", "adjust"],
    },
  },
} as const
