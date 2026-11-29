import { getAuthToken } from '../firebase';
import { PaymentRecord } from '../types';

export async function fetchBillingHistory(sync = false): Promise<PaymentRecord[]> {
  const token = await getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(token
      ? { Authorization: `Bearer ${token}` }
      : import.meta.env.DEV
      ? { Authorization: 'Bearer mock-dev-token' }
      : {}),
  };
  const url = sync ? '/api/billing/history?sync=true' : '/api/billing/history';
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error('Failed to fetch billing history');
  }
  const data = await res.json();
  return data.payments || [];
}
