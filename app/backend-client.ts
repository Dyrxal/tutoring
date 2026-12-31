import {createClient} from "@supabase/supabase-js";
import {authStorageKey,key,url} from "./backend-config";

export const db=createClient(url,key,{auth:{storageKey:authStorageKey}});
