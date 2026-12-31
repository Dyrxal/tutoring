// vite.config.ts stops the build when either setting is missing.
export const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
export const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
export const authStorageKey=`sb-${new URL(url).hostname.split(".")[0]}-auth-token`;
