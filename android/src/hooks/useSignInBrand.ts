import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { api } from '../lib/api';
import { API_BASE_URL } from '../lib/config';

export function useSignInBrand() {
  const { company } = useLocalSearchParams<{ company?: string }>();
  const selected = company ?? process.env.EXPO_PUBLIC_SIGN_IN_COMPANY;
  const slug = typeof selected === 'string' && selected.length <= 120 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(selected) ? selected : undefined;
  const query = useQuery({
    queryKey: ['sign-in-brand', slug],
    queryFn: () => api.signInBrand(slug!),
    enabled: !!slug,
    retry: false,
    staleTime: 0,
  });
  const brand = query.isError ? undefined : query.data;
  const logo = brand?.logoUrl;
  const logoUri = logo?.startsWith('/uploads/') ? new URL(logo, API_BASE_URL).href : logo?.startsWith('data:image/') ? logo : undefined;
  return { slug, brand, logoUri };
}
