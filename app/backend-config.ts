export const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
export const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const authStorageKey=url?`sb-${new URL(url).hostname.split(".")[0]}-auth-token`:undefined;
