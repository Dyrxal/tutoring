import type {SupabaseClient} from "@supabase/supabase-js";
import {fetchReviewSchedules,initialiseReviews,reviewFallbackTimezone} from "./mistake-review";
import {idsInBatches,listRows} from "./workspace-data";

/** The student's lessons that hold at least one scheduled review question. */
export async function scheduledLessonIds(client:SupabaseClient,studentId:string,lessonIds:string[]){
 try{
  // Past mistakes join the schedule here on a first visit, so this must finish before reading it.
  await initialiseReviews(client,studentId,Intl.DateTimeFormat().resolvedOptions().timeZone||reviewFallbackTimezone);
  const scheduled=(await fetchReviewSchedules(client,studentId)).map(row=>row.question_id);
  const rows=await idsInBatches(scheduled,ids=>listRows<{lesson_id:string}>((from,to)=>
   client.from("questions").select("id,lesson_id").in("id",ids!).order("id").range(from,to)));
  const needed=new Set(rows.map(row=>row.lesson_id));
  return lessonIds.filter(id=>needed.has(id));
 }catch{
  // MistakeReview reports setup errors and can retry them, so give it every lesson to work with.
  return lessonIds;
 }
}
