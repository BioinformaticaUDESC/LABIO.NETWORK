import { requireOptionalNativeModule } from 'expo-modules-core';

export type LabioClustaloTaskResult = {
  ok:boolean; engine:string; version?:string; stdout?:string; stderr?:string;
  exitCode?:number; elapsedMs?:number; threads?:number; sequenceCount?:number;
  architecture?:string; device?:string; error?:string;
};

const LabioClustalo=requireOptionalNativeModule<any>('LabioClustalo');

export function isLabioClustaloAvailable():boolean{
  return LabioClustalo != null;
}

export async function runClustaloTask(input:{inputContent:string;threads:number}):Promise<LabioClustaloTaskResult>{
  if(!LabioClustalo){
    throw new Error('LabioClustalo native module is not available in this build');
  }
  return await LabioClustalo.runTask(
    input.inputContent,
    JSON.stringify({threads:Math.max(1,Math.floor(input.threads))})
  );
}

export default LabioClustalo;
