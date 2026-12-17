import { buildOneMinuteEntryReview, type OneMinuteEntryInput } from './oneMinuteEntry';
self.onmessage=(event:MessageEvent<{taskId:number;input:OneMinuteEntryInput}>)=>{
  const {taskId,input}=event.data;
  try {
    const result=buildOneMinuteEntryReview(input,(done,total)=>self.postMessage({taskId,progress:{done,total}}));
    self.postMessage({taskId,result});
  } catch(error) { self.postMessage({taskId,error:error instanceof Error?error.message:'1M Entry calculation failed.'}); }
};
