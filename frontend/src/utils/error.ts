import axios from 'axios';

/**
 * Extracts a human-readable error message from an API or unexpected error.
 */
export function getApiErrorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const detail = err.response?.data?.detail;
    if (typeof detail === 'string' && detail.trim()) {
      return detail;
    }
    if (detail && typeof detail === 'object') {
      if ('message' in detail && typeof detail.message === 'string') {
        return detail.message;
      }
      if (Array.isArray(detail) && detail.length > 0) {
        const firstMsg = detail[0]?.msg;
        if (typeof firstMsg === 'string') return firstMsg;
      }
    }
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}
