import { isCapacitorNative } from './notifications';

export interface NativeHttpRequestOptions {
  url: string;
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  headers?: Record<string, string>;
  data?: unknown;
  responseType?: 'text' | 'json';
  connectTimeout?: number;
  readTimeout?: number;
}

export interface NativeHttpResponse {
  status: number;
  ok: boolean;
  headers: Record<string, string>;
  data: unknown;
  text: string;
}

interface CapacitorHttpPlugin {
  request?: (options: {
    url: string;
    method?: string;
    headers?: Record<string, string>;
    data?: unknown;
    responseType?: string;
    connectTimeout?: number;
    readTimeout?: number;
  }) => Promise<{
    status?: number;
    headers?: Record<string, string>;
    data?: unknown;
  }>;
}

function getCapacitorHttpPlugin(): CapacitorHttpPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      Plugins?: { CapacitorHttp?: CapacitorHttpPlugin };
    };
  }).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.CapacitorHttp?.request ? cap.Plugins.CapacitorHttp : null;
}

export function canUseNativeHttp(): boolean {
  return isCapacitorNative() && Boolean(getCapacitorHttpPlugin());
}

/**
 * Executes HTTP requests natively through Capacitor 7's built-in CapacitorHttp
 * plugin inside the Android APK, bypassing WebView CORS restrictions.
 */
export async function nativeHttpRequest(
  options: NativeHttpRequestOptions
): Promise<NativeHttpResponse> {
  const plugin = getCapacitorHttpPlugin();
  if (!plugin?.request) {
    throw new Error('Native HTTP plugin unavailable.');
  }

  const res = await plugin.request({
    url: options.url,
    method: options.method || 'GET',
    headers: options.headers,
    data: options.data,
    responseType: options.responseType || 'text',
    connectTimeout: options.connectTimeout ?? 15000,
    readTimeout: options.readTimeout ?? 20000,
  });

  const status = typeof res?.status === 'number' ? res.status : 0;
  const rawHeaders = res?.headers && typeof res.headers === 'object' ? res.headers : {};
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawHeaders)) {
    headers[k.toLowerCase()] = String(v);
  }
  const rawData = res?.data;
  const text =
    typeof rawData === 'string'
      ? rawData
      : rawData !== undefined && rawData !== null
        ? JSON.stringify(rawData)
        : '';

  return {
    status,
    ok: status >= 200 && status < 300,
    headers,
    data: rawData,
    text,
  };
}
