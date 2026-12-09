import { API_BASE_URL } from './config';
import type { DiagnosticLog } from '@ghost-hands/protocol/diagnostics';

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface CreateSessionResponse {
  session_id: string;
  code: string;
  display_code: string;
  join_url: string;
  host_token: string;
  expires_at: string;
  max_pointers: number;
  ice_servers: IceServerConfig[];
  ice_ttl_s: number;
}

export async function createSession(opts: {
  host_name?: string;
  auto_admit?: boolean;
}, log?: DiagnosticLog): Promise<CreateSessionResponse> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/api/v1/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      host_name: opts.host_name,
      auto_admit: opts.auto_admit,
      client: { app_version: '0.1.0', os: 'web' },
    }),
    });
  } catch (error) {
    log?.('session_request_network_failed', 'error');
    throw error;
  }
  if (!res.ok) {
    log?.(`session_http_${res.status}`, 'error');
    throw new Error(`createSession failed: ${res.status}`);
  }
  try {
    return await res.json() as CreateSessionResponse;
  } catch (error) {
    log?.('session_response_invalid_json', 'error');
    throw error;
  }
}

export async function endSession(code: string, hostToken: string): Promise<void> {
  await fetch(`${API_BASE_URL}/api/v1/sessions/${encodeURIComponent(code)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${hostToken}` },
  });
}
