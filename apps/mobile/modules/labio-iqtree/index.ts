import { requireOptionalNativeModule } from 'expo-modules-core';

export type IqTreeTaskInput = {
  alignmentContent:string;
  threads:number;
  dataType?:'dna'|'protein';
  model?:'GTR+G'|'HKY+G'|'JC+G'|'LG+G'|'JTT+G'|'WAG+G';
};

export type IqTreeTaskResult = {
  ok:boolean; engine:string; version?:string; tree?:string; report?:string;
  stderr?:string; exitCode?:number; elapsedMs?:number; threads?:number;
  sequenceCount?:number; model?:string; architecture?:string; device?:string;
  error?:string;
};

const LabioIqTree=requireOptionalNativeModule<any>('LabioIqTree');

export function isLabioIqTreeAvailable():boolean{
  return LabioIqTree != null;
}

export async function runIqTreeTask(input:IqTreeTaskInput):Promise<IqTreeTaskResult>{
  if(!LabioIqTree){
    throw new Error('LabioIqTree native module is not available in this build');
  }
  return await LabioIqTree.runTask(
    input.alignmentContent,
    Math.max(1,Math.min(2,Math.floor(input.threads))),
    input.dataType ?? 'dna',
    input.model ?? (input.dataType === 'protein' ? 'LG+G' : 'GTR+G')
  );
}

export default LabioIqTree;
