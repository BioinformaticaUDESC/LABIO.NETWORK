import { requireOptionalNativeModule } from 'expo-modules-core';

const LabioMl=requireOptionalNativeModule<any>('LabioMl');

export function getLabioAvailableProcessors(fallback?:unknown):number{
  const detected=Number(LabioMl?.getAvailableProcessors?.());
  if(Number.isFinite(detected) && detected > 0){
    return Math.floor(detected);
  }

  const previous=Number(fallback);
  if(Number.isFinite(previous) && previous > 0){
    return Math.floor(previous);
  }

  return 1;
}

export type LabioMlResult = {
  engine:'ONNX Runtime Mobile';
  model:'embedded-linear-v1';
  label:'class_a'|'class_b';
  probabilities:number[];
  features:number[];
  threads:number;
  elapsed_ms:number;
};

export async function runLabioMlInference({
  features,
  threads=1
}:{
  features:number[];
  threads?:number;
}):Promise<LabioMlResult>{
  if(!Array.isArray(features) || features.length!==4){
    throw new Error('ML embedded-linear-v1 requer exatamente 4 features numéricas.');
  }

  if(!LabioMl) throw new Error('Runtime LABIO ML não está disponível neste build.');
  const normalized=features.map(value=>{
    const parsed=Number(value);
    if(!Number.isFinite(parsed)) throw new Error('Todas as features de ML devem ser numéricas.');
    return parsed;
  });
  const effectiveThreads=Math.max(
    1,
    Math.min(
      getLabioAvailableProcessors(threads),
      Math.floor(Number(threads)||1)
    )
  );
  return await LabioMl.runEmbeddedLinear(normalized,effectiveThreads);
}
