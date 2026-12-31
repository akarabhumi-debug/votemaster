import { NextResponse } from 'next/server';
import {
  getSupabaseAdminClient,
  isSupabaseAdminConfigured,
  isSupabaseClientConfigured,
} from '@/lib/supabase';

export async function GET() {
  const supabaseConfigured = isSupabaseAdminConfigured();
  const realtimeConfigured = isSupabaseClientConfigured();

  if (!supabaseConfigured) {
    return NextResponse.json({
      ok: true,
      storage_mode: 'local',
      realtime_configured: realtimeConfigured,
    });
  }

  try {
    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase
      .from('room_state')
      .select('id, status, award_phase')
      .eq('id', 1)
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        {
          ok: false,
          storage_mode: 'supabase',
          realtime_configured: realtimeConfigured,
          db_error_code: error.code || null,
          db_error_message: error.message || null,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: Boolean(data),
      storage_mode: 'supabase',
      realtime_configured: realtimeConfigured,
      room_initialized: Boolean(data),
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        storage_mode: 'supabase',
        realtime_configured: realtimeConfigured,
        db_error_message: err instanceof Error ? err.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}
