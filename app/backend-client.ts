import {createClient} from "@supabase/supabase-js";
import {authStorageKey,key,url} from "./backend-config";

export const db=url&&key?createClient(url,key,{auth:{storageKey:authStorageKey}}):null;
